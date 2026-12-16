import assert from "node:assert/strict";
import test from "node:test";
import { coverageOf, missingDraws, runCoverage, schemaOptions, toolCalls, usedOptions } from "../src/coverage.js";
import { mergeInventory } from "../src/inventory.js";

// Shaped like the image's contracts: a scope object, an enumeration with a
// default, a required name taking one value or several, a list of objects.
const compile = {
  type: "object",
  required: ["class", "source"],
  properties: {
    class: { type: "string" },
    source: { type: ["string", "array"], items: { type: "string" } },
    protocol: { type: "string" },
    side: { type: "string", enum: ["instance", "class"], default: "instance" },
    force: { type: "boolean", default: false },
  },
};
const search = {
  type: "object",
  required: ["name"],
  properties: {
    name: { type: "string" },
    kind: { type: "string", enum: ["implementors", "senders"] },
    offset: { type: "integer", default: 0 },
    scope: {
      type: "object",
      properties: {
        packages: { type: "array", items: { type: "string" } },
        side: { type: "string", enum: ["instance", "class", "both"], default: "both" },
      },
    },
  },
};
const rewrite = {
  type: "object",
  required: ["rules"],
  properties: {
    rules: {
      type: "array",
      items: { type: "object", required: ["match", "replacement"], properties: { match: { type: "string" }, replacement: { type: "string" }, name: { type: "string" } } },
    },
    confirm: { type: "boolean", default: false },
  },
};
const toolCall = {
  type: "object",
  required: ["name"],
  properties: { name: { type: "string" }, arguments: { type: "object", additionalProperties: true } },
};
const inventory = {
  tools: [
    { name: "method_compile", group: "methods", exposure: "advertised", inputSchema: compile },
    { name: "method_reference_search", group: "methods", exposure: "advertised", inputSchema: search },
    { name: "method_rewrite", group: "methods", exposure: "discoverable", inputSchema: rewrite },
    { name: "tool_call", group: "tool-catalog", exposure: "advertised", inputSchema: toolCall },
  ],
};
const mcp = (name, args, ok = true) => ({ surface: "mcp", name, args, ok });

test("an option is a choice the schema leaves to the caller", () => {
  // class and source are required; side=instance is the default; source[] is giving several.
  assert.deepEqual(schemaOptions(compile), ["source[]", "protocol", "side=class", "force"]);
  // Nested properties by path, and every value of an enumeration without a default.
  assert.deepEqual(schemaOptions(search), ["kind=implementors", "kind=senders", "offset", "scope.packages", "scope.side=instance", "scope.side=class"]);
  // The objects of a list by their path, their required properties left out.
  assert.deepEqual(schemaOptions(rewrite), ["rules.name", "confirm"]);
  // An object with no properties of its own is one option.
  assert.deepEqual(schemaOptions(toolCall), ["arguments"]);
});

test("a call uses the options it set to something other than their default", () => {
  const { used, invented } = usedOptions(compile, { class: "A", source: "foo ^ 1", side: "class", force: false, protocol: "accessing" });
  assert.deepEqual([...used].sort(), ["protocol", "side=class"]);
  assert.deepEqual([...invented], []);
  assert.deepEqual([...usedOptions(compile, { class: "A", source: "x", side: "instance" }).used], []);
});

test("the several-targets form counts only with more than one target", () => {
  assert.deepEqual([...usedOptions(compile, { class: "A", source: ["a", "b"] }).used], ["source[]"]);
  assert.deepEqual([...usedOptions(compile, { class: "A", source: ["a"] }).used], []);
});

test("nested options are read inside objects and lists of objects", () => {
  assert.deepEqual([...usedOptions(search, { name: "x", scope: { packages: ["P"], side: "class" }, offset: 25 }).used].sort(),
    ["offset", "scope.packages", "scope.side=class"]);
  assert.deepEqual([...usedOptions(rewrite, { rules: [{ match: "a", replacement: "b" }, { match: "c", replacement: "d", name: "n" }], confirm: true }).used].sort(),
    ["confirm", "rules.name"]);
});

test("a name the schema does not have is invented, at its path", () => {
  const { used, invented } = usedOptions(search, { name: "x", limit: 5, scope: { classes: ["A"] } });
  assert.deepEqual([...used], []);
  assert.deepEqual([...invented].sort(), ["limit", "scope.classes"]);
});

test("a tool_call counts for itself and for the tool it carried", () => {
  const calls = toolCalls([
    mcp("tool_call", { name: "method_rewrite", arguments: { rules: [{ match: "a", replacement: "b" }], confirm: true } }),
    // A model may send the nested arguments as JSON text.
    mcp("tool_call", { name: "method_rewrite", arguments: "{\"rules\":[{\"match\":\"a\",\"replacement\":\"b\",\"name\":\"r\"}]}" }),
    { surface: "host", name: "read", args: undefined, ok: true },
  ]);
  assert.deepEqual(calls.map((call) => call.tool), ["tool_call", "method_rewrite", "tool_call", "method_rewrite"]);
  assert.deepEqual(calls[3].args.rules[0].name, "r");
});

