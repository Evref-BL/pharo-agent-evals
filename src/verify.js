// Holds each task's grader against its starting state, which it must fail,
// and against the task's reference solution, which it must pass. No agent
// runs: this checks the tasks, not a model.
//
//   node src/verify.js [--variant mcp] [--tasks refactor,history]
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import { pharo } from "./exec.js";
import { grade } from "./grade.js";
import { fillIn, prepareProject, resetForTask } from "./project.js";
import { loadTasks, runsUnder } from "./tasks.js";
import { variants } from "./variants.js";

const { values: options } = parseArgs({
  options: {
    variant: { type: "string", default: "mcp" },
    tasks: { type: "string" },
    template: { type: "string", default: "Pharo 14.0 - 64bit (next stable)" },
    work: { type: "string", default: process.env.PHARO_EVALS_WORK ?? path.join(os.tmpdir(), "pharo-agent-evals") },
  },
});

async function solve(project, task) {
  const script = path.join(task.dir, "solution.js");
  if (fs.existsSync(script)) {
    const { solve: solution } = await import(script);
    const call = (tool, args) => pharo(project.dir, tool, args);
    return solution({ project, agentDir: project.agentDir, taskDir: task.dir, call });
  }
  const code = fillIn(fs.readFileSync(path.join(task.dir, "solution.st"), "utf8"), { agentDir: project.agentDir, taskDir: task.dir });
  return pharo(project.dir, "image_evaluate", { code });
}

const variant = variants[options.variant];
const tasks = (await loadTasks({ wanted: options.tasks?.split(",") })).filter((task) => runsUnder(task, variant));
let wrong = 0;
for (const task of tasks) {
  const project = prepareProject({ dir: path.join(options.work, "projects", variant.id), variant, template: options.template });
  await resetForTask(project, task);
  const before = await grade(project, task);
  let after;
  try {
    // Grading installed the hidden tests; an agent starts without them.
    await resetForTask(project, task);
    await solve(project, task);
    after = await grade(project, task);
  } catch (error) {
    after = { solved: false, error: String(error.message ?? error) };
  }
  const ok = !before.solved && after.solved;
  if (!ok) wrong += 1;
  console.log(`${ok ? "ok  " : "BAD "} ${task.slug}: starting state ${before.passed}/${before.expected}, solution ${after.passed ?? "?"}/${after.expected ?? "?"}`);
  if (!after.solved) {
    console.log(after.error ?? after.detail ?? "");
    for (const check of after.checks ?? []) if (!check.ok) console.log(`  failed check: ${check.name} ${check.detail ?? ""}`);
  }
}
process.exitCode = wrong ? 1 : 0;
