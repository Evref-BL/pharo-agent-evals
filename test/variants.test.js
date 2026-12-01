import assert from "node:assert/strict";
import test from "node:test";
import { hostConfig, variants } from "../src/variants.js";

test("wherever code mode is off, OpenCode's execute, its own tools and question are denied", () => {
  const denied = { execute: "deny", question: "deny", "opencode_*": "deny" };
  for (const variant of Object.values(variants).filter((each) => !each.codeMode)) {
    assert.deepEqual(hostConfig(variant), { permission: denied }, variant.id);
  }
});

test("the code-mode variant keeps OpenCode as pharo-mcp install sets it up", () => {
  assert.deepEqual(Object.values(variants).filter((each) => each.codeMode).map((each) => each.id), ["mcp-codemode"]);
  assert.deepEqual(hostConfig(variants["mcp-codemode"]), {});
});
