import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// The plugin this repository pins, ahead of anything installed globally, so a
// run measures the version package.json names and nothing else.
export const binDirectory = path.join(repoRoot, "node_modules", ".bin");

// Unless asked for, no pharo-agent the harness starts, or an agent starts in
// a run, mounts a source projection: see without-fuse-t.cjs.
export const mountsProjections = process.env.PHARO_EVALS_PROJECTION === "1";
const withoutFuseT = path.join(repoRoot, "src", "without-fuse-t.cjs");

// The pinned plugin, 0.16.0, mounts only where it finds fuse-t, which the
// preload hides; later ones mount wherever PIFS has a daemon unless told off.
export function runEnvironment(extra = {}) {
  const nodeOptions = [process.env.NODE_OPTIONS, !mountsProjections && `--require=${withoutFuseT}`].filter(Boolean).join(" ");
  return {
    ...process.env,
    PATH: `${binDirectory}:${process.env.PATH}`,
    ...(nodeOptions && { NODE_OPTIONS: nodeOptions }),
    ...(!mountsProjections && { PHARO_AGENT_PROJECTION: "off" }),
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

/** Call one image tool through the plugin's CLI and answer its text, failing on a tool error. */
export function pharo(projectDir, tool, args = {}, { image } = {}) {
  const result = run("pharo-agent", ["pharo", tool, JSON.stringify(args), ...(image ? ["--image", image] : [])], { cwd: projectDir });
  const text = toolText(result.stdout);
  if (result.status !== 0) throw new Error(`${tool} failed: ${text || result.stderr}`);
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
