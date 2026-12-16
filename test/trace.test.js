import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { classifyCall, compactArgs, parseEvents, shellMountOps, summarize, writesClassInto } from "../src/trace.js";

const fixture = (name) => fs.readFileSync(new URL(`fixtures/${name}`, import.meta.url), "utf8");

test("a plexus command is a call to the image tool it names", () => {
  assert.deepEqual(classifyCall("bash", { command: "cd x && plexus image start eval" }), { surface: "cli", name: "image_start" });
  assert.deepEqual(classifyCall("shell", { command: "npx --yes @evref-bl/plexus@1.11.1 image list" }), { surface: "cli", name: "image_list" });
  assert.deepEqual(classifyCall("shell", { command: "cat plexus.md" }), { surface: "host", name: "shell" });
});

test("work on a projection is attributed to PIFS, whatever the host tool, with what it did there", () => {
  assert.deepEqual(classifyCall("write", { path: "pharo-image-fs/tonel/P/C.class.st" }),
    { surface: "pifs", name: "write", mount: [{ op: "write", path: "tonel/P/C.class.st" }] });
  assert.deepEqual(classifyCall("shell", { command: "ls pharo-image-fs/tonel" }),
    { surface: "pifs", name: "shell", mount: [{ op: "list", path: "tonel" }] });
  assert.deepEqual(classifyCall("grep", { pattern: "foo", path: "/p/pharo-image-fs/tonel" }),
    { surface: "pifs", name: "grep", mount: [{ op: "read", path: "tonel" }] });
  assert.deepEqual(classifyCall("read", { path: "pharo.AGENTS.md" }), { surface: "host", name: "read" });
});

test("a shell command's operations on a mount follow its command words and its cd", () => {
  assert.deepEqual(shellMountOps("mv pharo-image-fs/tonel/P/A.class.st pharo-image-fs/tonel/Q/A.class.st"),
    [{ op: "rename", path: "tonel/P/A.class.st" }, { op: "rename", path: "tonel/Q/A.class.st" }]);
  assert.deepEqual(shellMountOps("cat pharo-image-fs/errors/latest.txt; cat > pharo-image-fs/tonel/P/A.class.st <<EOF"),
    [{ op: "read", path: "errors/latest.txt" }, { op: "write", path: "tonel/P/A.class.st" }]);
  assert.deepEqual(shellMountOps("cd pharo-image-fs/tonel/Old && rm X.extension.st && cd .. && rmdir Old"),
    [{ op: "delete", path: "tonel/Old/X.extension.st" }, { op: "rmdir", path: "tonel/Old" }]);
  assert.deepEqual(shellMountOps("cd pharo-image-fs/repositories/library && git add -A && git commit -m x"),
    [{ op: "git", path: "repositories/library" }, { op: "git", path: "repositories/library" }]);
  assert.deepEqual(shellMountOps("sed -i '' s/a/b/ pharo-image-fs/tonel/P/A.class.st"), [{ op: "write", path: "tonel/P/A.class.st" }]);
  assert.deepEqual(shellMountOps("cd pharo-image-fs && cd ../.. && ls"), []);
});

test("heredocs, quotes, option values and copies do not invent operations on a mount", () => {
  // A heredoc's body is not commands, and its redirect is a write.
  assert.deepEqual(shellMountOps("cd pharo-image-fs/tonel/P && cat > A.class.st <<'EOF'\nClass {\n\t#name : #A\n}\nEOF"),
    [{ op: "write", path: "tonel/P/A.class.st" }]);
  // A separator inside quotes does not split the command.
  assert.deepEqual(shellMountOps(`sed -i "" "s/a/b/g; s/c/d/g" pharo-image-fs/tonel/P/A.class.st`), [{ op: "write", path: "tonel/P/A.class.st" }]);
  // Option values and a grep's pattern are not paths.
  assert.deepEqual(shellMountOps("cd pharo-image-fs/tonel/P && head -n 60 A.class.st && grep -n books A.class.st"),
    [{ op: "read", path: "tonel/P/A.class.st" }, { op: "read", path: "tonel/P/A.class.st" }]);
  assert.deepEqual(shellMountOps("cd pharo-image-fs && grep -rn EvalBok tonel && git -C repositories/library status"),
    [{ op: "read", path: "tonel" }, { op: "git", path: "repositories/library" }]);
  // Copying out of the mount reads it.
  assert.deepEqual(shellMountOps("cp pharo-image-fs/tonel/P/A.class.st /tmp/a.st"), [{ op: "read", path: "tonel/P/A.class.st" }]);
});

test("a file tool's mount paths come from its path fields, not from what it writes", () => {
  assert.deepEqual(classifyCall("write", { filePath: "notes.md", content: "see pharo-image-fs/errors/latest.txt" }), { surface: "host", name: "write" });
  assert.deepEqual(classifyCall("apply_patch", { patchText: "*** Begin Patch\n*** Update File: pharo-image-fs/tonel/P/A.class.st\n@@\n-x\n+y\n*** End Patch" }),
    { surface: "pifs", name: "apply_patch", mount: [{ op: "write", path: "tonel/P/A.class.st" }] });
});

test("an MCP tool is the image's, whichever server the harness registered", () => {
  assert.deepEqual(classifyCall("pharo_image_list", {}), { surface: "mcp", name: "image_list" });
  assert.deepEqual(classifyCall("plexus_class_get", {}), { surface: "mcp", name: "class_get" });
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
