// Runs every task of a set under its variant, or under the variants named
// that the set accepts, k times, and writes one result per run. A suite
// resumes: a run whose result exists is not run again.
//
//   node src/suite.js --set mcp --suite <id> [--variants mcp,plugin] [--tasks refactor,history]
//                     [--model <model>] [--effort <level>]
//                     [--repeats 3] [--context 65536] [--timeout 900]
//
// The model runs in its maker's app: a Claude model (claude-opus-5-5) in
// Claude Code, an OpenAI model (gpt-6.2-sol) in Codex, and a model `ollama
// list` names in OpenCode. A sign-in is the user's: `npm run login -- --host
// claude|codex`. --context is Ollama's.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import { runCoverage } from "./coverage.js";
import { grade } from "./grade.js";
import { watchForDisruption } from "./disruption.js";
import { defaultWork, installedManifest, must, repoRoot, unreleased, useWorkDirectory } from "./exec.js";
import { hostFor } from "./hosts.js";
import { deleteImages } from "./images.js";
import { inventoryFor } from "./inventory.js";
import { prepareProject, setUpTask, taskContext } from "./project.js";
import { notMeasured, resumed } from "./record.js";
import { writeReport } from "./report.js";
import { sets, setTemplate, setVariants } from "./sets.js";
import { loadTasks } from "./tasks.js";
import { runsIn, variants } from "./variants.js";

const { values: options } = parseArgs({
  options: {
    set: { type: "string", default: "mcp" },
    suite: { type: "string" },
    title: { type: "string" },
    variants: { type: "string" },
    tasks: { type: "string" },
    repeats: { type: "string", default: "3" },
    model: { type: "string" },
    effort: { type: "string" },
    context: { type: "string", default: "65536" },
    timeout: { type: "string", default: "900" },
    template: { type: "string" },
    work: { type: "string", default: defaultWork },
  },
});
const work = useWorkDirectory(options.work);

const suiteId = options.suite ?? new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
const suiteDir = path.join(repoRoot, "results", suiteId);
const repeats = Number(options.repeats);
const timeoutMs = Number(options.timeout) * 1000;
const context = Number(options.context);
const host = hostFor(options.model);

function versions(session) {
  const version = (name) => installedManifest(name).version;
  return {
    pharoAgent: version("@evref-bl/pharo-agent"),
    plexus: version("@evref-bl/plexus"),
    pharoMcp: version("@evref-bl/pharo-mcp"),
    host: host.id,
    ...session.versions,
    machine: `${os.cpus()[0]?.model ?? os.arch()}, ${Math.round(os.totalmem() / 2 ** 30)} GB`,
    // Built from a commit no release has: which commit, and from where.
    ...(Object.keys(unreleased).length && {
      unreleased: Object.fromEntries(Object.entries(unreleased).map(([id, each]) => [id, `${each.commit.slice(0, 7)} (${each.ref})`])),
    }),
  };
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
 * Write each line the host prints, with when the harness read it, for a
 * host whose events say no time.
 */
function stampLines(stream, file) {
  let pending = "";
  const write = (line) => {
    let event;
    try { event = JSON.parse(line); } catch { fs.appendFileSync(file, `${line}\n`); return; }
    fs.appendFileSync(file, `${JSON.stringify(event && typeof event === "object" ? { ...event, received: Date.now() } : event)}\n`);
  };
  stream.setEncoding("utf8");
  stream.on("data", (chunk) => {
    const lines = (pending + chunk).split("\n");
    pending = lines.pop();
    for (const line of lines) if (line) write(line);
  });
  return new Promise((resolve) => stream.on("end", () => { if (pending) write(pending); resolve(); }));
}

function runAgent({ session, project, variant, task, outDir }) {
  return new Promise((resolve) => {
    const eventsFile = path.join(outDir, "events.jsonl");
    fs.writeFileSync(eventsFile, "");
    // A host that writes its events to a file of its own prints only its answer.
    const events = host.stampsEvents ? "pipe" : fs.openSync(host.eventsFile ? path.join(outDir, "stdout.log") : eventsFile, "w");
    const errors = fs.openSync(path.join(outDir, "stderr.log"), "w");
    host.clear(session.env);
    const started = Date.now();
    const eventsSource = host.eventsFile ? () => host.eventsFile(session) : eventsFile;
    const watcher = watchForDisruption({ eventsFile: eventsSource, disruption: task.module.disruption, context: taskContext(project, task), started, read: host.read });
    const { program, args, env } = host.command({ session, project, variant, prompt: task.prompt, work });
    const child = spawn(program, args, {
      // A host takes its project from PWD, which a child inherits unless told.
      cwd: project.agentDir, env: { ...env, PWD: project.agentDir },
      stdio: ["ignore", events, errors],
    });
    const written = host.stampsEvents ? stampLines(child.stdout, eventsFile) : Promise.resolve();
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; child.kill("SIGTERM"); }, timeoutMs);
    child.on("exit", async (code) => {
      clearTimeout(timer);
      // The run is over: nothing is disrupted any more.
      const stopped = watcher.stop();
      // What the host printed last, unless a process it left holds its output.
      await Promise.race([written, new Promise((done) => { setTimeout(done, 10000).unref(); })]);
      child.stdout?.destroy();
      if (!host.stampsEvents) fs.closeSync(events);
      fs.closeSync(errors);
      if (host.eventsFile) {
        fs.writeFileSync(eventsFile, host.eventsFile(session).map((file) => fs.readFileSync(file, "utf8")).join("\n"));
      }
      const disruption = await stopped;
      resolve({ exitCode: code, timedOut, wallMs: Date.now() - started, ...(task.module.disruption && { disruption }) });
    });
  });
}

