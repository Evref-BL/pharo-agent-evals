// The result of a run is what the original tests say once reinstalled,
// never what the agent says, and never tests the agent added.
import fs from "node:fs";
import path from "node:path";
import { pharo } from "./exec.js";
import { installTests } from "./project.js";

export function testSelectors(task) {
  const file = path.join(task.sourceDir, task.packageName, `${task.testClass}.class.st`);
  const source = fs.readFileSync(file, "utf8");
  const pattern = new RegExp(`^${task.testClass}\\s*>>\\s*(test\\w*)\\s*\\[`, "gm");
  return [...source.matchAll(pattern)].map((match) => match[1]);
}

export function parseTestRun(text) {
  const match = /Ran (\d+) tests? \((\d+) passed\)/.exec(text);
  if (!match) return { error: text.slice(0, 500) };
  return { ran: Number(match[1]), passed: Number(match[2]) };
}

export function grade(project, task) {
  pharo(project.dir, "image_evaluate", { code: installTests(task) });
  const selectors = testSelectors(task);
  const text = pharo(project.dir, "test_run", {
    methods: selectors.map((selector) => `${task.testClass}>>#${selector}`),
    timeoutSeconds: 120,
  });
  const result = parseTestRun(text);
  return { ...result, expected: selectors.length, solved: result.passed === selectors.length, detail: text.slice(0, 4000) };
}
