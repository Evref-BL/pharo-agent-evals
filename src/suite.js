// Runs every task of a set under its variant, or under the variants named
// that the set accepts, k times, and writes one result per run. A suite
// resumes: a run whose result exists is not run again.
//
//   node src/suite.js --set mcp --suite <id> [--variants mcp,plugin] [--tasks refactor,history]
//                     [--repeats 3] [--model <a model ollama list names>] [--context 65536] [--timeout 900]
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import { runCoverage } from "./coverage.js";
import { grade } from "./grade.js";
import { binDirectory, defaultWork, installedManifest, must, repoRoot, run, runEnvironment, unreleased, useWorkDirectory } from "./exec.js";
import { deleteImages } from "./images.js";
import { inventoryFor } from "./inventory.js";
import { serveModel } from "./model.js";
import { prepareProject, setUpTask, taskContext } from "./project.js";
import { pifsVersions } from "./projection.js";
import { notMeasured, resumed } from "./record.js";
import { writeReport } from "./report.js";
import { sets, setVariants } from "./sets.js";
import { loadTasks } from "./tasks.js";
import { parseEvents, summarize } from "./trace.js";
import { hostConfig, variants } from "./variants.js";

const { values: options } = parseArgs({
  options: {
    set: { type: "string", default: "mcp" },
    suite: { type: "string" },
    title: { type: "string" },
    variants: { type: "string" },
    tasks: { type: "string" },
    repeats: { type: "string", default: "3" },
    model: { type: "string", default: "inkling-2-mini:26b-a5b-nvfp4" },
    context: { type: "string", default: "65536" },
    timeout: { type: "string", default: "900" },
    template: { type: "string", default: "14" },
    work: { type: "string", default: defaultWork },
  },
});
const work = useWorkDirectory(options.work);

const suiteId = options.suite ?? new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
const suiteDir = path.join(repoRoot, "results", suiteId);
const repeats = Number(options.repeats);
const timeoutMs = Number(options.timeout) * 1000;
const context = Number(options.context);
const opencode = path.join(binDirectory, "opencode");

// OpenCode's config, data and state live in the work directory, not among the user's.
function hostEnvironment(model) {
  const home = path.join(work, "opencode");
  const dirs = Object.fromEntries(["config", "data", "state", "cache"].map((name) => [name, path.join(home, name)]));
  const configFile = path.join(dirs.config, "opencode", "opencode.json");
  fs.mkdirSync(path.dirname(configFile), { recursive: true });
  const config = JSON.parse(fs.readFileSync(path.join(repoRoot, "config", "opencode.json"), "utf8"));
  config.providers.ollama.models[model] = {
    name: model, capabilities: { tools: true, input: ["text"], output: ["text"] }, limit: { context, output: 16384 },
  };
  config.model = `ollama/${model}`;
  fs.writeFileSync(configFile, `${JSON.stringify(config, null, 2)}\n`);
  return runEnvironment({
    XDG_CONFIG_HOME: dirs.config, XDG_DATA_HOME: dirs.data, XDG_STATE_HOME: dirs.state, XDG_CACHE_HOME: dirs.cache,
    OPENCODE_DISABLE_CLAUDE_CODE: "1", OPENCODE_DISABLE_AUTOUPDATE: "1",
  });
}

function versions(model, chosen) {
  const first = (command, args) => run(command, args).stdout.trim().split("\n")[0];
  const version = (name) => installedManifest(name).version;
  return {
    pharoAgent: version("@evref-bl/pharo-agent"),
    plexus: version("@evref-bl/plexus"),
    pharoMcp: version("@evref-bl/pharo-mcp"),
    opencode: first(opencode, ["--version"]),
    ollama: model.ollama,
    model: model.model,
    modelDigest: model.digest,
    modelContext: model.context,
    modelDetails: model.details,
    modelParameters: model.parameters,
    machine: `${os.cpus()[0]?.model ?? os.arch()}, ${Math.round(os.totalmem() / 2 ** 30)} GB`,
    ...(chosen.some((variant) => variant.projection) && pifsVersions()),
    // Built from a commit no release has: which commit, and from where.
    ...(Object.keys(unreleased).length && {
      unreleased: Object.fromEntries(Object.entries(unreleased).map(([id, each]) => [id, `${each.commit.slice(0, 7)} (${each.ref})`])),
    }),
  };
}

/**
 * The agent's PATH. This machine may have the components' commands on its
 * own, from a global install: stubs that refuse come first, since no variant
 * gives an agent the commands.
 */
