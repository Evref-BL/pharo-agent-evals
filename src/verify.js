// Holds each task against the components as they are now. Its grader must fail
// the starting state and its wrong answers, and pass the reference solution
// and its other right answers; and every tool and option its `draws` names
// must exist. No agent runs: this checks the tasks,
// not a model. A task's disruption happens where its solution says, or before
// the solution when it says nowhere.
//
//   node src/verify.js --set mcp [--variant mcp] [--tasks refactor,history]
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { missingDraws } from "./coverage.js";
import { defaultWork, useWorkDirectory } from "./exec.js";
import { grade } from "./grade.js";
import { callImage, deleteImages } from "./images.js";
import { inventoryFor } from "./inventory.js";
import { fillIn, prepareProject, setUpTask, taskContext } from "./project.js";
import { sets } from "./sets.js";
import { loadTasks } from "./tasks.js";
import { variants } from "./variants.js";

const { values: options } = parseArgs({
  options: {
    set: { type: "string", default: "mcp" },
    variant: { type: "string" },
    tasks: { type: "string" },
    template: { type: "string", default: "14" },
    work: { type: "string", default: defaultWork },
  },
});
const work = useWorkDirectory(options.work);

async function solve(project, task) {
  const context = taskContext(project, task);
  const disruption = task.module.disruption;
  context.disrupt = async () => disruption?.act(context);
  const script = path.join(task.dir, "solution.js");
  if (fs.existsSync(script)) {
    const { solve: solution, disruptsItself } = await import(script);
    if (disruption && !disruptsItself) await context.disrupt();
    return solution(context);
  }
  if (disruption) await context.disrupt();
  const code = fillIn(fs.readFileSync(path.join(task.dir, "solution.st"), "utf8"), context);
  return callImage(project.images, "evaluate", { code });
}

const set = sets[options.set];
if (!set) throw new Error(`unknown set ${options.set}; the sets are ${Object.keys(sets).join(", ")}`);
const variant = variants[options.variant ?? set.variant];
const tasks = await loadTasks({ sets: [set.id], wanted: options.tasks?.split(",") });

/** The task set up in a project and an image of its own. */
async function setUp(task) {
  const project = await prepareProject({ work, variant, template: options.template });
  await setUpTask(project, task);
  return project;
}

/** The answers of the task's answers.js that its grader takes for what they are not. */
async function judgeAnswers(task) {
  const file = path.join(task.dir, "answers.js");
  if (!fs.existsSync(file)) return [];
  const answers = await import(file);
  const misjudged = [];
  for (const [kind, solved] of [["right", true], ["wrong", false]]) {
    for (const [name, answer] of Object.entries(answers[kind] ?? {})) {
      try {
        last = await setUp(task);
        await answer(taskContext(last, task));
        const outcome = await grade(last, task);
        if (outcome.solved !== solved) misjudged.push(`the ${kind} answer "${name}" ${outcome.solved ? "passes" : "fails"}: ${outcome.passed}/${outcome.expected}`);
      } catch (error) {
        misjudged.push(`the ${kind} answer "${name}" could not be judged: ${error.message}`);
      }
    }
  }
  return misjudged;
}

let wrong = 0;
let inventory;
let last;
for (const task of tasks) {
  let before = { solved: false };
  let after;
  try {
    const start = await setUp(task);
    inventory ??= await inventoryFor(start);
    before = await grade(start, task);
    // Grading installed the hidden tests; an agent starts without them.
    last = await setUp(task);
    await solve(last, task);
    after = await grade(last, task);
  } catch (error) {
    after = { solved: false, error: String(error.stack ?? error) };
  }
  const misjudged = await judgeAnswers(task);
  const missing = !inventory ? [] : missingDraws(inventory, task.draws, { counts: set.counts });
  const ok = !before.solved && after.solved && !missing.length && !misjudged.length;
  if (!ok) wrong += 1;
  console.log(`${ok ? "ok  " : "BAD "} ${task.slug}: starting state ${before.passed ?? "?"}/${before.expected ?? "?"}, solution ${after.passed ?? "?"}/${after.expected ?? "?"}`);
  if (missing.length) console.log(`  draws what ${set.title} does not have: ${missing.join(", ")}`);
  for (const each of misjudged) console.log(`  ${each}`);
  if (before.solved) console.log("  the starting state passes");
  if (!after.solved) {
    console.log(after.error ?? after.detail ?? "");
    for (const check of after.checks ?? []) if (!check.ok) console.log(`  failed check: ${check.name} ${check.detail ?? ""}`);
  }
}
if (last && !variant.projection) await deleteImages(last.images);

// The tools no task of the set means to bring out, when all its tasks were held.
if (inventory && !options.tasks) {
  const drawn = new Set(tasks.flatMap((task) => Object.keys(task.draws)));
  const left = inventory.tools.filter((tool) => tool.source === set.counts && !drawn.has(tool.name)).map((tool) => tool.name);
  if (left.length) console.log(`drawn by no task: ${left.join(", ")}`);
}
process.exitCode = wrong ? 1 : 0;
