// The tools a variant puts within an agent's reach, each with its input
// schema, read from the running system rather than listed here: a list in
// the harness would drift from the tools and nothing would notice.
//
// - The image: every tool its running MCP servers have registered,
//   advertised in tools/list or reachable only through tool_call.
// - The plugin's MCP server, for a variant with the plugin: its own
//   tools/list, which adds the image lifecycle tools and an `image` argument
//   to the image tools it forwards.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { binDirectory, pharo, runEnvironment, st } from "./exec.js";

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
    pharo(projectDir, "image_evaluate", { code: catalogueCode(file) });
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
export function listStdioTools({ command, args = [], cwd, timeoutMs = 120_000 }) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, env: runEnvironment(), stdio: ["pipe", "pipe", "pipe"] });
    let buffer = "";
    let stderr = "";
    const timer = setTimeout(() => { child.kill(); reject(new Error(`${command} gave no tools/list in ${timeoutMs} ms: ${stderr}`)); }, timeoutMs);
    const send = (message) => child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`);
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    child.on("error", reject);
    child.stdout.on("data", (chunk) => {
      buffer += chunk;
      let newline;
      while ((newline = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, newline);
        buffer = buffer.slice(newline + 1);
        let message;
        try { message = JSON.parse(line); } catch { continue; }
        if (message.id === 1) {
          send({ method: "notifications/initialized" });
          send({ id: 2, method: "tools/list" });
        } else if (message.id === 2) {
          clearTimeout(timer);
          child.kill();
          if (message.error) reject(new Error(`tools/list: ${JSON.stringify(message.error)}`));
          else resolve(message.result.tools);
        }
      }
    });
    send({ id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "pharo-agent-evals", version: "0" } } });
  });
}

/**
 * The image's catalogue, with the tools of the server the host talks to
 * merged in: a tool only that server has is added, and a tool both have
 * takes the properties the server adds to it.
 */
export function mergeInventory(catalogue, serverTools = []) {
  const tools = catalogue.map((tool) => ({ ...tool }));
  for (const served of serverTools) {
    const known = tools.find((tool) => tool.name === served.name);
    if (!known) {
      tools.push({ name: served.name, group: "plugin", exposure: "advertised", source: "plugin", inputSchema: served.inputSchema ?? {} });
      continue;
    }
    const extra = Object.entries(served.inputSchema?.properties ?? {}).filter(([name]) => !(name in (known.inputSchema.properties ?? {})));
    if (extra.length) {
      known.inputSchema = { ...known.inputSchema, properties: { ...known.inputSchema.properties, ...Object.fromEntries(extra) } };
    }
  }
  return tools.sort((a, b) => a.group.localeCompare(b.group) || a.name.localeCompare(b.name));
}

/** What a variant puts within the agent's reach, read from its running image and servers. */
export async function inventoryFor(project, variant) {
  const catalogue = imageCatalogue(project.dir);
  // The plugin's CLI reaches the same tools its server lists.
  const serverTools = variant.standaloneMcp
    ? []
    : await listStdioTools({ command: path.join(binDirectory, "pharo-agent"), args: ["mcp"], cwd: project.dir });
  return { variant: variant.id, read: new Date().toISOString(), tools: mergeInventory(catalogue, serverTools) };
}