function agentPath() {
  const stubs = path.join(work, "stubs");
  fs.mkdirSync(stubs, { recursive: true });
  for (const command of ["pharo-agent", "plexus", "pharo-mcp"]) {
    fs.writeFileSync(path.join(stubs, command), `#!/bin/sh\necho "${command}: command not found" >&2\nexit 127\n`, { mode: 0o755 });
  }
  return `${stubs}:${process.env.PATH}`;
}

/** The variant's own OpenCode config, which OpenCode merges over the global and the project's. */
function variantEnvironment(variant) {
  const config = hostConfig(variant);
  return Object.keys(config).length ? { OPENCODE_CONFIG_CONTENT: JSON.stringify(config) } : {};
}

/** A digest of the files named, and of every file under the directories named, whatever Git says of them. */
function digest(...names) {
  const hash = createHash("sha256");
  const files = names.flatMap((name) => (fs.statSync(path.join(repoRoot, name)).isDirectory()
    ? fs.readdirSync(path.join(repoRoot, name), { recursive: true }).map((file) => path.join(name, String(file))) : [name])).sort();
  for (const file of files) {
    const full = path.join(repoRoot, file);
    if (fs.statSync(full).isFile()) hash.update(file).update("\0").update(fs.readFileSync(full)).update("\0");
  }
  return hash.digest("hex");
}

/**
 * Watch a run's events and, the first time the agent makes a call the
 * task's disruption waits for, do what it does: something moving out of the
 * agent's control while it works, such as its image closing.
 */
function watchForDisruption(eventsFile, disruption, context, started) {
  if (!disruption) return { stop: async () => undefined };
  const record = { fired: false };
  let offset = 0;
  let pending = "";
  let acting;
  const poll = () => {
    if (record.fired) return;
    const text = fs.readFileSync(eventsFile, "utf8");
    pending += text.slice(offset);
    offset = text.length;
    const lines = pending.split("\n");
    pending = lines.pop();
    for (const call of summarize(parseEvents(lines.join("\n"))).calls) {
      if (!call.ok || !disruption.when(call)) continue;
      Object.assign(record, { fired: true, after: call.name, atMs: Date.now() - started });
      acting = Promise.resolve().then(() => disruption.act(context))
        .then((detail) => { record.detail = detail; }, (error) => { record.error = String(error.message ?? error).slice(0, 1000); });
      return;
    }
  };
  const timer = setInterval(poll, 500);
  return {
    stop: async () => {
      clearInterval(timer);
      await acting;
      return record;
    },
  };
}

function runAgent({ project, variant, task, model, env, outDir }) {
  return new Promise((resolve) => {
    const eventsFile = path.join(outDir, "events.jsonl");
    const events = fs.openSync(eventsFile, "w");
    const errors = fs.openSync(path.join(outDir, "stderr.log"), "w");
    // What OpenCode kept of an earlier run, such as its sessions, is not for this one.
    for (const kept of [env.XDG_DATA_HOME, env.XDG_STATE_HOME]) fs.rmSync(kept, { recursive: true, force: true });
    const started = Date.now();
    const watcher = watchForDisruption(eventsFile, task.module.disruption, taskContext(project, task), started);
    const child = spawn(opencode, ["run", "--standalone", "--auto", "--archived", "--format", "json",
      "-m", `ollama/${model}`, task.prompt], {
      // OpenCode takes its project from PWD, which a child inherits unless told.
      cwd: project.agentDir, env: { ...env, ...variantEnvironment(variant), PWD: project.agentDir, PATH: agentPath() },
      stdio: ["ignore", events, errors],
    });
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; child.kill("SIGTERM"); }, timeoutMs);
    child.on("exit", async (code) => {
      clearTimeout(timer);
      fs.closeSync(events);
      fs.closeSync(errors);
      const disruption = await watcher.stop();
      resolve({ exitCode: code, timedOut, wallMs: Date.now() - started, ...(task.module.disruption && { disruption }) });
    });
  });
}

