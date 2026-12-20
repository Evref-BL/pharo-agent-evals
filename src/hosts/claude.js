// Claude Code: Anthropic's own app, the one host a Claude subscription may
// run. Its configuration directory is the work directory's, so the user's
// settings, plugins, instructions and memory never reach a run, and the user
// signs in there once (`npm run login -- --host claude`).
//
// It gets what OpenCode's runs get (config/opencode.json): the same
// built-in tools, the same shell denials, and the image's tools as its own,
// with tool search off.
import fs from "node:fs";
import path from "node:path";
import { agentShell, repoRoot, run } from "../exec.js";
import { summarizeClaude } from "../claudeTrace.js";
import { parseEvents } from "../trace.js";

export const id = "claude";
export const name = "Claude Code";
export const installs = "claude";
export const defaultModel = "claude-opus-5-5";
// Claude Code's events carry no time: the harness adds it.
export const stampsEvents = true;

const tools = ["Bash", "Edit", "Glob", "Grep", "Read", "Skill", "Write"];
// The Pharo skills, by the names a project's copy and the plugin give them.
const skills = fs.readdirSync(path.join(repoRoot, "node_modules", "@evref-bl", "pharo-agent", "plugin", "skills"))
  .flatMap((skill) => [`Skill(${skill})`, `Skill(pharo-agent:${skill})`]);
// The file tools in the project only: a rule on Read holds for Glob and
// Grep, one on Edit for Write. The servers are those the variants register,
// the project's and the plugin's.
const allowed = ["Bash", ...skills, "Read(./**)", "Edit(./**)", "mcp__pharo", "mcp__plexus", "mcp__plugin_pharo-agent_pharo"];
const denied = ["Bash(rm:*)", "Bash(sudo:*)", "Bash(git push:*)"];
// The account's skills and plugins, which Claude Code copies from claude.ai,
// and the two skills of its own that CLAUDE_CODE_DISABLE_BUNDLED_SKILLS leaves.
const settings = { syncClaudeAiSkills: false, syncClaudeAiPlugins: false, skillOverrides: { doctor: "off", "plugin-authoring": "off" } };
// The servers the variants register: the project's and the plugin's.
const servers = ["pharo", "plexus", "plugin:pharo-agent:pharo"];

/**
 * What Claude Code offered a run, by its first event, that a run must not
 * have: a skill other than the Pharo ones, a tool other than its own seven
 * and the servers', or another server. Claude Code changes from version to
 * version, and an account may add its own.
 */
export function beyond(trace) {
  const { offered } = trace;
  if (!offered) return [];
  return [
    ...offered.skills.filter((skill) => !/^(?:pharo-agent:)?pharo-[\w-]+$/.test(skill)).map((skill) => `skill ${skill}`),
    ...offered.tools.filter((tool) => !tools.includes(tool) && !/^mcp__(?:pharo|plexus|plugin_pharo-agent_pharo)__/.test(tool)).map((tool) => `tool ${tool}`),
    ...offered.servers.filter((server) => !servers.includes(server)).map((server) => `server ${server}`),
  ];
}

/**
 * The claude command on this machine's PATH, as the file it is now: the
 * command is a link that the user's own Claude Code moves when it updates,
 * and a suite runs one version.
 */
function program() {
  const found = run("/bin/sh", ["-c", "command -v claude"], { env: process.env }).stdout.trim();
  if (!found) throw new Error("Claude Code's claude command is not on the PATH");
  return fs.realpathSync(found);
}

/**
 * A short list, not the environment that started the harness: no API key, so
 * the subscription pays, and no telemetry settings, since an eval's run is
 * not the user's work. PLexus and MCP, which Claude Code starts, keep the
 * homes useWorkDirectory gave them.
 */
export function environment(work) {
  const kept = ["HOME", "USER", "LOGNAME", "TMPDIR", "LANG", "LC_ALL", "SHELL", "PLEXUS_HOME", "XDG_CONFIG_HOME"];
  return {
    ...Object.fromEntries(kept.filter((key) => process.env[key] !== undefined).map((key) => [key, process.env[key]])),
    PATH: process.env.PATH,
    CLAUDE_CONFIG_DIR: path.join(work, "claude"),
    DISABLE_AUTOUPDATER: "1",
    ENABLE_TOOL_SEARCH: "false",
    // Its own skills, where OpenCode's runs get the plugin's alone.
    CLAUDE_CODE_DISABLE_BUNDLED_SKILLS: "1",
    // Every run has the same project path: a memory one wrote, the next would read.
    CLAUDE_CODE_DISABLE_AUTO_MEMORY: "1",
    // The connectors of the account signed in, which Claude Code would add to the plugin's server.
    ENABLE_CLAUDEAI_MCP_SERVERS: "false",
  };
}

/** Claude Code's own sign-in, for the user to go through. */
export function login(work) {
  return { command: program(), args: ["auth", "login"], env: environment(work) };
}

/** What Claude Code says of its sign-in, without who signed in. */
function signIn(env, claude) {
  const answer = JSON.parse(run(claude, ["auth", "status"], { env }).stdout || "{}");
  return { loggedIn: answer.loggedIn === true, method: answer.authMethod, subscription: answer.subscriptionType };
}

export async function start({ work, model, effort }) {
  if (!/^claude-[\w.-]+$/.test(model)) throw new Error(`name the model in full, as the API does, such as ${defaultModel}: Claude Code says which model answered by that name`);
  const env = environment(work);
  fs.mkdirSync(env.CLAUDE_CONFIG_DIR, { recursive: true });
  const claude = program();
  const status = signIn(env, claude);
  if (!status.loggedIn) throw new Error("Claude Code is not signed in in the work directory: `npm run login -- --host claude` signs in");
  return {
    env,
    program: claude,
    model,
    effort,
    versions: {
      claudeCode: run(claude, ["--version"], { env }).stdout.trim().split(" ")[0],
      claudeSignIn: status.method,
      ...(status.subscription && { claudeSubscription: status.subscription }),
      model,
      modelEffort: effort ?? "default",
    },
  };
}

/**
 * Runs are not saved as sessions, and keep no memory. What Claude Code may
 * still keep of a project goes too; the sign-in is not there.
 */
export function clear(env) {
  fs.rmSync(path.join(env.CLAUDE_CONFIG_DIR, "projects"), { recursive: true, force: true });
}

/** The command that runs a task's prompt in the agent's project, and its environment. */
export function command({ session, project, prompt, work }) {
  // The plugin's server comes with the plugin; any other is the project's.
  const reach = project.pluginDir
    ? ["--plugin-dir", project.pluginDir]
    : ["--mcp-config", path.join(project.agentDir, ".mcp.json"), "--strict-mcp-config"];
  return {
    program: session.program,
    args: [
      "-p", prompt, "--model", session.model, ...(session.effort ? ["--effort", session.effort] : []),
      "--output-format", "stream-json", "--verbose", "--no-session-persistence",
      "--permission-mode", "dontAsk", "--tools", tools.join(","),
      "--allowedTools", allowed.join(","), "--disallowedTools", denied.join(","),
      "--settings", JSON.stringify(settings),
      ...reach,
    ],
    env: { ...session.env, ...agentShell(work) },
  };
}

/** A run's summary, from its events. */
export const read = (text) => summarizeClaude(parseEvents(text));

/** Whether a model that answered is the one asked for, which the API may name with its date. */
export const answersAs = (answered, asked) => answered === asked
  || (answered.startsWith(`${asked}-`) && /^\d{8}$/.test(answered.slice(asked.length + 1)));
