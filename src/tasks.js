// A task is a directory under tasks/scenarios:
//
//   task.json  title; packages to install before the run, by name from src/
//              or as { name, from }; setup, Smalltalk evaluated after them;
//              grade, the packages and test classes that decide the result;
//              needs: "plugin" for a task only the plugin's tools can do;
//              draws, the tools and options the task is meant to bring out.
//   prompt.md  what the agent is asked, naming no tool.
//   src/       Tonel packages the agent starts from.
//   grade/     Tonel packages of hidden tests, installed only after the run.
//   task.js    optional: prepare(context) before the setup, for files in the
//              agent's project, and check(context), checks the tests cannot
//              make, each { name, ok, detail }.
//   solution.st or solution.js (solve(context)): a reference solution, which
//              src/verify.js holds the grader against. Never shown to an agent.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { repoRoot } from "./exec.js";

export const tasksRoot = path.join(repoRoot, "tasks", "scenarios");

export async function loadTasks({ root = tasksRoot, wanted } = {}) {
  const slugs = fs.readdirSync(root).filter((slug) => fs.existsSync(path.join(root, slug, "task.json")));
  const unknown = (wanted ?? []).filter((slug) => !slugs.includes(slug));
  if (unknown.length) throw new Error(`unknown tasks: ${unknown.join(", ")}`);
  const tasks = [];
  for (const slug of slugs.filter((each) => !wanted || wanted.includes(each)).sort()) {
    const dir = path.join(root, slug);
    const spec = JSON.parse(fs.readFileSync(path.join(dir, "task.json"), "utf8"));
    const moduleFile = path.join(dir, "task.js");
    tasks.push({
      id: slug,
      slug,
      ...spec,
      packages: (spec.packages ?? []).map((each) => packageSource(dir, each)),
      grade: {
        packages: (spec.grade?.packages ?? []).map((each) => packageSource(dir, each)),
        tests: spec.grade?.tests ?? [],
      },
      prompt: fs.readFileSync(path.join(dir, "prompt.md"), "utf8"),
      dir,
      module: fs.existsSync(moduleFile) ? await import(pathToFileURL(moduleFile).href) : {},
    });
  }
  return tasks;
}

/** Where a package's Tonel directory is: grade/ first, then src/, unless the task says. */
export function packageSource(taskDir, entry) {
  const { name, from } = typeof entry === "string" ? { name: entry } : entry;
  const candidates = from ? [path.join(taskDir, from)] : [path.join(taskDir, "grade"), path.join(taskDir, "src")];
  const directory = candidates.find((dir) => fs.existsSync(path.join(dir, name)));
  if (!directory) throw new Error(`${path.basename(taskDir)}: no Tonel package ${name} in ${candidates.join(" or ")}`);
  return { name, directory };
}

/** Whether a variant gives the agent what the task needs. */
export function runsUnder(task, variant) {
  return task.needs !== "plugin" || !variant.standaloneMcp;
}

/** The test selectors a grading class defines, read from its Tonel file. */
export function testSelectors(task, className) {
  for (const { directory, name } of task.grade.packages) {
    const file = path.join(directory, name, `${className}.class.st`);
    if (!fs.existsSync(file)) continue;
    const pattern = new RegExp(`^${className}\\s*>>\\s*(test\\w*)\\s*\\[`, "gm");
    return [...fs.readFileSync(file, "utf8").matchAll(pattern)].map((match) => match[1]);
  }
  throw new Error(`${task.slug}: no grading class ${className}`);
}
