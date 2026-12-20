import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { summarizeClaude } from "../src/claudeTrace.js";
import { watchForDisruption } from "../src/disruption.js";
import { repoRoot } from "../src/exec.js";
import * as claude from "../src/hosts/claude.js";
import * as opencode from "../src/hosts/opencode.js";
import { notMeasured } from "../src/record.js";
import { classifyCall } from "../src/trace.js";
import { runsIn, variants } from "../src/variants.js";

const temporary = () => fs.mkdtempSync(path.join(os.tmpdir(), "pharo-evals-hosts-"));

test("Claude Code's names of the image's tools are the image's, whichever server carries them", () => {
  assert.deepEqual(classifyCall("mcp__pharo__evaluate", {}), { surface: "mcp", name: "evaluate" });
  assert.deepEqual(classifyCall("mcp__plexus__image_list", {}), { surface: "mcp", name: "image_list" });
  assert.deepEqual(classifyCall("mcp__plugin_pharo-agent_pharo__class_get", {}), { surface: "mcp", name: "class_get" });
  assert.deepEqual(classifyCall("Bash", { command: "plexus image start eval" }), { surface: "cli", name: "image_start" });
  assert.deepEqual(classifyCall("Bash", { command: "ls" }), { surface: "host", name: "shell" });
  assert.deepEqual(classifyCall("Read", { file_path: "a" }), { surface: "host", name: "Read" });
});

// A message's parts come one event each, every one with the message's usage so far.
const assistant = (id, part, received, { model = "claude-opus-5-5", output = 5 } = {}) => ({
  type: "assistant", received, parent_tool_use_id: null,
  message: { id, model, content: [part], usage: { input_tokens: 10, cache_read_input_tokens: 100, cache_creation_input_tokens: 20, output_tokens: output } },
});
const answer = (id, content, received, isError = false) => ({
  type: "user", received, parent_tool_use_id: null, message: { content: [{ type: "tool_result", tool_use_id: id, content, is_error: isError }] },
});
// The run's whole usage: Claude's output counts its thinking.
const result = (text = "Fixed.", more = {}) => ({
  type: "result", subtype: "success", is_error: false, terminal_reason: "completed", result: text, received: 9000,
  usage: { output_tokens: 300, output_tokens_details: { thinking_tokens: 100 } }, ...more,
});
const run = [
  { type: "system", subtype: "init", model: "claude-opus-5-5", received: 1000 },
  assistant("m1", { type: "text", text: "I will look." }, 1100, { output: 2 }),
  assistant("m1", { type: "tool_use", id: "t1", name: "mcp__pharo__evaluate", input: { code: "3 + 4" } }, 1200),
  answer("t1", [{ type: "text", text: "7" }], 1500),
  assistant("m2", { type: "tool_use", id: "t2", name: "Skill", input: { skill: "pharo-coding" } }, 2000),
  answer("t2", "loaded", 2100),
  assistant("m3", { type: "tool_use", id: "t3", name: "mcp__pharo__test_run", input: { package: "X" } }, 3000),
  answer("t3", "no such package", 3400, true),
  assistant("m4", { type: "text", text: "Fixed." }, 4000),
  result(),
];

test("a Claude Code run reads as an OpenCode run does", () => {
  const summary = summarizeClaude(run);
  assert.equal(summary.steps, 4);
  assert.equal(summary.finishReason, "stop");
  assert.deepEqual(summary.calls.map(({ surface, name, ok, ms }) => ({ surface, name, ok, ms })), [
    { surface: "mcp", name: "evaluate", ok: true, ms: 300 },
    { surface: "host", name: "Skill", ok: true, ms: 100 },
    { surface: "mcp", name: "test_run", ok: false, ms: 400 },
  ]);
  assert.deepEqual(summary.calls[0].args, { code: "3 + 4" });
  assert.equal(summary.calls[0].output, "7");
  assert.deepEqual(summary.skillsRead, ["pharo-coding"]);
  assert.equal(summary.agentRanTests, false);
  // The input of message m1 counts once; the output is the result's, without the thinking.
  assert.deepEqual(summary.tokens, { newInput: 40, processedInput: 520, peakContext: 130, output: 200, reasoning: 100 });
  // Without a result, the output is what the events showed of it.
  const cut = summarizeClaude(run.slice(0, -1));
  assert.equal(cut.tokens.output, 20);
  assert.ok(cut.outputPartial);
  assert.deepEqual(summary.models, ["claude-opus-5-5"]);
  assert.equal(summary.wallMs, 8000);
  assert.equal(summary.finalText, "Fixed.");
  assert.equal(notMeasured({ exitCode: 0, timedOut: false }, summary, { host: claude.name, asked: "claude-opus-5-5", answersAs: claude.answersAs }), undefined);
});

