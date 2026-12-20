// The agent hosts a suite may run its tasks in: each model in its maker's
// own app, and the local models in OpenCode. Each host has its own runs,
// reader of their events, and versions; the tasks, images, grading and
// coverage are shared.
//
// A model is measured with its host: two hosts give a model different
// prompts, tools and loops.
import * as claude from "./hosts/claude.js";
import * as codex from "./hosts/codex.js";
import * as opencode from "./hosts/opencode.js";

export const hosts = { opencode, claude, codex };

export function hostNamed(id) {
  const host = hosts[id];
  if (!host) throw new Error(`unknown host ${id}; the hosts are ${Object.keys(hosts).join(", ")}`);
  return host;
}

/**
 * The host of a model, by its name: Claude's in Claude Code, OpenAI's in
 * Codex, and Ollama's in OpenCode. Ollama names a model with its tag, such
 * as gpt-oss:20b, and the makers never do.
 */
export function hostFor(model = opencode.defaultModel) {
  if (model.includes(":")) return opencode;
  if (/^claude-/.test(model)) return claude;
  if (/^(?:gpt-|o\d)/.test(model)) return codex;
  return opencode;
}