test("coverage sets what succeeded against the inventory, apart from what only failed", () => {
  const coverage = coverageOf(inventory, [
    [mcp("method_compile", { class: "A", source: "x", protocol: "p" }), mcp("method_compile", { class: "A", source: "x", side: "class" }, false)],
    [mcp("tool_call", { name: "method_rewrite", arguments: { rules: [{ match: "a", replacement: "b" }], confirm: true } }), mcp("package_create", {})],
  ]);
  const tool = (name) => coverage.tools.find((each) => each.name === name);
  assert.deepEqual(tool("method_compile"), {
    name: "method_compile", group: "methods", exposure: "advertised", calls: 2, ok: 1,
    options: ["source[]", "protocol", "side=class", "force"], used: ["protocol"], tried: ["side=class"], invented: [],
  });
  assert.deepEqual(tool("method_rewrite").used, ["confirm"]);
  assert.deepEqual(tool("tool_call").used, ["arguments"]);
  assert.equal(tool("method_reference_search").calls, 0);
  // Three of four tools succeeded at least once; two options of method_compile and rewrite, and arguments.
  assert.equal(coverage.toolsUsed, 3);
  assert.equal(coverage.toolCount, 4);
  assert.equal(coverage.optionsUsed, 3);
  assert.equal(coverage.optionCount, 4 + 6 + 2 + 1);
  assert.deepEqual(coverage.unknownTools, ["package_create"]);
});

test("a run keeps only the tools it called", () => {
  const coverage = runCoverage(inventory, [mcp("method_compile", { class: "A", source: ["a", "b"] })]);
  assert.deepEqual(Object.keys(coverage.tools), ["method_compile"]);
  assert.deepEqual(coverage.tools.method_compile.used, ["source[]"]);
  assert.equal(coverage.toolsUsed, 1);
});

const pluginInventory = () => ({
  tools: mergeInventory(
    [{ name: "method_compile", group: "methods", exposure: "advertised", source: "image", inputSchema: compile }],
    [
      { name: "image_start", inputSchema: { type: "object", properties: { image: { type: "string" } } } },
      { name: "method_compile", inputSchema: { type: "object", properties: { ...compile.properties, image: { type: "string" } } } },
    ],
  ),
});

test("a forwarding server adds its own tools, and one entry for the image tools it forwards", () => {
  const { tools } = pluginInventory();
  assert.deepEqual(tools.map((tool) => [tool.name, tool.group, tool.source]),
    [["method_compile", "methods", "image"], ["forwarded", "plexus", "plexus"], ["image_start", "plexus", "plexus"]]);
  assert.deepEqual(schemaOptions(tools[0].inputSchema), ["source[]", "protocol", "side=class", "force"], "the image's own schema is left alone");
  assert.deepEqual(schemaOptions(tools[1].inputSchema), ["image"]);
});

test("a set counts its own component: a forwarded call counts for the forwarding entry, its added arguments there", () => {
  const calls = [mcp("method_compile", { class: "A", source: "x", protocol: "p", image: "p13" }), mcp("image_start", { image: "p13" })];
  const plugin = coverageOf(pluginInventory(), [calls], { counts: "plexus" });
  assert.deepEqual(plugin.tools.map((tool) => [tool.name, tool.ok, tool.used]), [["forwarded", 1, ["image"]], ["image_start", 1, ["image"]]]);
  assert.equal(plugin.toolCount, 2);
  const image = coverageOf(pluginInventory(), [calls], { counts: "image" });
  assert.deepEqual(image.tools.map((tool) => [tool.name, tool.used, tool.invented]), [["method_compile", ["protocol"], []]]);
});

test("a forwarded tool_call counts for the forwarding entry once, with the arguments it gave the server", () => {
  const inventory = pluginInventory();
  inventory.tools.push({ name: "tool_call", group: "tool-catalog", source: "image", inputSchema: toolCall });
  const coverage = coverageOf(inventory, [[mcp("tool_call", { name: "method_compile", arguments: { class: "A", source: "x", image: "p13" } })]], { counts: "plexus" });
  const forwarded = coverage.tools.find((tool) => tool.name === "forwarded");
  assert.equal(forwarded.calls, 1);
  assert.deepEqual(forwarded.used, []);
});

test("work on a mount counts for the area it touched, each operation an option", () => {
  const area = (name, ops) => ({ name, group: "mount", source: "pifs", inputSchema: { type: "object", properties: Object.fromEntries(ops.map((op) => [op, { type: "boolean" }])) } });
  const inventory = { tools: [area("tonel", ["list", "read", "write", "rename"]), area("errors", ["list", "read"])] };
  const coverage = coverageOf(inventory, [[
    { surface: "pifs", name: "shell", ok: true, args: { mount: [{ op: "rename", path: "tonel/P/A.class.st" }, { op: "read", path: "errors/latest.txt" }] } },
    { surface: "pifs", name: "shell", ok: true, args: { mount: [{ op: "list", path: "" }, { op: "read", path: "secrets/x" }] } },
  ]], { counts: "pifs" });
  assert.deepEqual(coverage.tools.map((tool) => [tool.name, tool.used]), [["tonel", ["rename"]], ["errors", ["read"]]]);
  assert.deepEqual(coverage.unknownTools, ["secrets"]);
});

test("a task that means to bring out a tool or an option the component lost is told so", () => {
  const inventory = { tools: [
    { name: "class_get", source: "image", inputSchema: { properties: { name: { type: "string" }, offset: { type: "integer" } }, required: ["name"] } },
    { name: "image_list", source: "plexus", inputSchema: {} },
  ] };
  assert.deepEqual(missingDraws(inventory, { class_get: ["offset"] }, { counts: "image" }), []);
  assert.deepEqual(missingDraws(inventory, { class_get: ["offset", "includeComment"], class_info: [], image_list: [] }, { counts: "image" }),
    ["class_get includeComment", "class_info", "image_list"]);
});
