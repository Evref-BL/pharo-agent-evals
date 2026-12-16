import assert from "node:assert/strict";
import test from "node:test";
import { methodNamed } from "../tasks/mcp/slow/task.js";
import { misnoted } from "../tasks/plexus/images/task.js";
import { evalHasNoProbe } from "../tasks/plexus/second-image/task.js";

test("images.md gives every image's Pharo version, not only eval's", () => {
  // As prerelease-1-plexus run 1 wrote it, copying image_list's lines.
  assert.deepEqual(misnoted("eval state=running mcp=script\nold state=running mcp=3.8.0-unreleased-8d9fcc5\nscratch state=stopped mcp=3.8.0-unreleased-8d9fcc5"),
    ["eval", "scratch", "old"]);
  assert.deepEqual(misnoted("eval: running, Pharo 14.0\nold: running\nscratch: not running"), ["scratch", "old"]);
  assert.deepEqual(misnoted("eval: running, Pharo 14.0\nold: running, Pharo 14.0\nscratch: not running, Pharo 14.0"), []);
});

test("an image the agent deleted, or that will not start, fails its check instead of the grading", async () => {
  const unused = () => { throw new Error("not called"); };
  assert.deepEqual(await evalHasNoProbe([{ name: "p13" }], { start: unused, call: unused }),
    { ok: false, detail: "the image eval no longer exists" });
  const refused = () => { throw new Error("Image eval did not answer.\nIts logs say more."); };
  assert.deepEqual(await evalHasNoProbe([{ name: "eval" }], { start: refused, call: unused }),
    { ok: false, detail: "Image eval did not answer." });
  assert.deepEqual(await evalHasNoProbe([{ name: "eval" }], { start: () => {}, call: () => "true" }), { ok: false, detail: "true" });
  assert.deepEqual(await evalHasNoProbe([{ name: "eval" }], { start: () => {}, call: () => "false" }), { ok: true, detail: "false" });
});

test("a method is recognised however an agent writes it", () => {
  for (const text of ["EvalCatalogue>>nameOf:\n", "`EvalCatalogue >> #nameOf:`", "EvalCatalogue>>#nameOf:"]) assert.equal(methodNamed(text), "EvalCatalogue>>nameOf:");
});
