import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { classifyCall, parseEvents, summarize } from "../src/trace.js";

const fixture = (name) => fs.readFileSync(new URL(`fixtures/${name}`, import.meta.url), "utf8");

test("a pharo-agent command is a call to the image tool it names", () => {
  assert.deepEqual(classifyCall("shell", { command: "pharo-agent pharo test_run '{}'" }), { surface: "cli", name: "test_run" });
  assert.deepEqual(classifyCall("bash", { command: "cd x && pharo-agent image start eval" }), { surface: "cli", name: "image_start" });
  assert.deepEqual(classifyCall("shell", { command: "pharo-agent --help" }), { surface: "cli", name: "help" });
});

test("work on the projection is attributed to PIFS, whatever the host tool", () => {
  assert.deepEqual(classifyCall("write", { path: ".pharo-agent/mounts/eval/tonel/P/C.class.st" }), { surface: "pifs", name: "write" });
  assert.deepEqual(classifyCall("shell", { command: "ls .pharo-agent/mounts/eval/tonel" }), { surface: "pifs", name: "shell" });
  assert.deepEqual(classifyCall("read", { path: "pharo.AGENTS.md" }), { surface: "host", name: "read" });
});

test("the smoke run reads as it happened", () => {
  const summary = summarize(parseEvents(fixture("raindrops-pifs.jsonl")));
  assert.equal(summary.steps, 13);
  assert.equal(summary.finishReason, "stop");
  assert.equal(summary.callCount, 12);
  // Two reads and a write, plus a find and an ls inside the mount.
  assert.equal(summary.bySurface.pifs.calls, 5);
  assert.equal(summary.bySurface.cli, undefined);
  assert.equal(summary.guideRead, false);
  assert.equal(summary.agentRanTests, false);
  // The JavaScript `execute` tool answered a syntax error with a completed status.
  assert.equal(summary.byName["host:execute"].failed, 1);
  // Context is what the model read at a step, cached or not.
  assert.equal(summary.tokens.peakContext, 260 + 10904);
  assert.equal(summary.tokens.output, 2091);
  assert.ok(summary.tokens.processedInput > summary.tokens.newInput);
});