async function main() {
  const set = sets[options.set];
  if (!set) throw new Error(`unknown set ${options.set}; the sets are ${Object.keys(sets).join(", ")}`);
  const tasks = await loadTasks({ sets: [set.id], wanted: options.tasks?.split(",") });
  const wantedVariants = options.variants?.split(",");
  const unknownVariants = (wantedVariants ?? []).filter((id) => !variants[id]);
  if (unknownVariants.length) throw new Error(`unknown variants: ${unknownVariants.join(", ")}`);
  const chosen = setVariants(set, wantedVariants).map((id) => variants[id]);
  if (!chosen.length) throw new Error(`the ${set.id} set runs under ${[set.variant, ...(set.also ?? [])].join(", ")}`);
  fs.mkdirSync(suiteDir, { recursive: true });
  const { served: model, details: modelDetails } = await serveModel(options.model, context);
  const env = hostEnvironment(model);
  const suiteFile = path.join(suiteDir, "suite.json");
  const tasksBefore = digest("tasks");
  const record = {
    id: suiteId, set: set.id, title: options.title, started: new Date().toISOString(), repeats, timeoutSeconds: timeoutMs / 1000,
    template: options.template, versions: versions(modelDetails, chosen), tasksDigest: tasksBefore, configDigest: digest("config", "src/variants.js"),
    variants: chosen, tasks: tasks.map(({ id, slug, set: taskSet, title, draws }) => ({ id, slug, set: taskSet, title, draws })),
  };
  const suite = fs.existsSync(suiteFile) ? resumed(JSON.parse(fs.readFileSync(suiteFile, "utf8")), JSON.parse(JSON.stringify(record))) : record;
  fs.writeFileSync(suiteFile, `${JSON.stringify(suite, null, 2)}\n`);

  const prepare = (variant) => prepareProject({ work, variant, template: options.template });
  const inventories = {};
  fs.mkdirSync(path.join(suiteDir, "inventory"), { recursive: true });
  for (const variant of chosen) {
    // What the agent can reach is read from the running image, once per suite.
    inventories[variant.id] = await inventoryFor(await prepare(variant));
    fs.writeFileSync(path.join(suiteDir, "inventory", `${variant.id}.json`), `${JSON.stringify(inventories[variant.id], null, 2)}\n`);
  }

  // Variants alternate inside each task and repeat, so a drift over the
  // hours a suite takes lands on both sides of a comparison.
  for (let repeat = 1; repeat <= repeats; repeat += 1) {
    for (const task of tasks) {
      for (const variant of chosen) {
        const outDir = path.join(suiteDir, "runs", variant.id, task.slug, String(repeat));
        if (fs.existsSync(path.join(outDir, "result.json"))) continue;
        fs.mkdirSync(outDir, { recursive: true });
        const project = await prepare(variant);
        const reset = await setUpTask(project, task);
        const agent = await runAgent({ project, variant, task, model, env, outDir });
        // An agent that escaped its project could read or write the tasks themselves.
        if (digest("tasks") !== tasksBefore) throw new Error(`the run in ${outDir} changed the harness's tasks`);
        const trace = summarize(parseEvents(fs.readFileSync(path.join(outDir, "events.jsonl"), "utf8")));
        const nothing = notMeasured(agent, trace);
        if (nothing && !variant.projection) await deleteImages(project.images);
        if (nothing) throw new Error(`the run in ${outDir} says nothing of the agent: ${nothing}. The suite stops; started again, it goes on from this run`);
        let outcome;
        try {
          outcome = await grade(project, task);
        } catch (error) {
          outcome = { solved: false, error: String(error.message ?? error).slice(0, 2000) };
        }
        // Graded first, since a check may need to look into an image. A projection's outlives the run.
        if (!variant.projection) await deleteImages(project.images);
        const projectChanges = must("git", ["status", "--porcelain"], { cwd: project.agentDir }).trim().split("\n").filter(Boolean);
        const coverage = runCoverage(inventories[variant.id], trace.calls, { counts: set.counts });
        const result = {
          suite: suiteId, variant: variant.id, task: task.id, slug: task.slug, repeat,
          finished: new Date().toISOString(), ...agent, reset, outcome, projectChanges, trace, coverage,
        };
        fs.writeFileSync(path.join(outDir, "result.json"), `${JSON.stringify(result, null, 2)}\n`);
        console.log(`${variant.id} ${task.slug} #${repeat}: ${outcome.solved ? "solved" : "failed"}`
          + ` ${outcome.passed ?? "?"}/${outcome.expected ?? "?"} in ${Math.round(agent.wallMs / 1000)}s,`
          + ` ${trace.steps} steps, ${trace.tokens.processedInput} tokens in,`
          + ` ${coverage.toolsUsed} tools and ${coverage.optionsUsed} options${agent.timedOut ? ", timed out" : ""}`);
        writeReport(suiteDir);
      }
    }
  }
  writeReport(suiteDir);
  console.log(`report: ${path.join(suiteDir, "report.html")}`);
}

await main();
