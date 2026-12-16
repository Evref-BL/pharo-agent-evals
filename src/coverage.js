// Which of the tools within reach a run used, and which of their options.
//
// An option is what a tool's input schema lets a caller choose:
//   - a property, by its path when it sits inside an object (scope.packages,
//     slots.pullUp) or inside the objects of a list (rules.name);
//   - a value of an enumeration other than its default (side=class);
//   - the several-targets form of a property that takes one value or a list
//     (name[]), when a call gives it more than one.
// A required property is not an option: every call that succeeds has it. A
// value equal to the schema's default chooses nothing and does not count.
// A call through tool_call counts for the tool it names, with the arguments
// it carried, as well as for tool_call itself.
//
// Work on a source projection counts for the area of the mount it touched
// (tonel, critiques, ...), each operation it made there an option.
//
// A set counts only its own component's tools: those of the inventory whose
// source is the set's. A server that forwards the image's tools has one
// entry for all of them, `forwards`, whose options are the arguments the
// server adds; any forwarded call counts for it.

const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const types = (property) => [].concat(property.type ?? []);
const severalForm = (property) => types(property).includes("array") && types(property).length > 1;

/** The schema an object-valued property describes, or of the objects in a list. */
function nestedSchema(property) {
  if (property.properties) return property;
  if (property.items?.properties) return property.items;
  return undefined;
}

/** Every option a schema offers, as the paths usedOptions answers. */
export function schemaOptions(schema, prefix = "") {
  const required = new Set(schema.required ?? []);
  const options = [];
  for (const [name, property] of Object.entries(schema.properties ?? {})) {
    const path = prefix ? `${prefix}.${name}` : name;
    const nested = nestedSchema(property);
    if (nested) {
      options.push(...schemaOptions(nested, path));
    } else if (property.enum) {
      options.push(...property.enum.filter((value) => value !== property.default).map((value) => `${path}=${value}`));
    } else {
      if (!required.has(name)) options.push(path);
      if (severalForm(property)) options.push(`${path}[]`);
    }
  }
  return options;
}

/** The options a call's arguments chose, and the names the schema does not have. */
export function usedOptions(schema, args, prefix = "") {
  const required = new Set(schema.required ?? []);
  const used = new Set();
  const invented = new Set();
  if (!isObject(args)) return { used, invented };
  for (const [name, value] of Object.entries(args)) {
    const path = prefix ? `${prefix}.${name}` : name;
    const property = schema.properties?.[name];
    if (!property) {
      invented.add(path);
      continue;
    }
    if (value === undefined || value === null) continue;
    const nested = nestedSchema(property);
    if (nested) {
      for (const each of Array.isArray(value) ? value : [value]) {
        const inner = usedOptions(nested, each, path);
        inner.used.forEach((option) => used.add(option));
        inner.invented.forEach((option) => invented.add(option));
      }
    } else if (property.enum) {
      if (value !== property.default) used.add(`${path}=${value}`);
    } else if (value !== property.default) {
      if (!required.has(name)) used.add(path);
      if (severalForm(property) && Array.isArray(value) && value.length > 1) used.add(`${path}[]`);
    }
  }
  return { used, invented };
}

/** A value a model may have sent as JSON text where an object was expected. */
function decoded(value) {
  if (typeof value !== "string") return value;
  try { return JSON.parse(value); } catch { return value; }
}

/**
 * The calls a run made to Pharo tools, whatever the surface: the call
 * itself, and for tool_call the call it carried.
 */
export function toolCalls(calls) {
  const found = [];
  for (const call of calls) {
    if (call.surface === "pifs") {
      for (const { op, path } of call.args?.mount ?? []) {
        const area = path.split("/")[0];
        if (area) found.push({ tool: area, args: { [op]: true }, ok: call.ok, via: "mount" });
      }
      continue;
    }
    if (call.surface !== "mcp" && call.surface !== "cli") continue;
    const args = isObject(call.args) ? call.args : {};
    // Code mode can name several tools in one program, with no arguments to read.
    for (const name of call.name.split("+")) found.push({ tool: name, args, ok: call.ok });
    if (call.name === "tool_call" && typeof args.name === "string") {
      found.push({ tool: args.name, args: decoded(args.arguments) ?? {}, ok: call.ok, via: "tool_call" });
    }
  }
  return found;
}

