// The tools a variant puts within an agent's reach, each with its input
// schema and the component it is part of (`source`), read from the running
// system rather than listed here: a list in the harness would drift from the
// tools and nothing would notice.
//
// - image: every tool the image's running MCP servers have registered,
//   advertised in tools/list or reachable only through tool_call.
// - plugin, plexus: the tools/list of the server the agent talks to. Its
//   own tools, and one entry, `forwarded`, for the image tools it passes on,
//   with the arguments it adds to them.
// - launcher: pharo-launcher-mcp's tools/list.
// - pifs: each area of the mounted projection, its options the operations
//   the area takes.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pharo, st } from "./exec.js";
import { withStdioServer } from "./mcpClient.js";

const catalogueCode = (file) => `| tools |
tools := Dictionary new.
MCP runningServers do: [ :server |
	server toolRegistry tools do: [ :tool |
		tools at: tool name ifAbsentPut: [ server toolRegistry contractForTool: tool ] ] ].
${st(file)} asFileReference ensureDelete; writeStreamDo: [ :stream |
	(STONWriter on: stream) jsonMode: true; referencePolicy: #ignore; nextPut: tools values asArray ].
tools size printString`;

/** Every tool the image has registered, with its group, exposure and input schema. */
export function imageCatalogue(projectDir) {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "pharo-evals-catalogue-")), "tools.json");
  try {
    pharo(projectDir, "evaluate", { code: catalogueCode(file) });
    return JSON.parse(fs.readFileSync(file, "utf8")).map((contract) => ({
      name: contract.name,
      group: contract.group,
      exposure: contract.exposure === "static" ? "advertised" : "discoverable",
      source: "image",
      inputSchema: contract.inputSchema ?? {},
    }));
  } finally {
    fs.rmSync(path.dirname(file), { recursive: true, force: true });
  }
}

/** tools/list of an MCP server over stdio, as an agent host asks for it. */
export function listStdioTools(server) {
  return withStdioServer({ timeoutMs: 120_000, ...server }, (session) => session.listTools());
}

export const forwardedName = "forwarded";

/**
 * The image's catalogue with the tools of the server the host talks to: a
 * tool only that server has is the server's own, and the arguments it adds
 * to the image tools it forwards go to one entry for all of them.
 */
export function mergeInventory(catalogue, serverTools = [], source = "plugin") {
  const tools = catalogue.map((tool) => ({ ...tool }));
  const added = { type: "object", properties: {}, required: [] };
  let forwards = 0;
  for (const served of serverTools) {
    const known = catalogue.find((tool) => tool.name === served.name);
    if (!known) {
      tools.push({ name: served.name, group: source, exposure: "advertised", source, inputSchema: served.inputSchema ?? {} });
      continue;
    }
    forwards += 1;
    for (const [name, property] of Object.entries(served.inputSchema?.properties ?? {})) {
      if (name in (known.inputSchema.properties ?? {})) continue;
      added.properties[name] = property;
      if ((served.inputSchema.required ?? []).includes(name) && !added.required.includes(name)) added.required.push(name);
    }
  }
  if (forwards) tools.push({ name: forwardedName, group: source, exposure: "advertised", source, forwards, inputSchema: added });
  return tools.sort((a, b) => a.group.localeCompare(b.group) || a.name.localeCompare(b.name));
}

// The operations PIFS's endpoint dispatches, read from the method that does.
const operationsCode = `((PIFSServer >> #responseObjectForOperation:request:) ast allChildren
	select: [ :node | node isMessage and: [ node selector = #= and: [ node receiver isVariable and: [ node receiver name = #operation ] ] ] ]
	thenCollect: [ :node | node arguments first value ]) asArray`;

/**
 * The areas of a mounted projection, as its root lists them, and what each
 * takes: a writable area every operation of the endpoint but stat, which
 * answers for all of them; a read-only one, listing and reading; an area of
 * links to Git checkouts, Git as well.
 */
export function mountCatalogue(project) {
  const operations = [...pharo(project.dir, "evaluate", { code: operationsCode }).matchAll(/'([a-z]+)'/g)]
    .map((match) => match[1]).filter((op) => op !== "stat");
  return fs.readdirSync(project.mountPath).sort().map((area) => {
    const areaPath = path.join(project.mountPath, area);
    const writable = (fs.statSync(areaPath).mode & 0o200) !== 0;
    const ops = writable ? operations : operations.filter((op) => op === "list" || op === "read");
    const links = fs.readdirSync(areaPath).map((name) => path.join(areaPath, name)).filter((entry) => fs.lstatSync(entry).isSymbolicLink());
    if (links.some((link) => fs.existsSync(path.join(link, ".git")))) ops.push("git");
    return {
      name: area, group: "mount", exposure: "advertised", source: "pifs",
      inputSchema: { type: "object", properties: Object.fromEntries(ops.map((op) => [op, { type: "boolean" }])) },
    };
  });
}

/** What a variant puts within the agent's reach, read from its running image and servers. */
export async function inventoryFor(project, variant) {
  const read = new Date().toISOString();
  if (variant.launcherMcp) {
    const tools = (await listStdioTools(project.server)).map((tool) => ({
      name: tool.name, group: "launcher", exposure: "advertised", source: "launcher", inputSchema: tool.inputSchema ?? {},
    }));
    return { variant: variant.id, read, tools };
  }
  const catalogue = imageCatalogue(project.dir);
  if (variant.projection) return { variant: variant.id, read, tools: [...catalogue, ...mountCatalogue(project)] };
  if (!project.server) return { variant: variant.id, read, tools: catalogue };
  const source = variant.plexusMcp ? "plexus" : "plugin";
  return { variant: variant.id, read, tools: mergeInventory(catalogue, await listStdioTools(project.server), source) };
}
