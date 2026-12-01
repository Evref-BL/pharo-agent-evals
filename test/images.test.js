import assert from "node:assert/strict";
import test from "node:test";
import { takesJson } from "../src/images.js";

test("the plugin's image commands are asked for JSON only when its usage offers --json", () => {
  // pharo-agent 0.18.0, which prints JSON and refuses --json.
  assert.equal(takesJson([
    "Usage:",
    "  pharo-agent image list",
    "",
    "List this project's images, the default, which are running now, and the mount of each",
    "running one.",
  ].join("\n")), false);
  // Its successor, which prints text, and the same JSON with --json.
  assert.equal(takesJson([
    "Usage:",
    "  pharo-agent image list [--json]",
    "",
    "List this project's images, the default, which are running now, and the mount of each",
    "running one.",
    "--json prints the answer as JSON, for a script.",
  ].join("\n")), true);
});
