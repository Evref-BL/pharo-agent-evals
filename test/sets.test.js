import assert from "node:assert/strict";
import test from "node:test";
import { defaultTemplate, setTemplate } from "../src/sets.js";

test("a set's images are made from the template asked for, else the set's, else the default", () => {
  const studies = { id: "studies", template: "10" };
  assert.equal(setTemplate(studies, "12"), "12");
  assert.equal(setTemplate(studies, undefined), "10");
  assert.equal(setTemplate(studies, ""), "10");
  assert.equal(setTemplate({ id: "mcp" }, undefined), defaultTemplate);
});