async function main() {
  const set = sets[options.set];
  if (!set) throw new Error(`unknown set ${options.set}; the sets are ${Object.keys(sets).join(", ")}`);
  const template = setTemplate(set, options.template);
  const tasks = await loadTasks({ sets: [set.id], wanted: options.tasks?.split(",") });
  const wantedVariants = options.variants?.split(",");
  const unknownVariants = (wantedVariants ?? []).filter((id) => !variants[id]);
  if (unknownVariants.length) throw new Error(`unknown variants: ${unknownVariants.join(", ")}`);
  const chosen = setVariants(set, wantedVariants).map((id) => variants[id]);
  if (!chosen.length) throw new Error(`the ${set.id} set runs under ${[set.variant, ...(set.also ?? [])].join(", ")}`);
  const elsewhere = chosen.filter((variant) => !runsIn(variant, host.id));
  if (elsewhere.length) throw new Error(`${elsewhere.map((variant) => variant.id).join(", ")} run only in ${elsewhere.flatMap((variant) => variant.hosts).join(", ")}`);
  const model = options.model ?? host.defaultModel;
  const session = await host.start({ work, model, context, effort: options.effort });
  fs.mkdirSync(suiteDir, { recursive: true });
  const suiteFile = path.join(suiteDir, "suite.json");
  const tasksBefore = digest("tasks");
  const record = {
    id: suiteId, set: set.id, title: options.title, started: new Date().toISOString(), repeats, timeoutSeconds: timeoutMs / 1000,
    template, versions: versions(session), tasksDigest: tasksBefore, configDigest: digest("config", "src/variants.js", "src/hosts"),
    variants: chosen, tasks: tasks.map(({ id, slug, set: taskSet, title, draws }) => ({ id, slug, set: taskSet, title, draws })),
  };
  const suite = fs.existsSync(suiteFile) ? resumed(JSON.parse(fs.readFileSync(suiteFile, "utf8")), JSON.parse(JSON.stringify(record))) : record;
  fs.writeFileSync(suiteFile, `${JSON.stringify(suite, null, 2)}\n`);

  const prepare = (variant) => prepareProject({ work, variant, template, host: host.id });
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
        await setUpTask(project, task);
        const agent = await runAgent({ session, project, variant, task, outDir });
        // An agent that escaped its project could read or write the tasks themselves.
        if (digest("tasks") !== tasksBefore) throw new Error(`the run in ${outDir} changed the harness's tasks`);
        const trace = host.read(fs.readFileSync(path.join(outDir, "events.jsonl"), "utf8"));
        const nothing = notMeasured(agent, trace, { host: host.name, asked: host.answersAs && model, answersAs: host.answersAs, beyond: host.beyond });
        if (nothing) {
          await deleteImages(project.images);
          throw new Error(`the run in ${outDir} says nothing of the agent: ${nothing}. The suite stops; started again, it goes on from this run`);
        }
        let outcome;
        try {
          outcome = await grade(project, task);
        } catch (error) {
          outcome = { solved: false, error: String(error.message ?? error).slice(0, 2000) };
        }
        // Graded first, since a check may need to look into an image.
        await deleteImages(project.images);
        const projectChanges = must("git", ["status", "--porcelain"], { cwd: project.agentDir }).trim().split("\n").filter(Boolean);
        const coverage = runCoverage(inventories[variant.id], trace.calls, { counts: set.counts });
        const result = {
          suite: suiteId, variant: variant.id, task: task.id, slug: task.slug, repeat,
          finished: new Date().toISOString(), ...agent, outcome, projectChanges, trace, coverage,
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
