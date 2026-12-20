import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// The components this repository pins, ahead of anything installed globally,
// so a run measures the versions package.json names and nothing else.
export const binDirectory = path.join(repoRoot, "node_modules", ".bin");

// Components built from a commit no release has yet (src/unreleased.js):
// for each, the commit, and the tarball installed or MCP's load script.
export const unreleasedDirectory = path.join(repoRoot, "unreleased");
export const unreleasedRecord = path.join(unreleasedDirectory, "components.json");

/**
 * The builds of a record that package.json still installs. A pin written
 * since, by a pull request or by hand, wins over the build it replaced: its
 * record is left behind in the ignored unreleased/, and would otherwise load
 * that build's MCP into every image, and put its old pins back on --released.
 */
export function installedBuilds(record, manifest) {
  const installed = new Set(Object.values(manifest.dependencies ?? {}));
  return Object.fromEntries(Object.entries(record).filter(([, entry]) => installed.has(`file:${entry.tarball}`)));
}

export const unreleased = fs.existsSync(unreleasedRecord)
  ? installedBuilds(
    JSON.parse(fs.readFileSync(unreleasedRecord, "utf8")),
    JSON.parse(fs.readFileSync(path.join(repoRoot, "package.json"), "utf8")),
  )
  : {};

// Where the scripts work unless --work names another directory.
export const defaultWork = process.env.PHARO_EVALS_WORK ?? path.join(os.tmpdir(), "pharo-agent-evals");

/**
 * Gives PLexus a home in the work directory, apart from the user's
 * ~/.plexus, for every PLexus the harness or an agent starts: its images,
 * VMs, templates and bases are then the evals' own.
 *
 * Their configuration too: a machine that joined a telemetry study holds its
 * settings in ~/.config/plexus and ~/.config/pharo-mcp, and an eval's calls
 * are not an agent's work. Neither are they the work of the user's own
 * telemetry, which the environment may ask for. OpenCode's runs get a
 * configuration directory of their own as well (suite.js).
 *
 * Answers the work directory's absolute path: PLexus and MCP ignore a
 * relative XDG_CONFIG_HOME, and would read the user's.
 */
export function useWorkDirectory(named) {
  const work = path.resolve(named);
  process.env.PLEXUS_HOME = path.join(work, "plexus");
  process.env.XDG_CONFIG_HOME = path.join(work, "config");
  for (const name of Object.keys(process.env)) {
    if (/^(OTEL|OPENCODE)_/.test(name) || ["PLEXUS_TELEMETRY", "PLEXUS_SCOPE", "PLEXUS_DISPLAY"].includes(name)) delete process.env[name];
  }
  return work;
}

/** The manifest of a package installed here. */
export function installedManifest(name) {
  return JSON.parse(fs.readFileSync(path.join(repoRoot, "node_modules", ...name.split("/"), "package.json"), "utf8"));
}

/**
 * The agent's PATH. This machine may have the components' commands on its
 * own, from a global install: stubs that refuse come first, since no variant
 * gives an agent the commands.
 */
export function agentPath(work) {
  const stubs = path.join(work, "stubs");
  fs.mkdirSync(stubs, { recursive: true });
  for (const command of ["pharo-agent", "plexus", "pharo-mcp"]) {
    fs.writeFileSync(path.join(stubs, command), `#!/bin/sh\necho "${command}: command not found" >&2\nexit 127\n`, { mode: 0o755 });
  }
  return `${stubs}:${process.env.PATH}`;
}

/**
 * The agent's shell: the stubs first on its PATH, and none of the user's
 * shell files. Both hosts run commands in $SHELL, and Claude Code takes its
 * PATH from a login shell, which the user's files would change. It is zsh
 * where the machine has it, which reads them from ZDOTDIR; bash reads
 * BASH_ENV when not interactive, but a login bash reads the user's.
 */
export function agentShell(work) {
  const PATH = agentPath(work);
  const files = path.join(work, "shell");
  fs.mkdirSync(files, { recursive: true });
  const first = `export PATH='${path.join(work, "stubs").replaceAll("'", "'\\''")}':"$PATH"\n`;
  for (const file of [".zshenv", ".zprofile", ".zshrc", "bash_env"]) fs.writeFileSync(path.join(files, file), first);
  const zsh = ["/bin/zsh", "/usr/bin/zsh"].find((each) => fs.existsSync(each));
  return { PATH, ZDOTDIR: files, BASH_ENV: path.join(files, "bash_env"), ...(zsh && { SHELL: zsh }) };
}

export function runEnvironment(extra = {}) {
  return { ...process.env, PATH: `${binDirectory}:${process.env.PATH}`, ...extra };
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

/** A Smalltalk string literal. */
export function st(value) {
  return `'${String(value).replaceAll("'", "''")}'`;
}
