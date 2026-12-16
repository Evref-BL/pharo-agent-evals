// The tools a variant puts within an agent's reach, each with its input
// schema and the component it is part of (`source`), read from the running
// system rather than listed here: a list in the harness would drift from the
// tools and nothing would notice.
//
// - image: every tool the image's running MCP servers have registered,
//   advertised in tools/list or reachable only through tool_call.
// - plexus: the tools/list of the server the agent talks to. Its own tools,
//   and one entry, `forwarded`, for the image tools it passes on, with the
//   arguments it adds to them.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { st } from "./exec.js";
import { callImage } from "./images.js";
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
async function imageCatalogue(images) {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "pharo-evals-catalogue-")), "tools.json");
  try {
    await callImage(images, "evaluate", { code: catalogueCode(file) });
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
function listStdioTools(server) {
  return withStdioServer({ timeoutMs: 120_000, ...server }, (session) => session.listTools());
}

export const forwardedName = "forwarded";

/**
 * The image's catalogue with the tools of the server the host talks to: a
 * tool only that server has is the server's own, and the arguments it adds
 * to the image tools it forwards go to one entry for all of them.
 */
export function mergeInventory(catalogue, serverTools = [], source = "plexus") {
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

/** What a variant puts within the agent's reach, read from its running image and servers. */
export async function inventoryFor(project) {
  const read = new Date().toISOString();
  const catalogue = await imageCatalogue(project.images);
  const tools = project.server ? mergeInventory(catalogue, await listStdioTools(project.server)) : catalogue;
  return { variant: project.variant, read, tools };
}
