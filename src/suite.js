// Runs every task under every variant, k times, and writes one result per run.
// A suite resumes: a run whose result exists is not run again.
//
//   node src/suite.js --suite <id> [--variants mcp,plugin-mcp] [--tasks refactor,history]
//                     [--repeats 3] [--model qwen3-coder-64k] [--timeout 900]
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import { runCoverage } from "./coverage.js";
import { grade } from "./grade.js";
import { mountsProjections, must, repoRoot, run, runEnvironment } from "./exec.js";
import { declaredImages, deleteImage } from "./images.js";
import { inventoryFor } from "./inventory.js";
import { imageId, prepareProject, resetForTask } from "./project.js";
import { writeReport } from "./report.js";
import { loadTasks, runsUnder } from "./tasks.js";
import { parseEvents, summarize } from "./trace.js";
import { variants } from "./variants.js";

const { values: options } = parseArgs({
  options: {
    suite: { type: "string" },
    title: { type: "string" },
    // A projection is mounted only when asked for: see without-fuse-t.cjs.
    variants: { type: "string", default: Object.values(variants).filter((v) => mountsProjections || !v.projection).map((v) => v.id).join(",") },
    tasks: { type: "string" },
    repeats: { type: "string", default: "3" },
    model: { type: "string", default: "qwen3-coder-64k" },
    timeout: { type: "string", default: "900" },
    template: { type: "string", default: "Pharo 14.0 - 64bit (next stable)" },
    work: { type: "string", default: process.env.PHARO_EVALS_WORK ?? path.join(os.tmpdir(), "pharo-agent-evals") },
  },
});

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
  const pkg = JSON.parse(fs.readFileSync(path.join(repoRoot, "node_modules", "@evref-bl", "pharo-agent", "package.json"), "utf8"));
  const model = JSON.parse(run("curl", ["-s", "http://localhost:11434/api/show", "-d", JSON.stringify({ model: options.model })]).stdout || "{}");
  return {
    pharoAgent: pkg.version,
    opencode: first("opencode", ["--version"]),
    ollama: first("ollama", ["--version"]),
    model: options.model,
    modelDetails: model.details ?? {},
    modelParameters: model.parameters ?? "",
    machine: `${first("sysctl", ["-n", "machdep.cpu.brand_string"])}, ${Math.round(os.totalmem() / 2 ** 30)} GB`,
  };
}

function runAgent({ project, prompt, env, outDir }) {
  return new Promise((resolve) => {
    const events = fs.openSync(path.join(outDir, "events.jsonl"), "w");
    const errors = fs.openSync(path.join(outDir, "stderr.log"), "w");
    const started = Date.now();
    const child = spawn("opencode", ["run", "--standalone", "--auto", "--archived", "--format", "json",
      "-m", `ollama/${options.model}`, prompt], {
      // OpenCode takes its project from PWD, which a child inherits unless told.
      // Pharo MCP alone leaves the agent no pharo-agent on its PATH.
      cwd: project.agentDir, env: { ...env, PWD: project.agentDir, ...(project.standaloneMcp && { PATH: process.env.PATH }) },
      stdio: ["ignore", events, errors],
    });
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; child.kill("SIGTERM"); }, timeoutMs);
    child.on("exit", (code) => {
      clearTimeout(timer);
      fs.closeSync(events);
      fs.closeSync(errors);
      resolve({ exitCode: code, timedOut, wallMs: Date.now() - started });
    });
  });
}

async function main() {
  const tasks = await loadTasks({ wanted: options.tasks?.split(",") });
  const chosen = options.variants.split(",").map((id) => variants[id] ?? (() => { throw new Error(`unknown variant ${id}`); })());
  const refused = chosen.filter((variant) => variant.projection && !mountsProjections);
  if (refused.length) throw new Error(`${refused.map((v) => v.id).join(", ")} mount a projection; set PHARO_EVALS_PROJECTION=1 to run them`);
  fs.mkdirSync(suiteDir, { recursive: true });
  const env = hostEnvironment();
  const suiteFile = path.join(suiteDir, "suite.json");
  // A suite resumed with more variants than it started with lists them too.
  if (fs.existsSync(suiteFile)) {
    const suite = JSON.parse(fs.readFileSync(suiteFile, "utf8"));
    const added = chosen.filter((variant) => !suite.variants.some((known) => known.id === variant.id));
    if (added.length) {
      suite.variants.push(...added);
      fs.writeFileSync(suiteFile, `${JSON.stringify(suite, null, 2)}\n`);
    }
  }
  if (!fs.existsSync(suiteFile)) {
    fs.writeFileSync(suiteFile, `${JSON.stringify({
      id: suiteId, title: options.title, started: new Date().toISOString(), repeats, timeoutSeconds: timeoutMs / 1000,
      template: options.template, versions: versions(),
      variants: chosen, tasks: tasks.map(({ id, slug, title, needs, draws }) => ({ id, slug, title, needs, draws })),
    }, null, 2)}\n`);
  }

  const projects = {};
  const inventories = {};
  const prepare = (variant) => prepareProject({ dir: path.join(options.work, "projects", variant.id), variant, template: options.template });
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
        if (!runsUnder(task, variant)) continue;
        const outDir = path.join(suiteDir, "runs", variant.id, task.slug, String(repeat));
        if (fs.existsSync(path.join(outDir, "result.json"))) continue;
        fs.mkdirSync(outDir, { recursive: true });
        // Again before every run: an image an agent made exit is started afresh.
        const project = prepare(variant);
        const reset = await resetForTask(project, task);
        const agent = await runAgent({ project, prompt: task.prompt, env, outDir });
        // An agent that escaped its project could read or write the tasks themselves.
        const touched = run("git", ["status", "--porcelain", "--", "tasks"], { cwd: repoRoot }).stdout.trim();
        if (touched) throw new Error(`the run in ${outDir} changed the harness's tasks:\n${touched}`);
        const trace = summarize(parseEvents(fs.readFileSync(path.join(outDir, "events.jsonl"), "utf8")));
        let outcome;
        try {
          outcome = await grade(project, task);
        } catch (error) {
          outcome = { solved: false, error: String(error.message ?? error).slice(0, 2000) };
        }
        // An image the agent added outlives the reset, which only restores plexus.json.
        // Graded first, since a check may need to look into it.
        const agentImages = declaredImages(project.dir).filter((id) => id !== imageId);
        for (const id of agentImages) deleteImage(project.dir, id);
        const projectChanges = must("git", ["status", "--porcelain"], { cwd: project.agentDir }).trim().split("\n").filter(Boolean);
        const coverage = runCoverage(inventories[variant.id], trace.calls);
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
