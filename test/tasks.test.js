import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { loadTasks, testSelectors } from "../src/tasks.js";

const tasks = await loadTasks();

test("every task says what it is meant to draw out, and its prompt names none of those tools", () => {
  assert.ok(tasks.length > 0);
  for (const task of tasks) {
    assert.ok(Object.keys(task.draws ?? {}).length, `${task.slug} draws nothing`);
    for (const tool of Object.keys(task.draws)) {
      // A tool named by one word, like save, is named only when written as code.
      const name = tool.includes("_") ? tool : `\`${tool}\``;
      assert.ok(!task.prompt.includes(name), `${task.slug}'s prompt names ${tool}`);
    }
  }
});

test("every task is graded by something, and holds a reference solution", () => {
  for (const task of tasks) {
    const selectors = task.grade.tests.flatMap((className) => testSelectors(task, className));
    assert.ok(selectors.length || task.module.check, `${task.slug} has no grader`);
    assert.ok(["solution.st", "solution.js"].some((file) => fs.existsSync(path.join(task.dir, file))), `${task.slug} has no solution`);
  }
});

test("a task's packages are found where it says", () => {
  for (const task of tasks) {
    for (const { name, directory } of [...task.packages, ...task.grade.packages]) {
      assert.ok(fs.existsSync(path.join(directory, name, "package.st")), `${task.slug}: ${name}`);
    }
  }
});

test("a task graded after a restart is loaded as one", async () => {
  const restarts = tasks.filter((task) => task.grade.restart).map((task) => task.slug);
  assert.ok(restarts.includes("history-lost-changes"), restarts.join(", "));
});
