// OpenCode: the host of the local models, which Ollama serves. Its
// configuration, data and state live in the work directory, not among the
// user's.
import fs from "node:fs";
import path from "node:path";
import { agentShell, binDirectory, repoRoot, run, runEnvironment } from "../exec.js";
import { serveModel } from "../model.js";
import { parseEvents, summarize } from "../trace.js";
import { hostConfig } from "../variants.js";

export const id = "opencode";
export const name = "OpenCode";
// What pharo-mcp install and pharo-agent install call it.
export const installs = "opencode";
export const defaultModel = "inkling-2-mini:26b-a5b-nvfp4";
const program = path.join(binDirectory, "opencode");

const home = (work) => path.join(work, "opencode");

export function environment(work) {
  const dirs = Object.fromEntries(["config", "data", "state", "cache"].map((each) => [each, path.join(home(work), each)]));
  return runEnvironment({
    XDG_CONFIG_HOME: dirs.config, XDG_DATA_HOME: dirs.data, XDG_STATE_HOME: dirs.state, XDG_CACHE_HOME: dirs.cache,
    OPENCODE_DISABLE_CLAUDE_CODE: "1", OPENCODE_DISABLE_AUTOUPDATE: "1",
  });
}

/**
 * Set OpenCode up for a suite's model, which Ollama serves with the context
 * given, and answer what the runs need of it.
 */
export async function start({ work, model, context, effort }) {
  const env = environment(work);
  const served = await serveModel(model, context);
  const configFile = path.join(env.XDG_CONFIG_HOME, "opencode", "opencode.json");
  fs.mkdirSync(path.dirname(configFile), { recursive: true });
  const config = JSON.parse(fs.readFileSync(path.join(repoRoot, "config", "opencode.json"), "utf8"));
  config.providers.ollama.models[served.served] = {
    name: served.served, capabilities: { tools: true, input: ["text"], output: ["text"] }, limit: { context, output: 16384 },
  };
  const named = `ollama/${served.served}`;
  config.model = named;
  fs.writeFileSync(configFile, `${JSON.stringify(config, null, 2)}\n`);
  const { details } = served;
  return {
    env,
    model: effort ? `${named}#${effort}` : named,
    versions: {
      opencode: run(program, ["--version"], { env }).stdout.trim().split("\n")[0],
      ollama: details.ollama,
      model: details.model,
      modelDigest: details.digest,
      modelContext: details.context,
      modelDetails: details.details,
      modelParameters: details.parameters,
      modelEffort: effort ?? "default",
    },
  };
}

/** Clear what OpenCode kept of an earlier run, such as its sessions: all of its data and state. */
export function clear(env) {
  for (const directory of [env.XDG_DATA_HOME, env.XDG_STATE_HOME]) fs.rmSync(directory, { recursive: true, force: true });
}

/** The command that runs a task's prompt in the agent's project, and its environment. */
export function command({ session, variant, prompt, work }) {
  const config = hostConfig(variant);
  return {
    program,
    args: ["run", "--standalone", "--auto", "--archived", "--format", "json", "-m", session.model, prompt],
    // The variant's own config, which OpenCode merges over the global and the project's.
    env: {
      ...session.env, ...agentShell(work),
      ...(Object.keys(config).length && { OPENCODE_CONFIG_CONTENT: JSON.stringify(config) }),
    },
  };
}

/** A run's summary, from its events. */
export const read = (text) => summarize(parseEvents(text));
