// Holds each task's grader against its starting state, which it must fail,
// and against the task's reference solution, which it must pass. No agent
// runs: this checks the tasks, not a model. A task's disruption happens
// where its solution says, or before the solution when it says nowhere.
//
//   node src/verify.js --set mcp [--variant mcp] [--tasks refactor,history]
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { defaultWork, pharo, usePlexusHome } from "./exec.js";
import { grade } from "./grade.js";
import { deleteImage, projectImages } from "./images.js";
import { fillIn, imageId, prepareProject, resetForTask, taskContext } from "./project.js";
import { sets } from "./sets.js";
import { loadTasks } from "./tasks.js";
import { variants } from "./variants.js";

const { values: options } = parseArgs({
  options: {
    set: { type: "string", default: "mcp" },
    variant: { type: "string" },
    tasks: { type: "string" },
    template: { type: "string", default: "Pharo 14.0 - 64bit (next stable)" },
    work: { type: "string", default: defaultWork },
  },
});
usePlexusHome(options.work);

async function solve(project, task) {
  const context = taskContext(project, task);
  const disruption = task.module.disruption;
  let disrupted = false;
  context.disrupt = async () => {
    disrupted = true;
    return disruption?.act(context);
  };
  const script = path.join(task.dir, "solution.js");
  if (fs.existsSync(script)) {
    const { solve: solution, disruptsItself } = await import(script);
    if (disruption && !disruptsItself) await context.disrupt();
    return solution(context);
  }
  if (disruption) await context.disrupt();
  const code = fillIn(fs.readFileSync(path.join(task.dir, "solution.st"), "utf8"), context);
  return pharo(project.dir, "evaluate", { code });
}

const set = sets[options.set];
if (!set) throw new Error(`unknown set ${options.set}`);
const variant = variants[options.variant ?? set.variant];
const tasks = await loadTasks({ sets: [set.id], wanted: options.tasks?.split(",") });
// The images a solution added, deleted as the suite deletes an agent's.
function deleteAddedImages(project, task) {
  if (project.launcher) return;
  for (const id of projectImages(project.dir).filter((each) => each !== imageId && !(task.images ?? []).includes(each))) deleteImage(project.dir, id);
}

let wrong = 0;
for (const task of tasks) {
  const project = prepareProject({ work: options.work, variant, template: options.template });
  await resetForTask(project, task);
  const before = await grade(project, task);
  let after;
  try {
    // Grading installed the hidden tests; an agent starts without them.
    await resetForTask(project, task);
    await solve(project, task);
    after = await grade(project, task);
  } catch (error) {
    after = { solved: false, error: String(error.stack ?? error) };
  } finally {
    deleteAddedImages(project, task);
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
