// The result of a run is what the task's hidden tests and checks say once the
// agent has stopped, never what the agent says, and never tests it added.
import { callImage, imageId, imageNamed } from "./images.js";
import { installPackage, restartUnsaved, taskContext } from "./project.js";
import { testSelectors } from "./tasks.js";

export function parseTestRun(text) {
  const match = /Ran (\d+) tests? \((\d+) passed\)/.exec(text);
  if (!match) return { error: text.slice(0, 500) };
  return { ran: Number(match[1]), passed: Number(match[2]) };
}

/** Run the grading tests; every selector the Tonel files define is expected to pass. */
async function gradeTests(project, task) {
  const methods = task.grade.tests.flatMap((className) => testSelectors(task, className).map((selector) => `${className}>>#${selector}`));
  if (!methods.length) return { passed: 0, expected: 0 };
  const run = async () => {
    for (const source of task.grade.packages) await installPackage(project.images, source);
    return callImage(project.images, "test_run", { methods, timeoutSeconds: 120 });
  };
  // An agent may have stopped the image, its work saved. A task that asks for
  // a save is graded on what the image holds once started again.
  const stopped = (await imageNamed(project.images, imageId))?.state === "stopped";
  const text = task.grade.restart || stopped ? await restartUnsaved(project, run) : await run();
  const result = parseTestRun(text);
  return { ran: result.ran, passed: result.passed ?? 0, error: result.error, expected: methods.length, detail: text.slice(0, 4000) };
}

export async function grade(project, task) {
  const tests = await gradeTests(project, task);
  const checks = (await task.module.check?.(taskContext(project, task))) ?? [];
  const passed = tests.passed + checks.filter((each) => each.ok).length;
  const expected = tests.expected + checks.length;
  return {
    solved: expected > 0 && passed === expected,
    passed,
    expected,
    tests: { ran: tests.ran, passed: tests.passed, expected: tests.expected },
    checks,
    ...(tests.error && { error: tests.error }),
    detail: tests.detail,
  };
}
