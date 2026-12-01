// A client for an MCP server over stdio, as an agent host runs one: the
// harness reads a server's tools/list this way, and sets up and grades the
// tasks of a server that has no other way in, such as pharo-launcher-mcp.
import { spawn } from "node:child_process";
import { runEnvironment } from "./exec.js";

/**
 * Start a server, hand `use` a session on it, and stop the server once `use`
 * is done. The session has listTools() and call(name, arguments).
 */
export async function withStdioServer({ command, args = [], cwd, env, timeoutMs = 600_000 }, use) {
  const child = spawn(command, args, { cwd, env: env ?? runEnvironment(), stdio: ["pipe", "pipe", "pipe"] });
  const pending = new Map();
  let nextId = 1;
  let buffer = "";
  let stderr = "";
  let dead;
  const failAll = (error) => {
    dead ??= error;
    for (const { reject } of pending.values()) reject(error);
    pending.clear();
  };
  child.on("error", failAll);
  child.stdin.on("error", failAll);
  child.on("exit", (code) => failAll(new Error(`${command} exited ${code}: ${stderr.slice(-2000)}`)));
  child.stderr.on("data", (chunk) => { stderr += chunk; });
  child.stdout.on("data", (chunk) => {
    buffer += chunk;
    let newline;
    while ((newline = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, newline);
      buffer = buffer.slice(newline + 1);
      let message;
      try { message = JSON.parse(line); } catch { continue; }
      const waiting = pending.get(message.id);
      if (!waiting) continue;
      pending.delete(message.id);
      if (message.error) waiting.reject(new Error(`${waiting.method}: ${JSON.stringify(message.error)}`));
      else waiting.resolve(message.result);
    }
  });
  const send = (message) => child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`);
  const request = (method, params) => new Promise((resolve, reject) => {
    if (dead) {
      reject(dead);
      return;
    }
    const id = nextId;
    nextId += 1;
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`${command}: no answer to ${method} in ${timeoutMs} ms: ${stderr.slice(-2000)}`));
    }, timeoutMs);
    pending.set(id, {
      method,
      resolve: (value) => { clearTimeout(timer); resolve(value); },
      reject: (error) => { clearTimeout(timer); reject(error); },
    });
    send({ id, method, params });
  });
  try {
    await request("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "pharo-agent-evals", version: "0" } });
    send({ method: "notifications/initialized" });
    return await use({
      listTools: async () => (await request("tools/list", {})).tools,
      call: (name, args = {}) => request("tools/call", { name, arguments: args }),
    });
  } finally {
    child.removeAllListeners("exit");
    child.kill();
  }
}

/** A tool result's text. */
export function resultText(result) {
  return (result?.content ?? []).map((part) => part.text ?? "").join("\n");
}

/** Call one tool and answer its text, failing when the tool reports an error. */
export async function callTool(session, name, args) {
  const result = await session.call(name, args);
  const text = resultText(result);
  if (result.isError) throw new Error(`${name} failed: ${text}`);
  return text;
}