test("a Claude Code run stopped by a limit, answered by another model or left without a result says nothing of the agent", () => {
  const why = (events, agent = {}) => notMeasured({ exitCode: 0, timedOut: false, ...agent }, summarizeClaude(events),
    { host: claude.name, asked: "claude-opus-5-5", answersAs: claude.answersAs, beyond: claude.beyond });
  assert.match(why([...run.slice(0, 4), { type: "rate_limit_event", rate_limit_info: { status: "rejected", rateLimitType: "five_hour" } }, result()]), /usage limit.*five_hour/);
  assert.match(why([...run.slice(0, 2), assistant("m9", { type: "text", text: "Usage limit reached · resets 6pm" }, 1300, { model: "<synthetic>" }), result()]), /usage limit.*reached/);
  assert.match(why([...run.slice(0, 2), assistant("m9", { type: "text", text: "You've hit your monthly spend limit" }, 1300, { model: "<synthetic>" }), result()]), /usage limit is reached: You've hit/);
  assert.match(why([...run.slice(0, 4), { type: "rate_limit_event", rate_limit_info: { status: "allowed", isUsingOverage: true } }, result()]), /usage limit.*isUsingOverage/);
  // A run at the time limit is the agent's, whatever error its stop caused.
  assert.equal(why([...run.slice(0, 4), result("API Error: Request was aborted.", { is_error: true, subtype: "error_during_execution" })], { exitCode: 143, timedOut: true }), undefined);
  // A model's end that is not its own turn's is not "stop".
  assert.equal(summarizeClaude([...run.slice(0, -1), result("Fixed.", { stop_reason: "max_tokens" })]).finishReason, "completed");
  // Claude Code offered what a run must not have.
  const init = (skills) => ({ type: "system", subtype: "init", received: 1000, tools: ["Bash", "Read", "mcp__pharo__evaluate"], mcp_servers: [{ name: "pharo" }], skills });
  assert.equal(why([init(["pharo-coding", "pharo-agent:pharo-ci-repro"]), ...run.slice(1)]), undefined);
  assert.match(why([init(["pharo-coding", "anthropic-skills:docs"]), ...run.slice(1)]), /Claude Code offered skill anthropic-skills:docs, which a run must not have/);
  // A full context is the agent's end; a server's error is not.
  const full = assistant("m9", { type: "text", text: "The model has reached its context window limit." }, 1300, { model: "<synthetic>" });
  assert.equal(why([...run.slice(0, 2), full, result("Prompt is too long", { is_error: true })]), undefined);
  const throttled = assistant("m9", { type: "text", text: "Server is temporarily limiting requests (not your usage limit)" }, 1300, { model: "<synthetic>" });
  assert.match(why([...run.slice(0, 2), throttled, result("x", { is_error: true })]), /Claude Code ended with an error: x/);
  assert.match(why([...run.slice(0, 2), throttled]), /ended with an error: Server is temporarily/);
  assert.match(why([...run.slice(0, 4), result("API Error: 500", { is_error: true, api_error_status: 500 })]), /ended with an error: API Error: 500/);
  // A message Claude Code gave in place of the model, then the model again, ended nothing.
  assert.equal(why([...run.slice(0, 2), throttled, ...run.slice(2)]), undefined);
  // A context it compacted is not the end: a host's failure after it is the host's.
  assert.match(why([...run.slice(0, 2), full, ...run.slice(2, -1)], { exitCode: 1 }), /Claude Code exited 1/);
  assert.match(why([...run.slice(0, 2), assistant("m9", { type: "text", text: "Done." }, 1300, { model: "claude-sonnet-5-5" }), result()]), /claude-sonnet-5-5 answered, not claude-opus-5-5/);
  assert.equal(why([...run.slice(0, 2), assistant("m9", { type: "text", text: "Done." }, 1300, { model: "claude-opus-5-5-20261105" }), result()]), undefined);
  assert.equal(claude.answersAs("claude-opus-5-5", "claude-opus-5"), false);
  assert.equal(claude.answersAs("claude-opus-5-5-20261105-x", "claude-opus-5-5"), false);
  // The name asked for is text, not a pattern.
  assert.equal(claude.answersAs("claude-opus-5x5-20261105", "claude-opus-5.5"), false);
  assert.match(why(run.slice(0, 4)), /Claude Code exited 0 after 1 steps/);
  assert.match(why([...run.slice(0, 2), { type: "system", subtype: "api_retry", received: 1300 }], { exitCode: 143, timedOut: true }), /stopped answering/);
  // A run that takes the whole time limit is the agent's failure; its unanswered call failed.
  const cut = summarizeClaude(run.slice(0, 3));
  assert.equal(notMeasured({ exitCode: null, timedOut: true }, cut), undefined);
  assert.deepEqual(cut.calls.map(({ name, ok }) => ({ name, ok })), [{ name: "evaluate", ok: false }]);
});

test("Claude Code runs with the tools OpenCode's runs get, its own configuration, and no key or telemetry of the user's", () => {
  const work = temporary();
  const before = { ...process.env };
  try {
    Object.assign(process.env, { ANTHROPIC_API_KEY: "x", OTEL_EXPORTER_OTLP_ENDPOINT: "x", CLAUDE_CODE_ENABLE_TELEMETRY: "1", PLEXUS_HOME: "/p" });
    const session = { program: "claude", model: "claude-opus-5-5", effort: "high", env: claude.environment(work) };
    const { args, env } = claude.command({ session, project: { agentDir: "/a" }, prompt: "Fix it.", work });
    const after = (flag) => args[args.indexOf(flag) + 1];
    assert.equal(after("-p"), "Fix it.");
    assert.equal(after("--model"), "claude-opus-5-5");
    assert.equal(after("--effort"), "high");
    assert.equal(after("--permission-mode"), "dontAsk");
    assert.equal(after("--tools"), "Bash,Edit,Glob,Grep,Read,Skill,Write");
    const allowed = after("--allowedTools").split(",");
    assert.deepEqual(allowed.filter((rule) => !rule.startsWith("Skill(")), ["Bash", "Read(./**)", "Edit(./**)", "mcp__pharo", "mcp__plexus", "mcp__plugin_pharo-agent_pharo"]);
    assert.ok(allowed.includes("Skill(pharo-coding)") && allowed.includes("Skill(pharo-agent:pharo-coding)"));
    assert.ok(!allowed.includes("Skill") && allowed.every((rule) => !rule.startsWith("Skill(") || /^Skill\((pharo-agent:)?pharo-[\w-]+\)$/.test(rule)));
    assert.equal(after("--disallowedTools"), "Bash(rm:*),Bash(sudo:*),Bash(git push:*)");
    assert.equal(after("--mcp-config"), "/a/.mcp.json");
    assert.ok(args.includes("--strict-mcp-config") && args.includes("--no-session-persistence"));
    const plugin = claude.command({ session: { ...session, effort: undefined }, project: { agentDir: "/a", pluginDir: "/p" }, prompt: "x", work }).args;
    assert.equal(plugin[plugin.indexOf("--plugin-dir") + 1], "/p");
    assert.ok(!plugin.includes("--strict-mcp-config") && !plugin.includes("--effort"));
    assert.equal(env.CLAUDE_CONFIG_DIR, path.join(work, "claude"));
    assert.equal(env.ENABLE_TOOL_SEARCH, "false");
    assert.equal(env.CLAUDE_CODE_DISABLE_BUNDLED_SKILLS, "1");
    assert.equal(env.CLAUDE_CODE_DISABLE_AUTO_MEMORY, "1");
    assert.equal(env.ENABLE_CLAUDEAI_MCP_SERVERS, "false");
    // The agent's shell reads none of the user's files, and its own put the stubs first.
    assert.equal(env.ZDOTDIR, path.join(work, "shell"));
    assert.equal(fs.readFileSync(path.join(env.ZDOTDIR, ".zprofile"), "utf8"), `export PATH='${path.join(work, "stubs")}':"$PATH"\n`);
    if (fs.existsSync("/bin/zsh")) assert.equal(env.SHELL, "/bin/zsh");
    // The account's skills and plugins, and Claude Code's two skills left.
    assert.deepEqual(JSON.parse(after("--settings")), { syncClaudeAiSkills: false, syncClaudeAiPlugins: false, skillOverrides: { doctor: "off", "plugin-authoring": "off" } });
    assert.equal(fs.readFileSync(env.BASH_ENV, "utf8"), fs.readFileSync(path.join(env.ZDOTDIR, ".zshrc"), "utf8"));
    assert.equal(env.PLEXUS_HOME, "/p");
    assert.match(env.PATH, new RegExp(`^${path.join(work, "stubs")}:`));
    for (const name of ["ANTHROPIC_API_KEY", "OTEL_EXPORTER_OTLP_ENDPOINT", "CLAUDE_CODE_ENABLE_TELEMETRY"]) assert.equal(env[name], undefined, name);
  } finally {
    for (const name of Object.keys(process.env)) delete process.env[name];
    Object.assign(process.env, before);
    fs.rmSync(work, { recursive: true, force: true });
  }
});

test("OpenCode tells a provider's model from Ollama's", () => {
  assert.equal(opencode.providerOf("openai/gpt-6.2-sol"), "openai");
  assert.equal(opencode.providerOf("inkling-2-mini:26b-a5b-nvfp4"), undefined);
  assert.equal(opencode.providerOf("ollama/hf.co/someone/model:q4"), undefined);
  const work = temporary();
  try {
    const env = opencode.environment(work);
    const session = { env, model: "openai/gpt-6.2-sol#high" };
    const plain = opencode.command({ session, variant: variants.mcp, prompt: "Fix it.", work });
    assert.deepEqual(plain.args.slice(-3), ["-m", "openai/gpt-6.2-sol#high", "Fix it."]);
    assert.equal(plain.env.OPENCODE_CONFIG_CONTENT, undefined);
    assert.match(plain.env.PATH, new RegExp(`^${path.join(work, "stubs")}:`));
    assert.ok(opencode.command({ session, variant: variants["mcp-codemode"], prompt: "x", work }).env.OPENCODE_CONFIG_CONTENT);
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
});

// OpenCode itself: its database holds the sign-ins with the sessions.
test("OpenCode keeps its sign-ins, and nothing else, between runs, and counts no API key as one", async () => {
  const work = temporary();
  const before = { ...process.env };
  try {
    const env = opencode.environment(work);
    // The shape of a ChatGPT sign-in, with no real token.
    const credential = JSON.stringify([{
      id: "a1", integrationID: "openai", label: "Example", active: true,
      value: { type: "oauth", methodID: "chatgpt-browser", refresh: "not-a-token", access: "not-a-token", expires: Date.now() + 3600000, metadata: {} },
    }]);
    const imported = spawnSync(path.join(repoRoot, "node_modules", ".bin", "opencode"), ["auth", "import", "--standalone"], { env, input: credential, encoding: "utf8" });
    assert.equal(imported.status, 0, imported.stderr);
    const left = path.join(env.XDG_DATA_HOME, "opencode", "storage", "session.json");
    fs.mkdirSync(path.dirname(left), { recursive: true });
    fs.writeFileSync(left, "{}");
    const state = path.join(env.XDG_STATE_HOME, "earlier");
    fs.mkdirSync(env.XDG_STATE_HOME, { recursive: true });
    fs.writeFileSync(state, "");
    opencode.clear(env);
    assert.ok(!fs.existsSync(left) && !fs.existsSync(state));
    // start checks the sign-in, and makes no model call.
    assert.equal((await opencode.start({ work, model: "openai/gpt-6.2-sol" })).model, "openai/gpt-6.2-sol");
    // Without a sign-in, there is nothing to carry over, and a key in the environment is none.
    fs.rmSync(env.XDG_DATA_HOME, { recursive: true, force: true });
    opencode.clear(env);
    assert.ok(!fs.existsSync(env.XDG_DATA_HOME));
    // An API key stored for the provider is not an account's sign-in.
    const key = JSON.stringify([{ ...JSON.parse(credential)[0], value: { type: "key", key: "not-a-key" } }]);
    const stored = spawnSync(path.join(repoRoot, "node_modules", ".bin", "opencode"), ["auth", "import", "--standalone"], { env, input: key, encoding: "utf8" });
    assert.equal(stored.status, 0, stored.stderr);
    await assert.rejects(opencode.start({ work, model: "openai/gpt-6.2-sol" }), /not signed in to openai/);
    fs.rmSync(env.XDG_DATA_HOME, { recursive: true, force: true });
    process.env.OPENAI_API_KEY = "not-a-key";
    assert.equal(opencode.environment(work).OPENAI_API_KEY, undefined);
    await assert.rejects(opencode.start({ work, model: "openai/gpt-6.2-sol" }), /not signed in to openai/);
  } finally {
    for (const name of Object.keys(process.env)) delete process.env[name];
    Object.assign(process.env, before);
    fs.rmSync(work, { recursive: true, force: true });
  }
});

test("a disruption waits for the call to be answered, however far apart the host writes the two", async () => {
  const work = temporary();
  try {
    const eventsFile = path.join(work, "events.jsonl");
    const line = (event) => `${JSON.stringify(event)}\n`;
    fs.writeFileSync(eventsFile, line(run[0]) + line(run[2]));
    let acted = 0;
    const disruption = { when: (call) => call.name === "evaluate", act: async () => { acted += 1; return "closed"; } };
    const watcher = watchForDisruption({ eventsFile, disruption, context: {}, started: Date.now(), read: claude.read, interval: 10 });
    const pause = () => new Promise((resolve) => { setTimeout(resolve, 60); });
    await pause();
    assert.equal(acted, 0);
    fs.appendFileSync(eventsFile, line(run[3]));
    await pause();
    fs.appendFileSync(eventsFile, line(run[4]) + line(run[5]));
    await pause();
    const record = await watcher.stop();
    assert.equal(acted, 1);
    assert.equal(record.after, "evaluate");
    assert.equal(record.detail, "closed");
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
});

test("code mode is OpenCode's, and every other variant runs in both hosts", () => {
  for (const variant of Object.values(variants)) {
    assert.equal(runsIn(variant, "opencode"), true, variant.id);
    assert.equal(runsIn(variant, "claude"), variant.id !== "mcp-codemode", variant.id);
  }
});
