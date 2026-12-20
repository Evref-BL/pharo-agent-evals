// OpenCode: the host of the local models, which Ollama serves, and of the
// models of the providers it signs in to, such as ChatGPT's. Its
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

/**
 * The provider of a model named `provider/model`, such as openai/gpt-6.2-sol.
 * A name without one is Ollama's, and so is one that starts with `ollama/`,
 * for an Ollama model whose own name has a slash.
 */
export const providerOf = (model) => (model.includes("/") && !model.startsWith("ollama/") ? model.slice(0, model.indexOf("/")) : undefined);
const ollamaName = (model) => model.replace(/^ollama\//, "");

// What would let OpenCode pay a provider by the API: a run uses the sign-in.
const providerKey = /^(?:OPENAI|ANTHROPIC|GEMINI|GOOGLE|AZURE|AWS|OPENROUTER|GROQ|MISTRAL|XAI|DEEPSEEK|TOGETHER|FIREWORKS|CEREBRAS)_|_API_KEY$/;

const home = (work) => path.join(work, "opencode");

export function environment(work) {
  const dirs = Object.fromEntries(["config", "data", "state", "cache"].map((each) => [each, path.join(home(work), each)]));
  const environment = runEnvironment({
    XDG_CONFIG_HOME: dirs.config, XDG_DATA_HOME: dirs.data, XDG_STATE_HOME: dirs.state, XDG_CACHE_HOME: dirs.cache,
    OPENCODE_DISABLE_CLAUDE_CODE: "1", OPENCODE_DISABLE_AUTOUPDATE: "1",
  });
  return Object.fromEntries(Object.entries(environment).filter(([key]) => !providerKey.test(key)));
}

/** OpenCode's own sign-in, for the user to go through: they pick the provider, then how. */
export function login(work) {
  // A private server, not OpenCode's shared background one, as for the runs.
  return { command: program, args: ["auth", "login", "--standalone"], env: environment(work) };
}

/**
 * Whether OpenCode keeps an active sign-in to the provider, an account's
 * and not an API key: `auth list` gives display names, its export the
 * provider's own. The export is read here and kept nowhere.
 */
function signedIn(env, provider) {
  const exported = run(program, ["auth", "export", "--standalone"], { env });
  if (exported.status !== 0) return false;
  return JSON.parse(exported.stdout || "[]")
    .some((each) => each.integrationID === provider && each.active !== false && each.value?.type === "oauth");
}

/**
 * Set OpenCode up for a suite's model, and answer what the runs need of
 * it: an Ollama model is served with the context given, a provider's model
 * needs its sign-in.
 */
export async function start({ work, model, context, effort }) {
  const env = environment(work);
  const provider = providerOf(model);
  if (provider && !signedIn(env, provider)) {
    throw new Error(`OpenCode is not signed in to ${provider} in the work directory: \`npm run login -- --host opencode\` signs in. An Ollama model whose name has a slash takes the prefix ollama/`);
  }
  const served = provider ? { served: model.slice(provider.length + 1) } : await serveModel(ollamaName(model), context);
  const configFile = path.join(env.XDG_CONFIG_HOME, "opencode", "opencode.json");
  fs.mkdirSync(path.dirname(configFile), { recursive: true });
  const config = JSON.parse(fs.readFileSync(path.join(repoRoot, "config", "opencode.json"), "utf8"));
  if (!provider) {
    config.providers.ollama.models[served.served] = {
      name: served.served, capabilities: { tools: true, input: ["text"], output: ["text"] }, limit: { context, output: 16384 },
    };
  }
  const named = `${provider ?? "ollama"}/${served.served}`;
  config.model = named;
  fs.writeFileSync(configFile, `${JSON.stringify(config, null, 2)}\n`);
  const details = served.details ?? { model };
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

/**
 * Clear what OpenCode kept of an earlier run, such as its sessions, which
 * is not for this one: all of its data and state but its sign-ins, which a
 * run may have refreshed. They live in its database with the rest, so
 * OpenCode's own export and import carry them over: the harness holds them
 * in memory, and never writes or prints them.
 */
export function clear(env) {
  const exported = fs.existsSync(env.XDG_DATA_HOME) ? run(program, ["auth", "export", "--standalone"], { env }) : undefined;
  if (exported && exported.status !== 0) throw new Error(`OpenCode could not export its sign-ins: ${exported.stderr.slice(0, 500)}`);
  for (const directory of [env.XDG_DATA_HOME, env.XDG_STATE_HOME]) fs.rmSync(directory, { recursive: true, force: true });
  const signIns = exported ? JSON.parse(exported.stdout || "[]") : [];
  if (!signIns.length) return;
  const imported = run(program, ["auth", "import", "--standalone"], { env, input: exported.stdout });
  if (imported.status !== 0) throw new Error(`OpenCode could not import its sign-ins again: ${imported.stderr.slice(0, 500)}; \`npm run login -- --host opencode\` signs in`);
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
