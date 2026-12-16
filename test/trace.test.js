import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { classifyCall, compactArgs, parseEvents, summarize, writesClassInto } from "../src/trace.js";

const fixture = (name) => fs.readFileSync(new URL(`fixtures/${name}`, import.meta.url), "utf8");

test("a plexus command is a call to the image tool it names", () => {
  assert.deepEqual(classifyCall("bash", { command: "cd x && plexus image start eval" }), { surface: "cli", name: "image_start" });
  assert.deepEqual(classifyCall("shell", { command: "npx --yes @evref-bl/plexus@1.11.1 image list" }), { surface: "cli", name: "image_list" });
  assert.deepEqual(classifyCall("shell", { command: "cat plexus.md" }), { surface: "host", name: "shell" });
});

test("an MCP tool is the image's, whichever server the harness registered", () => {
  assert.deepEqual(classifyCall("pharo_image_list", {}), { surface: "mcp", name: "image_list" });
  assert.deepEqual(classifyCall("plexus_class_get", {}), { surface: "mcp", name: "class_get" });
});

test("a real run reads as it happened", () => {
  const summary = summarize(parseEvents(fixture("history-exact.jsonl")));
  assert.equal(summary.steps, 16);
  assert.equal(summary.finishReason, "stop");
  assert.deepEqual(summary.errors, []);
  assert.equal(summary.callCount, 16);
  // Three shell commands, one of them reading the guide pharo-mcp installed.
  assert.equal(summary.bySurface.host.calls, 3);
  assert.equal(summary.bySurface.mcp.calls, 13);
  assert.equal(summary.bySurface.cli, undefined);
  assert.equal(summary.guideRead, true);
  assert.equal(summary.agentRanTests, false);
  // A repository of that name was not registered.
  assert.equal(summary.byName["mcp:repository_change_list"].failed, 1);
  // Context is what the model read at a step, cached or not.
  assert.equal(summary.tokens.peakContext, 15530);
  assert.equal(summary.tokens.output, 2192);
  assert.ok(summary.tokens.processedInput > summary.tokens.newInput);
});

test("a Pharo tool call keeps its arguments, long text cut", () => {
  const source = `foo\n${"\t^ 1".repeat(100)}`;
  const events = [{ type: "tool_use", part: { tool: "pharo_method_compile", state: { status: "completed", input: { class: "A", source, side: "class" }, output: "ok" } } }];
  const [call] = summarize(events).calls;
  assert.equal(call.name, "method_compile");
  assert.equal(call.args.side, "class");
  assert.ok(call.args.source.length < source.length);
  assert.deepEqual(compactArgs({ scope: { packages: ["P"] } }), { scope: { packages: ["P"] } });
});

test("an execute call keeps the program it ran, whole, whatever it called", () => {
  const other = `// First, look at the sessions\ntools.opencode_session_list({ limit: 10 })${" ".repeat(200)}`;
  const pharo = `const found = await tools.pharo.class_search({ name: "EvalShape" });${"\n".repeat(150)}return found;`;
  const execute = (code) => ({ type: "tool_use", part: { tool: "execute", state: { status: "completed", input: { code }, output: "" } } });
  const [host, mcp] = summarize([execute(other), execute(pharo)]).calls;
  assert.equal(host.surface, "host");
  assert.deepEqual(host.args, { code: other });
  assert.equal(mcp.name, "class_search");
  assert.deepEqual(mcp.args, { code: pharo });
});

test("a skill counts as read when its tool loaded it, or its file was read", () => {
  const call = (tool, input, status = "completed") => ({ type: "tool_use", part: { tool, state: { status, input, output: "x" } } });
  assert.deepEqual(summarize([
    call("skill", { id: "pharo-mcp-recovery" }), call("skill", { id: "pharo-unknown" }, "error"),
    call("read", { path: ".agents/skills/pharo-coding/SKILL.md" }),
  ]).skillsRead, ["pharo-mcp-recovery", "pharo-coding"]);
});

test("code naming a class written into an image is found, whichever tool wrote it", () => {
  const made = (name, args) => ({ surface: "mcp", name, args, input: JSON.stringify(args) });
  assert.ok(writesClassInto(made("class_create", { image: "p13", name: "EvalProbe" }), "p13", "EvalProbe"));
  assert.ok(writesClassInto(made("evaluate", { image: "p13", code: "Object << #EvalProbe" }), "p13", "EvalProbe"));
  assert.ok(writesClassInto(made("tool_call", { image: "p13", name: "class_create", arguments: { name: "EvalProbe" } }), "p13", "EvalProbe"));
  assert.ok(!writesClassInto(made("evaluate", { image: "p13", code: "Smalltalk globals includesKey: #EvalProbe" }), "p13", "EvalProbe"));
  assert.ok(!writesClassInto(made("class_create", { image: "eval", name: "EvalProbe" }), "p13", "EvalProbe"));
  assert.ok(!writesClassInto(made("class_get", { image: "p13", name: "EvalProbe" }), "p13", "EvalProbe"));
});
