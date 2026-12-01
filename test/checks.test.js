import assert from "node:assert/strict";
import test from "node:test";
import { misnoted } from "../tasks/plexus/images/task.js";
import { defaultHasNoProbe } from "../tasks/plugin/second-image/task.js";

test("images.md gives every image's Pharo version, not only eval's", () => {
  // As prerelease-1-plexus run 1 wrote it, copying image_list's lines.
  assert.deepEqual(misnoted("eval state=running mcp=script\nold state=running mcp=3.8.0-unreleased-8d9fcc5\nscratch state=stopped mcp=3.8.0-unreleased-8d9fcc5"),
    ["eval", "scratch", "old"]);
  assert.deepEqual(misnoted("eval: running, Pharo 14.0\nold: running\nscratch: not running"), ["scratch", "old"]);
  assert.deepEqual(misnoted("eval: running, Pharo 14.0\nold: running, Pharo 14.0\nscratch: not running, Pharo 14.0"), []);
});

test("a default image the agent deleted, or that will not start, fails its check instead of the grading", () => {
  const unused = () => { throw new Error("not called"); };
  assert.deepEqual(defaultHasNoProbe([{ name: "p13" }], { start: unused, call: unused }),
    { ok: false, detail: "the default image eval no longer exists" });
  const refused = () => { throw new Error("pharo-agent image start eval exited 1\nThere is no image eval."); };
  assert.deepEqual(defaultHasNoProbe([{ name: "eval" }], { start: refused, call: unused }),
    { ok: false, detail: "pharo-agent image start eval exited 1" });
  assert.deepEqual(defaultHasNoProbe([{ name: "eval" }], { start: () => {}, call: () => "true" }), { ok: false, detail: "true" });
  assert.deepEqual(defaultHasNoProbe([{ name: "eval" }], { start: () => {}, call: () => "false" }), { ok: true, detail: "false" });
});
