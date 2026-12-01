import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { imageFiles, keepPristine, restorePristine } from "../src/pristine.js";

/** An image directory as PLexus makes one, and a project's state directory. */
function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pristine-"));
  const imageDir = path.join(root, "store", "scope-eval");
  const state = path.join(root, "project", ".pharo-agent");
  fs.mkdirSync(imageDir, { recursive: true });
  fs.mkdirSync(state, { recursive: true });
  const image = path.join(imageDir, "scope-eval.image");
  const changes = path.join(imageDir, "scope-eval.changes");
  fs.writeFileSync(image, "image as created");
  fs.writeFileSync(changes, "changes as created");
  return { root, imageDir, state, image, changes, files: [image, changes] };
}

test("a run's saved image and its changes are put back, after the image is stopped", () => {
  const { state, image, changes, files } = fixture();
  assert.equal(keepPristine(state, () => files), true);
  // What a run leaves: a saved image, compiles appended to its changes.
  fs.writeFileSync(image, "image a run saved");
  fs.appendFileSync(changes, " and a run's compiles");
  const order = [];
  const restored = restorePristine(state, () => {
    order.push(`stopped, image: ${fs.readFileSync(image, "utf8")}`);
  });
  assert.equal(restored, true);
  assert.deepEqual(order, ["stopped, image: image a run saved"]);
  assert.equal(fs.readFileSync(image, "utf8"), "image as created");
  assert.equal(fs.readFileSync(changes, "utf8"), "changes as created");
});

test("the copy is taken once, and the image is asked for its files only then", () => {
  const { state, image, files } = fixture();
  let asked = 0;
  const ask = () => { asked += 1; return files; };
  assert.equal(keepPristine(state, ask), true);
  fs.writeFileSync(image, "image a run saved");
  assert.equal(keepPristine(state, ask), false);
  assert.equal(asked, 1);
  restorePristine(state, () => {});
  assert.equal(fs.readFileSync(image, "utf8"), "image as created");
});

test("an image never copied is neither stopped nor touched", () => {
  const { state, image } = fixture();
  fs.writeFileSync(image, "image a run saved");
  let stopped = false;
  assert.equal(restorePristine(state, () => { stopped = true; }), false);
  assert.equal(stopped, false);
  assert.equal(fs.readFileSync(image, "utf8"), "image a run saved");
});

test("an image made again is copied again, never replaced by its predecessor", () => {
  const { imageDir, state, image, changes, files } = fixture();
  keepPristine(state, () => files);
  // Deleting the image deletes its directory, the copy with it.
  fs.rmSync(imageDir, { recursive: true });
  fs.mkdirSync(imageDir, { recursive: true });
  fs.writeFileSync(image, "image made again");
  fs.writeFileSync(changes, "changes made again");
  let stopped = false;
  assert.equal(restorePristine(state, () => { stopped = true; }), false);
  assert.equal(stopped, false);
  assert.equal(keepPristine(state, () => files), true);
  fs.writeFileSync(image, "image a run saved");
  restorePristine(state, () => {});
  assert.equal(fs.readFileSync(image, "utf8"), "image made again");
});

test("the copy sits in the image's directory, under no name an image is found by", () => {
  const { imageDir, state, files } = fixture();
  keepPristine(state, () => files);
  const copies = fs.readdirSync(path.join(imageDir, "eval-pristine"));
  assert.equal(copies.length, 2);
  assert.ok(copies.every((name) => !name.endsWith(".image") && !name.endsWith(".changes")), copies.join(", "));
  assert.deepEqual(fs.readdirSync(imageDir).sort(), ["eval-pristine", "scope-eval.changes", "scope-eval.image"]);
});

test("a file the image names that is not there is refused before anything is copied", () => {
  const { state, image } = fixture();
  assert.throws(() => keepPristine(state, () => [image, `${image}.missing`]), /not there: .*\.missing$/);
  assert.equal(fs.existsSync(path.join(state, "eval-pristine.json")), false);
});

test("the image's files are read from its answer, a Smalltalk string", () => {
  const answer = "'/Users/a/images/it''s-eval/it''s-eval.image\n/Users/a/images/it''s-eval/it''s-eval.changes'";
  assert.deepEqual(imageFiles(answer), ["/Users/a/images/it's-eval/it's-eval.image", "/Users/a/images/it's-eval/it's-eval.changes"]);
  // What an evaluation warned about follows its value.
  assert.deepEqual(imageFiles(`'/i/x.image\n/i/x.changes'\nDeprecation: something`), ["/i/x.image", "/i/x.changes"]);
  assert.throws(() => imageFiles("nil"), /image and changes/);
  assert.throws(() => imageFiles("'relative.image\nrelative.changes'"), /image and changes/);
});
