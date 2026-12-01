// Runs every task of a set under its variant, or under the variants named
// that the set accepts, k times, and writes one result per run. A suite
// resumes: a run whose result exists is not run again.
//
//   node src/suite.js --set mcp --suite <id> [--variants mcp,plugin-mcp] [--tasks refactor,history]
//                     [--repeats 3] [--model qwen3-coder-64k] [--timeout 900]
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import { runCoverage } from "./coverage.js";
import { grade } from "./grade.js";
import { binDirectory, defaultWork, installedVersion, must, repoRoot, run, runEnvironment, unreleased, usePlexusHome } from "./exec.js";
import { deleteImage, projectImages } from "./images.js";
import { inventoryFor } from "./inventory.js";
import { imageId, pifsCheckout, pifsDaemon, prepareProject, promptFor, resetForTask, taskContext } from "./project.js";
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
    model: { type: "string", default: "qwen3-coder-64k" },
    timeout: { type: "string", default: "900" },
    template: { type: "string", default: "Pharo 14.0 - 64bit (next stable)" },
    work: { type: "string", default: defaultWork },
  },
});
usePlexusHome(options.work);

const suiteId = options.suite ?? new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
const suiteDir = path.join(repoRoot, "results", suiteId);
const repeats = Number(options.repeats);
const timeoutMs = Number(options.timeout) * 1000;

// OpenCode reads nothing of the user's: its config, data and state live in the work directory.
function hostEnvironment() {
  const home = path.join(options.work, "opencode");
  const dirs = Object.fromEntries(["config", "data", "state", "cache"].map((name) => [name, path.join(home, name)]));
  const configFile = path.join(dirs.config, "opencode", "opencode.json");
  fs.mkdirSync(path.dirname(configFile), { recursive: true });
  const config = JSON.parse(fs.readFileSync(path.join(repoRoot, "config", "opencode.json"), "utf8"));
  config.provider.ollama.models[options.model] = { name: options.model, tools: true };
  config.model = `ollama/${options.model}`;
  fs.writeFileSync(configFile, `${JSON.stringify(config, null, 2)}\n`);
  return runEnvironment({
    XDG_CONFIG_HOME: dirs.config, XDG_DATA_HOME: dirs.data, XDG_STATE_HOME: dirs.state, XDG_CACHE_HOME: dirs.cache,
    OPENCODE_DISABLE_CLAUDE_CODE: "1", OPENCODE_DISABLE_AUTOUPDATE: "1",
  });
}

function versions() {
  const first = (command, args) => run(command, args).stdout.trim().split("\n")[0];
  const model = JSON.parse(run("curl", ["-s", "http://localhost:11434/api/show", "-d", JSON.stringify({ model: options.model })]).stdout || "{}");
  return {
    pharoAgent: installedVersion("@evref-bl/pharo-agent"),
    plexus: installedVersion("@evref-bl/plexus"),
    launcherMcp: installedVersion("@evref-bl/pharo-launcher-mcp"),
    opencode: first("opencode", ["--version"]),
    ollama: first("ollama", ["--version"]),
    model: options.model,
    modelDetails: model.details ?? {},
    modelParameters: model.parameters ?? "",
    machine: `${first("sysctl", ["-n", "machdep.cpu.brand_string"])}, ${Math.round(os.totalmem() / 2 ** 30)} GB`,
    ...(pifsCheckout && { pifs: `checkout ${pifsCheckout} at ${first("git", ["-C", pifsCheckout, "describe", "--always", "--dirty"])}` }),
    ...(pifsDaemon && { pifsDaemon }),
    // Built from a commit no release has: which commit, and from where.
    ...(Object.keys(unreleased).length && {
      unreleased: Object.fromEntries(Object.entries(unreleased).map(([id, each]) => [id, `${each.commit.slice(0, 7)} (${each.ref})`])),
    }),
  };
}

// The command-line tools of the components, which this machine may have on
// its PATH from checkouts linked globally. Only the plugin's own variant
// gives them to the agent, at the versions this repository pins.
const componentCommands = ["pharo-agent", "plexus", "plexus-gateway", "pharo-launcher-mcp", "pharo-mcp"];

/** The agent's PATH: the pinned commands for the plugin, stubs that refuse for every other variant. */
function agentPath(project) {
  if (project.pluginOnPath) return `${binDirectory}:${process.env.PATH}`;
  const stubs = path.join(options.work, "stubs");
  fs.mkdirSync(stubs, { recursive: true });
  for (const command of componentCommands) {
    const file = path.join(stubs, command);
    if (!fs.existsSync(file)) fs.writeFileSync(file, `#!/bin/sh\necho "${command}: command not found" >&2\nexit 127\n`, { mode: 0o755 });
  }
  return `${stubs}:${process.env.PATH}`;
}

