// The agent hosts a suite may run its tasks in. Each has its own runs,
// reader of their events, and versions; the tasks, images, grading and
// coverage are shared.
//
// - opencode: the local models through Ollama, and the models of the
//   providers OpenCode signs in to, such as openai/gpt-6.2-sol on a ChatGPT
//   plan.
// - claude: Claude Code, the one host a Claude subscription may run.
//
// A suite that runs a model through two hosts measures two pairs of a host
// and a model: the hosts' prompts, tools and loops differ.
import * as claude from "./hosts/claude.js";
import * as opencode from "./hosts/opencode.js";

export const hosts = { opencode, claude };

export function hostNamed(id) {
  const host = hosts[id];
  if (!host) throw new Error(`unknown host ${id}; the hosts are ${Object.keys(hosts).join(", ")}`);
  return host;
}
