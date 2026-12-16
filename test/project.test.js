import assert from "node:assert/strict";
import test from "node:test";
import { Unanswered } from "../src/images.js";
import { restartUnsaved } from "../src/project.js";

/** A project that notes the stops and starts of its image. */
function project() {
  const did = [];
  return { did, images: { stop: async () => did.push("stop"), start: async () => did.push("start") } };
}

test("a restart whose call got no answer is done again, with what follows it", async () => {
  const lostOnce = project();
  let calls = 0;
  assert.equal(await restartUnsaved(lostOnce, async () => {
    calls += 1;
    if (calls === 1) throw new Unanswered("lost");
    return "graded";
  }), "graded");
  assert.deepEqual(lostOnce.did, ["stop", "start", "stop", "start"]);

  const neverAnswers = project();
  await assert.rejects(restartUnsaved(neverAnswers, async () => { throw new Unanswered("lost"); }), /lost/);
  assert.equal(neverAnswers.did.length, 6);

  // What the image answered is its answer, an error included.
  const refused = project();
  await assert.rejects(restartUnsaved(refused, async () => { throw new Error("test_run failed"); }), /test_run failed/);
  assert.equal(refused.did.length, 2);
});
