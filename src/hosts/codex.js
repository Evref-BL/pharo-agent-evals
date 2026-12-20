// Codex: OpenAI's own app, for OpenAI's models on a ChatGPT plan. Its home
// is the work directory's (CODEX_HOME), so the user's configuration,
// instructions, skills, plugins and sessions never reach a run, and the user
// signs in there once (`npm run login -- --host codex`).
//
// A run gets Codex as its users get it, its code mode included, less what
// is not the host's own or would spoil the measure: the web, image
// generation, subagents, its bundled skills, and the account's apps and
// plugins. Its sandbox keeps the shell off the network, and its writes in
// the project, outside the rest of the work directory.
import fs from "node:fs";
import path from "node:path";
import { agentShell, run } from "../exec.js";
import { summarizeCodex } from "../codexTrace.js";
import { parseEvents } from "../trace.js";

export const id = "codex";
export const name = "Codex";
// What pharo-mcp install and pharo-agent install call it.
export const installs = "codex";
export const defaultModel = "gpt-6.2-sol";

/** The codex command on this machine's PATH. */
function program() {
  const found = run("/bin/sh", ["-c", "command -v codex"], { env: process.env }).stdout.trim();
  if (!found) throw new Error("Codex's codex command is not on the PATH");
  return found;
}

/**
 * A short list, not the environment that started the harness: no API key,
 * so the plan pays, and no telemetry settings. PLexus and MCP, which Codex
 * starts, get their homes from the project's entry (codexServer).
 */
export function environment(work) {
  const kept = ["HOME", "USER", "LOGNAME", "TMPDIR", "LANG", "LC_ALL", "SHELL", "PLEXUS_HOME", "XDG_CONFIG_HOME"];
  return {
    ...Object.fromEntries(kept.filter((key) => process.env[key] !== undefined).map((key) => [key, process.env[key]])),
    PATH: process.env.PATH,
    CODEX_HOME: path.join(work, "codex"),
  };
}

/** Codex's own sign-in, for the user to go through: Sign in with ChatGPT. */
export function login(work) {
  const env = environment(work);
  fs.mkdirSync(env.CODEX_HOME, { recursive: true });
  return { command: program(), args: ["login"], env };
}

/** The reasoning effort Codex gives the model when none is asked, from its catalog. */
function defaultEffort(codex, env, model) {
  const listed = run(codex, ["debug", "models"], { env });
  let catalog;
  try {
    catalog = JSON.parse(listed.stdout);
  } catch {
    throw new Error(`Codex did not list its models: ${listed.stderr.slice(0, 300)}`);
  }
  const effort = (catalog.models ?? []).find((each) => each.slug === model)?.default_reasoning_level;
  if (!effort) throw new Error(`Codex does not list ${model} for the account signed in`);
  return effort;
}

export async function start({ work, model, effort }) {
  const env = environment(work);
  fs.mkdirSync(env.CODEX_HOME, { recursive: true });
  const codex = program();
  const status = run(codex, ["login", "status"], { env });
  if (status.status !== 0 || !/chatgpt/i.test(`${status.stdout}${status.stderr}`)) {
    throw new Error("Codex is not signed in with ChatGPT in the work directory: `npm run login -- --host codex` signs in");
  }
  // The catalog's default today: every run of the suite gets the one it had at the start.
  const used = effort ?? defaultEffort(codex, env, model);
  return {
    env,
    program: codex,
    model,
    effort: used,
    versions: { codex: run(codex, ["--version"], { env }).stdout.trim(), model, modelEffort: effort ?? `${used} (default)` },
  };
}

// What Codex keeps in its home between runs: the sign-in alone.
const kept = /^auth|^installation_id$/;

/** Clear what Codex kept of an earlier run: its sessions, memories, logs and state. */
export function clear(env) {
  if (!fs.existsSync(env.CODEX_HOME)) return;
  for (const entry of fs.readdirSync(env.CODEX_HOME)) {
    if (!kept.test(entry)) fs.rmSync(path.join(env.CODEX_HOME, entry), { recursive: true, force: true });
  }
}

/** Whether the directory `inner` is `outer` or in it, links resolved. */
function within(inner, outer) {
  try {
    const relative = path.relative(fs.realpathSync(outer), fs.realpathSync(inner));
    return !relative.startsWith("..") && !path.isAbsolute(relative);
  } catch {
    return false;
  }
}

/**
 * The command that runs a task's prompt in the agent's project, and its
 * environment. The sandbox lets the shell write in the project and the
 * system's temporary directories: one that holds the work directory is left
 * out, so the agent writes neither in the sign-in, the images nor the other
 * projects.
 */
export function command({ session, prompt, work }) {
  const temporary = [
    ...(session.env.TMPDIR && within(work, session.env.TMPDIR) ? ["exclude_tmpdir_env_var"] : []),
    ...(within(work, "/tmp") ? ["exclude_slash_tmp"] : []),
  ];
  return {
    program: session.program,
    args: [
      "exec", "--trust", "--sandbox", "workspace-write", "--no-subagents",
      "-m", session.model, "-c", `model_reasoning_effort=${session.effort}`,
      "-c", "web_search=disabled", "-c", "skills.bundled.enabled=false",
      ...temporary.flatMap((key) => ["-c", `sandbox_workspace_write.${key}=true`]),
      ...["apps", "plugins", "remote_plugin", "image_generation"].flatMap((feature) => ["--disable", feature]),
      prompt,
    ],
    env: { ...session.env, ...agentShell(work) },
  };
}

/**
 * The files Codex writes a run's events to as it goes, its sessions, in the
 * order it began them: all those in its home, which clear emptied.
 */
export function eventsFile(session) {
  const sessions = path.join(session.env.CODEX_HOME, "sessions");
  let found;
  try {
    found = fs.readdirSync(sessions, { recursive: true });
  } catch {
    return [];
  }
  // A session's name starts with its time.
  return found.filter((each) => /^rollout-.*\.jsonl$/.test(path.basename(each)))
    .sort((a, b) => path.basename(a).localeCompare(path.basename(b)))
    .map((each) => path.join(sessions, each));
}

/** A run's summary, from its events. */
export const read = (text) => summarizeCodex(parseEvents(text));

/** Whether a model that answered is the one asked for. */
export const answersAs = (answered, asked) => answered === asked;

// Codex 0.179's own tools, as the command leaves them: those beside exec,
// those inside it, and the namespaces it defers.
const tools = new Set([
  "exec", "wait", "request_user_input_async", "send_message_to_user_async", "sleep",
  "apply_patch", "exec_command", "write_stdin", "view_image", "clock__curr_time",
  "list_mcp_resources", "list_mcp_resource_templates", "read_mcp_resource",
  "goals", "message_user",
]);

/**
 * What Codex offered a run beyond its own tools, the Pharo servers' and the
 * Pharo skills. Codex changes from version to version, and an account or
 * the user's home may add their own.
 */
export function beyond(trace) {
  const { offered } = trace;
  if (!offered) return [];
  return [
    ...offered.skills.filter((skill) => !/^pharo-[\w-]+$/.test(skill)).map((skill) => `skill ${skill}`),
    ...offered.tools.filter((tool) => !tools.has(tool) && !/^mcp__(?:pharo|plexus)(?:__|$)/.test(tool)).map((tool) => `tool ${tool}`),
  ];
}