/** The variant's own OpenCode config, which OpenCode merges over the global and the project's. */
function variantEnvironment(variant) {
  const config = hostConfig(variant);
  return Object.keys(config).length ? { OPENCODE_CONFIG_CONTENT: JSON.stringify(config) } : {};
}

/** A digest of every file under tasks/, whatever Git says of them. */
function tasksDigest() {
  const hash = createHash("sha256");
  const root = path.join(repoRoot, "tasks");
  for (const file of fs.readdirSync(root, { recursive: true }).map(String).sort()) {
    const full = path.join(root, file);
    if (!fs.statSync(full).isFile()) continue;
    hash.update(file).update("\0").update(fs.readFileSync(full)).update("\0");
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

function runAgent({ project, variant, task, prompt, env, outDir }) {
  return new Promise((resolve) => {
    const eventsFile = path.join(outDir, "events.jsonl");
    const events = fs.openSync(eventsFile, "w");
    const errors = fs.openSync(path.join(outDir, "stderr.log"), "w");
    const started = Date.now();
    const watcher = watchForDisruption(eventsFile, task.module.disruption, taskContext(project, task), started);
    const child = spawn("opencode", ["run", "--standalone", "--auto", "--archived", "--format", "json",
      "-m", `ollama/${options.model}`, prompt], {
      // OpenCode takes its project from PWD, which a child inherits unless told.
      cwd: project.agentDir, env: { ...env, ...variantEnvironment(variant), PWD: project.agentDir, PATH: agentPath(project) },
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
  const env = hostEnvironment();
  const suiteFile = path.join(suiteDir, "suite.json");
  // A suite resumed with more variants than it started with lists them too.
  if (fs.existsSync(suiteFile)) {
    const suite = JSON.parse(fs.readFileSync(suiteFile, "utf8"));
    if (suite.set && suite.set !== set.id) throw new Error(`suite ${suiteId} runs the ${suite.set} set, not ${set.id}`);
    const added = chosen.filter((variant) => !suite.variants.some((known) => known.id === variant.id));
    if (added.length) {
      suite.variants.push(...added);
      fs.writeFileSync(suiteFile, `${JSON.stringify(suite, null, 2)}\n`);
    }
  }
  if (!fs.existsSync(suiteFile)) {
    fs.writeFileSync(suiteFile, `${JSON.stringify({
      id: suiteId, set: set.id, title: options.title, started: new Date().toISOString(), repeats, timeoutSeconds: timeoutMs / 1000,
      template: options.template, versions: versions(),
      variants: chosen, tasks: tasks.map(({ id, slug, set: taskSet, title, draws }) => ({ id, slug, set: taskSet, title, draws })),
    }, null, 2)}\n`);
  }

  const tasksBefore = tasksDigest();
  const projects = {};
  const inventories = {};
  const prepare = (variant) => prepareProject({ work: options.work, variant, template: options.template });
  fs.mkdirSync(path.join(suiteDir, "inventory"), { recursive: true });
  for (const variant of chosen) {
    console.log(`preparing ${variant.id}`);
    projects[variant.id] = prepare(variant);
    // What the agent can reach is read from the running image, once per suite.
    inventories[variant.id] = await inventoryFor(projects[variant.id], variant);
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
        // Again before every run: the image starts afresh, and outside a
        // projection from its files as the first prepare found them.
        const project = prepare(variant);
        const reset = await resetForTask(project, task);
        const agent = await runAgent({ project, variant, task, prompt: promptFor(task, project), env, outDir });
        // An agent that escaped its project could read or write the tasks themselves.
        if (tasksDigest() !== tasksBefore) throw new Error(`the run in ${outDir} changed the harness's tasks`);
        const trace = summarize(parseEvents(fs.readFileSync(path.join(outDir, "events.jsonl"), "utf8")));
        let outcome;
        try {
          outcome = await grade(project, task);
        } catch (error) {
          outcome = { solved: false, error: String(error.message ?? error).slice(0, 2000) };
        }
        // An image the agent made outlives the reset, which restores only files.
        // Graded first, since a check may need to look into it.
        const agentImages = project.launcher ? [] : projectImages(project.dir).filter((id) => id !== imageId && !(task.images ?? []).includes(id));
        for (const id of agentImages) deleteImage(project.dir, id);
        const projectChanges = must("git", ["status", "--porcelain"], { cwd: project.agentDir }).trim().split("\n").filter(Boolean);
        const coverage = runCoverage(inventories[variant.id], trace.calls, { counts: set.counts });
        const result = {
          suite: suiteId, variant: variant.id, task: task.id, slug: task.slug, repeat,
          finished: new Date().toISOString(), ...agent, reset, outcome, projectChanges, agentImages, trace, coverage,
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