const emptyUse = () => ({ calls: 0, ok: 0, used: new Set(), tried: new Set(), invented: new Set() });

const pick = (args, names, keep) => Object.fromEntries(Object.entries(isObject(args) ? args : {}).filter(([name]) => names.has(name) === keep));

/**
 * Tools and options one run, or several, used against an inventory: every
 * tool in it, or, with `counts`, those of that source.
 */
export function coverageOf(inventory, callLists, { counts } = {}) {
  const schemas = new Map(inventory.tools.map((tool) => [tool.name, tool.inputSchema ?? {}]));
  const counted = inventory.tools.filter((tool) => !counts || tool.source === counts);
  const countedNames = new Set(counted.map((tool) => tool.name));
  const forwarder = inventory.tools.find((tool) => tool.forwards);
  const added = new Set(Object.keys(forwarder?.inputSchema?.properties ?? {}));
  const byTool = new Map();
  const unknownTools = new Set();
  const record = (tool, args, ok) => {
    if (!countedNames.has(tool)) return;
    const use = byTool.get(tool) ?? emptyUse();
    byTool.set(tool, use);
    use.calls += 1;
    const { used, invented } = usedOptions(schemas.get(tool), args);
    invented.forEach((option) => use.invented.add(option));
    if (ok) {
      use.ok += 1;
      used.forEach((option) => use.used.add(option));
    } else {
      used.forEach((option) => use.tried.add(option));
    }
  };
  for (const calls of callLists) {
    for (const { tool, args, ok, via } of toolCalls(calls)) {
      if (!schemas.has(tool)) {
        unknownTools.add(tool);
        continue;
      }
      const forwarded = forwarder && inventory.tools.find((each) => each.name === tool).source === "image";
      // The arguments a forwarding server adds are its own, not the image tool's;
      // a call carried by tool_call reached the server once, as tool_call.
      record(tool, forwarded ? pick(args, added, false) : args, ok);
      if (forwarded && via !== "tool_call") record(forwarder.name, pick(args, added, true), ok);
    }
  }
  const tools = counted.map((tool) => {
    const options = schemaOptions(tool.inputSchema ?? {});
    const use = byTool.get(tool.name) ?? emptyUse();
    return {
      name: tool.name,
      group: tool.group,
      exposure: tool.exposure,
      calls: use.calls,
      ok: use.ok,
      options,
      used: options.filter((option) => use.used.has(option)),
      tried: options.filter((option) => use.tried.has(option) && !use.used.has(option)),
      invented: [...use.invented].sort(),
    };
  });
  return {
    tools,
    toolsUsed: tools.filter((tool) => tool.ok > 0).length,
    toolCount: tools.length,
    optionsUsed: tools.reduce((sum, tool) => sum + tool.used.length, 0),
    optionCount: tools.reduce((sum, tool) => sum + tool.options.length, 0),
    unknownTools: [...unknownTools].sort(),
  };
}

/** What a run's result keeps of its coverage: the tools it used and the options of each. */
export function runCoverage(inventory, calls, options) {
  const coverage = coverageOf(inventory, [calls], options);
  return {
    toolsUsed: coverage.toolsUsed,
    toolCount: coverage.toolCount,
    optionsUsed: coverage.optionsUsed,
    optionCount: coverage.optionCount,
    tools: Object.fromEntries(coverage.tools.filter((tool) => tool.calls > 0)
      .map((tool) => [tool.name, { calls: tool.calls, ok: tool.ok, used: tool.used, tried: tool.tried, invented: tool.invented }])),
    unknownTools: coverage.unknownTools,
  };
}

/**
 * What a task's `draws` names that the inventory does not have: tools of the
 * source counted, and properties or options of theirs. A property may be
 * required, as a forwarded call's image is while several images run.
 */
export function missingDraws(inventory, draws, { counts } = {}) {
  return Object.entries(draws ?? {}).flatMap(([name, wanted]) => {
    const tool = inventory.tools.find((each) => each.name === name && (!counts || each.source === counts));
    if (!tool) return [name];
    const options = new Set([...schemaOptions(tool.inputSchema ?? {}), ...Object.keys(tool.inputSchema?.properties ?? {})]);
    return wanted.filter((option) => !options.has(option)).map((option) => `${name} ${option}`);
  });
}
