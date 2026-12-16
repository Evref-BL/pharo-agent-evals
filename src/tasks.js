// A task is a directory tasks/<set>/<task>, its set one of src/sets.js:
//
//   task.json  title; packages to install before the run, by name from src/
//              or as { name, from }; setup, Smalltalk evaluated after them;
//              grade, the packages and test classes that decide the result,
//              and restart, true to run them once the image was stopped
//              without being saved and started again;
//              draws, the tools and options the task is meant to bring out,
//              which src/verify.js looks for in the component;
//              restart, true to stop the image without saving it once setup
//              has run, and start it again: what setup changed since it last
//              saved the image is lost, and its history stays on disk.
//   prompt.md  what the agent is asked, naming no tool.
//   src/       Tonel packages the agent starts from.
//   grade/     Tonel packages of hidden tests, installed only after the run.
//   task.js    optional: prepare(context) before the setup, for files in the
//              agent's project, check(context), checks the tests cannot
//              make, each { name, ok, detail }, and disruption, { when(call),
//              act(context) }: what happens to the agent while it works,
//              done once, after the first call `when` accepts.
//   solution.st or solution.js (solve(context)): a reference solution, which
//              src/verify.js holds the grader against. Never shown to an agent.
//   answers.js optional: more answers for src/verify.js, `right` and `wrong`,
//              each a name and a function of the context.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { repoRoot } from "./exec.js";
import { sets } from "./sets.js";

export const tasksRoot = path.join(repoRoot, "tasks");

/** The tasks of the sets named, or of every set; `wanted` narrows them by slug. */
export async function loadTasks({ root = tasksRoot, sets: wantedSets, wanted } = {}) {
  const unknownSets = (wantedSets ?? []).filter((id) => !sets[id]);
  if (unknownSets.length) throw new Error(`unknown sets: ${unknownSets.join(", ")}`);
  const found = Object.keys(sets).filter((id) => !wantedSets || wantedSets.includes(id)).flatMap((set) => {
    const dir = path.join(root, set);
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir).filter((slug) => fs.existsSync(path.join(dir, slug, "task.json"))).sort().map((slug) => ({ set, slug }));
  });
  const unknown = (wanted ?? []).filter((slug) => !found.some((each) => each.slug === slug));
  if (unknown.length) throw new Error(`unknown tasks: ${unknown.join(", ")}`);
  const tasks = [];
  for (const { set, slug } of found.filter((each) => !wanted || wanted.includes(each.slug))) {
    const dir = path.join(root, set, slug);
    const spec = JSON.parse(fs.readFileSync(path.join(dir, "task.json"), "utf8"));
    const moduleFile = path.join(dir, "task.js");
    tasks.push({
      id: slug,
      slug,
      set,
      ...spec,
      packages: (spec.packages ?? []).map((each) => packageSource(dir, each)),
      grade: {
        packages: (spec.grade?.packages ?? []).map((each) => packageSource(dir, each)),
        tests: spec.grade?.tests ?? [],
        restart: spec.grade?.restart ?? false,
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
