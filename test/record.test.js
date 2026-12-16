import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { useWorkDirectory } from "../src/exec.js";
import { notMeasured, resumed } from "../src/record.js";
import { summarize } from "../src/trace.js";

const suite = (changes = {}) => ({
  id: "s", set: "mcp", repeats: 1, template: "14", timeoutSeconds: 900, tasksDigest: "d",
  versions: { plexus: "1.11.1", modelDetails: { quantization_level: "Q4_K_M" } },
  variants: [{ id: "mcp" }], tasks: [{ id: "mcp/slow" }], ...changes,
});

test("a suite resumed gains the variants, tasks and repeats that are new to it", () => {
  const again = resumed(suite(), suite({ repeats: 3, variants: [{ id: "plugin" }], tasks: [{ id: "mcp/slow" }, { id: "mcp/history" }] }));
  assert.equal(again.repeats, 3);
  assert.deepEqual(again.variants.map((each) => each.id), ["mcp", "plugin"]);
  assert.deepEqual(again.tasks.map((each) => each.id), ["mcp/slow", "mcp/history"]);
});

test("a suite is not resumed with another version, model, time limit, tasks or configuration", () => {
  assert.throws(() => resumed(suite(), suite({ versions: { plexus: "1.12.0", modelDetails: { quantization_level: "Q4_K_M" } } })), /versions\.plexus: 1\.11\.1, now 1\.12\.0/);
  assert.throws(() => resumed(suite(), suite({ versions: { plexus: "1.11.1", modelDetails: { quantization_level: "Q8_0" } } })), /quantization_level/);
  assert.throws(() => resumed(suite(), suite({ timeoutSeconds: 60 })), /timeoutSeconds/);
  assert.throws(() => resumed(suite(), suite({ tasksDigest: "e" })), /tasksDigest/);
  assert.throws(() => resumed(suite(), suite({ configDigest: "e" })), /configDigest/);
});

test("a run whose model failed says nothing of the agent, and one whose model is slow or never ends does", () => {
  const start = { type: "step_start" };
  const finish = { type: "step_finish", part: { reason: "stop", tokens: {} } };
  const error = (type, message) => ({ type: "error", error: { type, message } });
  const why = (changes, ...events) => notMeasured({ exitCode: 0, timedOut: false, ...changes }, summarize(events));
  assert.match(why({ exitCode: 1 }, start, error("provider.invalid-request", "the model is gone")), /after 0 steps: the model is gone/);
  assert.match(why({ exitCode: 1 }, start, finish, start, error("provider.invalid-request", "the model is gone")), /after 1 steps: the model is gone/);
  assert.match(why({ exitCode: 143, timedOut: true }, start, finish, start, { type: "retry" }), /stopped answering/);
  assert.match(why({ exitCode: 143, timedOut: true }, start, { type: "retry" }), /stopped answering/);
  assert.equal(why({}, start, finish), undefined);
  assert.equal(why({ exitCode: 143, timedOut: true }, start, finish, start), undefined);
  assert.equal(why({ exitCode: 143, timedOut: true }, start), undefined);
  assert.equal(why({ exitCode: 1 }, start, finish, start, error("output-limit", "Response still truncated")), undefined);
});

test("the work directory is absolute, and nothing of the user's telemetry or OpenCode stays in the environment", () => {
  const before = { ...process.env };
  try {
    Object.assign(process.env, { OTEL_EXPORTER_OTLP_ENDPOINT: "x", OPENCODE_CONFIG: "x", PLEXUS_SCOPE: "x" });
    assert.equal(useWorkDirectory("work"), path.resolve("work"));
    assert.equal(process.env.PLEXUS_HOME, path.resolve("work/plexus"));
    assert.equal(process.env.XDG_CONFIG_HOME, path.resolve("work/config"));
    for (const name of ["OTEL_EXPORTER_OTLP_ENDPOINT", "OPENCODE_CONFIG", "PLEXUS_SCOPE"]) assert.equal(process.env[name], undefined, name);
  } finally {
    for (const name of Object.keys(process.env)) delete process.env[name];
    Object.assign(process.env, before);
  }
});
