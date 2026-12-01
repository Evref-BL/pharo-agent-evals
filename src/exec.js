import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// The plugin this repository pins, ahead of anything installed globally, so a
// run measures the version package.json names and nothing else.
export const binDirectory = path.join(repoRoot, "node_modules", ".bin");

// Components built from a commit no release has yet (src/unreleased.js):
// for each, the commit, and the tarball installed or MCP's load script.
export const unreleasedDirectory = path.join(repoRoot, "unreleased");
export const unreleasedRecord = path.join(unreleasedDirectory, "components.json");
export const unreleased = fs.existsSync(unreleasedRecord) ? JSON.parse(fs.readFileSync(unreleasedRecord, "utf8")) : {};

// Where the scripts work unless --work names another directory.
export const defaultWork = process.env.PHARO_EVALS_WORK ?? path.join(os.tmpdir(), "pharo-agent-evals");

/**
 * Gives PLexus a home in the work directory, apart from the user's
 * ~/.plexus, for every PLexus the harness or an agent starts. Its images,
 * VMs, templates and bases are then the evals' own: building a base for one
 * MCP pin deletes the bases of every other pin in its home, so an unreleased
 * pin would delete the user's, and the user's next image the evals'.
 *
 * Their configuration too: a machine that joined a telemetry study holds its
 * settings in ~/.config/plexus and ~/.config/pharo-mcp, which no OTEL_
 * variable overrides, and an eval's calls are not an agent's work. OpenCode's
 * runs get a configuration directory of their own as well (suite.js).
 */
export function usePlexusHome(work) {
  process.env.PLEXUS_HOME = path.join(work, "plexus");
  process.env.XDG_CONFIG_HOME = path.join(work, "config");
}

/** The version of a package installed here. */
export function installedVersion(name) {
  return JSON.parse(fs.readFileSync(path.join(repoRoot, "node_modules", ...name.split("/"), "package.json"), "utf8")).version;
}

// No pharo-agent the harness starts, or an agent starts in a run, mounts a
// source projection: the plugin mounts one wherever PIFS has a daemon, macOS
// included, unless PHARO_AGENT_PROJECTION=off. The PIFS set mounts its own,
// and only when asked for with PHARO_EVALS_PROJECTION=1.
export const mountsProjections = process.env.PHARO_EVALS_PROJECTION === "1";

export function runEnvironment(extra = {}) {
  return {
    ...process.env,
    PATH: `${binDirectory}:${process.env.PATH}`,
    PHARO_AGENT_PROJECTION: "off",
    ...extra,
  };
}

export function run(command, args, { cwd, env, input, timeout } = {}) {
  const result = spawnSync(command, args, {
    cwd, env: env ?? runEnvironment(), input, timeout, encoding: "utf8", maxBuffer: 64 * 1024 * 1024,
  });
  if (result.error) throw result.error;
  return { status: result.status, stdout: result.stdout ?? "", stderr: result.stderr ?? "" };
}

export function must(command, args, options) {
  const result = run(command, args, options);
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(" ")} exited ${result.status}\n${result.stderr || result.stdout}`);
  }
  return result.stdout;
}

/**
 * A tool's JSON arguments as the plugin's CLI takes them: a flag per
 * argument, repeated for each item of a list, an object as JSON text.
 */
export function cliFlags(args) {
  const word = (value) => (typeof value === "object" ? JSON.stringify(value) : String(value));
  return Object.entries(args).flatMap(([name, value]) => (Array.isArray(value)
    ? value.flatMap((item) => [`--${name}`, word(item)])
    : [`--${name}`, word(value)]));
}

const evaluationTools = new Map();

/**
 * The tool an image runs Smalltalk with: evaluate, or image_evaluate in an
 * image whose MCP predates the rename, such as one an agent made from
 * PLexus's pin. Asked once per image.
 */
export function evaluationTool(projectDir, image) {
  const key = `${projectDir}\0${image ?? ""}`;
  if (!evaluationTools.has(key)) {
    const listed = run("pharo-agent", ["tool_get", "--name", "evaluate", "--json", ...(image ? ["--image", image] : [])], { cwd: projectDir });
    let found = listed.status === 0;
    try { found &&= JSON.parse(listed.stdout).isError !== true; } catch { found = false; }
    evaluationTools.set(key, found ? "evaluate" : "image_evaluate");
  }
  return evaluationTools.get(key);
}

const repositoryArguments = new Map();

/**
 * The argument a repository tool names its repository with: repository, or
 * name in an image whose MCP predates the rename. Asked once per image.
 */
export function repositoryArgument(projectDir, image) {
  const key = `${projectDir}\0${image ?? ""}`;
  if (!repositoryArguments.has(key)) {
    const listed = run("pharo-agent", ["tool_get", "--name", "repository_attach", "--json", ...(image ? ["--image", image] : [])], { cwd: projectDir });
    let renamed = false;
    try { renamed = /^\s+repository:\s*$/m.test(toolText(listed.stdout)); } catch { renamed = false; }
    repositoryArguments.set(key, renamed ? "repository" : "name");
  }
  return repositoryArguments.get(key);
}

// Tasks name a repository tool's repository `repository`; an image that
// predates the rename takes it as `name`.
function withRepositoryArgument(projectDir, tool, args, image) {
  const target = tool === "tool_call" ? args.name : tool;
  const toolArgs = tool === "tool_call" ? args.arguments : args;
  if (!/^repository_/.test(target ?? "") || !toolArgs || !Object.hasOwn(toolArgs, "repository")) return args;
  if (repositoryArgument(projectDir, image) === "repository") return args;
  const { repository, ...rest } = toolArgs;
  const renamed = { name: repository, ...rest };
  return tool === "tool_call" ? { ...args, arguments: renamed } : renamed;
}

/**
 * Call one image tool through the plugin's CLI and answer its text, failing
 * on a tool error. evaluate reaches the image's evaluation tool, whatever it
 * is called there, and a repository tool takes its repository by the name the
 * image's MCP gives that argument.
 */
export function pharo(projectDir, tool, args = {}, { image } = {}) {
  if (tool === "evaluate") tool = evaluationTool(projectDir, image);
  args = withRepositoryArgument(projectDir, tool, args, image);
  // A plugin before evaluate reads only snake_case words as tools on its
  // command line; tool_call reaches any tool through any of them.
  const call = tool.includes("_") ? [tool, ...cliFlags(args)] : ["tool_call", ...cliFlags({ name: tool, arguments: args })];
  const result = run("pharo-agent", [...call, "--json", ...(image ? ["--image", image] : [])], { cwd: projectDir });
  const text = toolText(result.stdout);
  let isError = result.status !== 0;
  try { isError ||= JSON.parse(result.stdout).isError === true; } catch { /* not JSON: the CLI's own error */ }
  if (isError) throw new Error(`${tool} failed: ${text || result.stderr}`);
  return text;
}

export function toolText(stdout) {
  try {
    return (JSON.parse(stdout).content ?? []).map((part) => part.text ?? "").join("\n");
  } catch {
    return stdout;
  }
}

/** A Smalltalk string literal. */
export function st(value) {
  return `'${String(value).replaceAll("'", "''")}'`;
}
