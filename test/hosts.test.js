import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { summarizeClaude } from "../src/claudeTrace.js";
import { watchForDisruption } from "../src/disruption.js";
import { repoRoot } from "../src/exec.js";
import { hostFor } from "../src/hosts.js";
import * as claude from "../src/hosts/claude.js";
import * as codex from "../src/hosts/codex.js";
import * as opencode from "../src/hosts/opencode.js";
import { codexConfig, codexServer } from "../src/project.js";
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
  assert.deepEqual(summary.tokens, { newInput: 120, processedInput: 520, peakContext: 130, output: 200, reasoning: 100 });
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

test("each model runs in its maker's host, and any other in OpenCode", () => {
  assert.equal(hostFor("claude-opus-5-5"), claude);
  assert.equal(hostFor("gpt-6.2-sol"), codex);
  assert.equal(hostFor("inkling-2-mini:26b-a5b-nvfp4"), opencode);
  assert.equal(hostFor("gpt-oss:20b"), opencode);
  assert.equal(hostFor(undefined), opencode);
});

test("OpenCode runs Ollama's models, and code mode only for its variant", () => {
  const work = temporary();
  try {
    const session = { env: opencode.environment(work), model: "ollama/inkling-2-mini:26b-a5b-nvfp4" };
    const plain = opencode.command({ session, variant: variants.mcp, prompt: "Fix it.", work });
    assert.deepEqual(plain.args.slice(-3), ["-m", "ollama/inkling-2-mini:26b-a5b-nvfp4", "Fix it."]);
    assert.equal(plain.env.OPENCODE_CONFIG_CONTENT, undefined);
    assert.match(plain.env.PATH, new RegExp(`^${path.join(work, "stubs")}:`));
    assert.ok(opencode.command({ session, variant: variants["mcp-codemode"], prompt: "x", work }).env.OPENCODE_CONFIG_CONTENT);
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
});

test("Codex runs in its own home, without the web, subagents, its own skills or the account's apps, and no key or telemetry of the user's", () => {
  const work = temporary();
  const before = { ...process.env };
  try {
    Object.assign(process.env, { OPENAI_API_KEY: "x", CODEX_API_KEY: "x", OTEL_EXPORTER_OTLP_ENDPOINT: "x", PLEXUS_HOME: "/p" });
    const session = { program: "codex", model: "gpt-6.2-sol", effort: "high", env: codex.environment(work) };
    const { args, env } = codex.command({ session, project: { agentDir: "/a" }, prompt: "Fix it.", work });
    assert.deepEqual(args.slice(0, 5), ["exec", "--trust", "--sandbox", "workspace-write", "--no-subagents"]);
    assert.equal(args.at(-1), "Fix it.");
    assert.equal(args[args.indexOf("-m") + 1], "gpt-6.2-sol");
    // The sandbox's own settings depend on where the work directory is: the next test.
    const settings = args.filter((arg, at) => args[at - 1] === "-c" && !arg.startsWith("sandbox_workspace_write."));
    assert.deepEqual(settings, ["model_reasoning_effort=high", "web_search=disabled", "skills.bundled.enabled=false"]);
    assert.deepEqual(args.filter((_, at) => args[at - 1] === "--disable"), ["apps", "plugins", "remote_plugin", "image_generation"]);
    assert.equal(env.CODEX_HOME, path.join(work, "codex"));
    assert.equal(env.ZDOTDIR, path.join(work, "shell"));
    assert.equal(env.PLEXUS_HOME, "/p");
    assert.match(env.PATH, new RegExp(`^${path.join(work, "stubs")}:`));
    for (const name of ["OPENAI_API_KEY", "CODEX_API_KEY", "OTEL_EXPORTER_OTLP_ENDPOINT"]) assert.equal(env[name], undefined, name);
  } finally {
    for (const name of Object.keys(process.env)) delete process.env[name];
    Object.assign(process.env, before);
    fs.rmSync(work, { recursive: true, force: true });
  }
});

test("Codex's sandbox leaves out the temporary directory that holds the work directory, and only that one", (t) => {
  // Its directories are out of every temporary one, in the checkout's ignored work/.
  fs.mkdirSync(path.join(repoRoot, "work"), { recursive: true });
  const base = fs.mkdtempSync(path.join(repoRoot, "work", "codex-sandbox-"));
  let inSlashTmp;
  try {
    if (["/tmp", os.tmpdir()].some((temporary) => !path.relative(fs.realpathSync(temporary), fs.realpathSync(base)).startsWith(".."))) {
      t.skip("the checkout is in a temporary directory");
      return;
    }
    const at = (name) => {
      const directory = path.join(base, name);
      fs.mkdirSync(directory, { recursive: true });
      return directory;
    };
    // TMPDIR named through a link: the work directory is in it all the same.
    const temporary = at("tmp");
    fs.symlinkSync(temporary, path.join(base, "tmp-link"));
    const session = { program: "codex", model: "gpt-6.2-sol", effort: "low", env: { TMPDIR: path.join(base, "tmp-link") } };
    const sandbox = (work) => codex.command({ session, prompt: "x", work }).args.filter((arg) => arg.startsWith("sandbox_workspace_write."));
    assert.deepEqual(sandbox(at("tmp/work")), ["sandbox_workspace_write.exclude_tmpdir_env_var=true"]);
    // A directory whose name only starts as the temporary one's is not in it.
    assert.deepEqual(sandbox(at("tmp-other/work")), []);
    assert.deepEqual(sandbox(at("elsewhere")), []);
    // /tmp, by that name or the one it links to.
    inSlashTmp = fs.mkdtempSync("/tmp/pharo-evals-hosts-");
    assert.deepEqual(sandbox(inSlashTmp), ["sandbox_workspace_write.exclude_slash_tmp=true"]);
    assert.deepEqual(sandbox(fs.realpathSync(inSlashTmp)), ["sandbox_workspace_write.exclude_slash_tmp=true"]);
  } finally {
    for (const directory of [base, inSlashTmp]) if (directory) fs.rmSync(directory, { recursive: true, force: true });
  }
});

test("a server Codex starts gets the work directory's homes, and every Pharo server's tools are approved", () => {
  const before = { ...process.env };
  try {
    Object.assign(process.env, { PLEXUS_HOME: "/w/plexus", XDG_CONFIG_HOME: "/w/config" });
    assert.deepEqual(codexServer({ command: "plexus", args: ["mcp"], env: { PLEXUS_SCOPE: "plugin" } }), {
      command: "plexus", args: ["mcp"], env: { PLEXUS_HOME: "/w/plexus", XDG_CONFIG_HOME: "/w/config", PLEXUS_SCOPE: "plugin" }, default_tools_approval_mode: "approve",
    });
    assert.deepEqual(codexServer({ url: "http://127.0.0.1:1/" }), { url: "http://127.0.0.1:1/", default_tools_approval_mode: "approve" });
    // An installer's entry keeps its other keys, and the run's homes and approval come in.
    const installed = '[mcp_servers.pharo]\ncommand = "npx"\nargs = ["plexus", "mcp"]\ntool_timeout_sec = 1800\n';
    const entry = codexServer({ command: "/bin/plexus", args: ["mcp"], env: { PLEXUS_SCOPE: "plugin" } });
    const changed = codexConfig(installed, "pharo", entry, true);
    assert.match(changed, /command = "\/bin\/plexus"/);
    assert.match(changed, /tool_timeout_sec = 1800/);
    assert.match(changed, /PLEXUS_HOME = "\/w\/plexus"/);
    // One whose env an installer wrote would keep it, without the homes: refused.
    assert.throws(() => codexConfig(`${installed}env = { PLEXUS_TELEMETRY = "on" }\n`, "pharo", entry, true), /lacks PLEXUS_HOME/);
    // So is a server of another name beside the one changed.
    assert.throws(() => codexConfig(installed.replace("pharo]", "pharo-agent]"), "pharo", entry, true), /the one server pharo/);
  } finally {
    for (const name of Object.keys(process.env)) delete process.env[name];
    Object.assign(process.env, before);
  }
});

test("Codex keeps its sign-in, and nothing else, between runs, and the run's events are its sessions", () => {
  const work = temporary();
  try {
    const env = codex.environment(work);
    const day = path.join(env.CODEX_HOME, "sessions", "2026", "12", "20");
    fs.mkdirSync(day, { recursive: true });
    for (const name of ["auth.json", "installation_id", "config.toml", "history.jsonl"]) fs.writeFileSync(path.join(env.CODEX_HOME, name), "");
    fs.mkdirSync(path.join(env.CODEX_HOME, "memories"));
    codex.clear(env);
    assert.deepEqual(fs.readdirSync(env.CODEX_HOME).sort(), ["auth.json", "installation_id"]);
    assert.deepEqual(codex.eventsFile({ env }), []);
    fs.mkdirSync(day, { recursive: true });
    const later = path.join(day, "rollout-2026-12-20T17-50-00-01a3.jsonl");
    const first = path.join(day, "rollout-2026-12-20T17-48-04-01a2.jsonl");
    fs.writeFileSync(later, "");
    fs.writeFileSync(first, "");
    fs.writeFileSync(path.join(day, "notes.txt"), "");
    assert.deepEqual(codex.eventsFile({ env }), [first, later]);
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
});

// A Codex session, as its lines say it: each has its time.
const at = (second) => `2026-12-20T17:48:${String(second).padStart(2, "0")}.000Z`;
const line = (second, type, payload) => ({ timestamp: at(second), type, payload });
const usage = (input, cached, output, reasoning) => ({ input_tokens: input, cached_input_tokens: cached, output_tokens: output, reasoning_output_tokens: reasoning, total_tokens: input + output });
const count = (second, last, total, rateLimits) => line(second, "event_msg", { type: "token_count", info: { last_token_usage: last, total_token_usage: total }, rate_limits: rateLimits });
const ended = (second, item) => line(second, "event_msg", { type: "item_completed", item });
const session = [
  line(0, "session_meta", { id: "s" }),
  line(0, "response_item", { type: "additional_tools", tools: [{ type: "namespace", name: "functions", tools: [{ name: "exec", description: "Run code.\n## clock\n### `clock__curr_time`\nThe time." }, { name: "wait" }] }] }),
  line(0, "response_item", { type: "message", role: "developer", content: [{ type: "input_text", text: "Skills such as\n- not-one: here\n<skills_instructions>\n- pharo-coding: (file: r0/pharo-coding/SKILL.md)\n</skills_instructions>" }] }),
  line(0, "response_item", { type: "message", role: "developer", content: [{ type: "input_text", text: "<tools>\nDeferred tool namespaces:\n- mcp__pharo: Live Pharo images.\n</tools>" }] }),
  line(0, "turn_context", { model: "gpt-6.2-sol" }),
  line(1, "response_item", { type: "custom_tool_call", call_id: "c1", name: "exec", input: "..." }),
  ended(2, { type: "CommandExecution", command: ["/bin/zsh", "-lc", "cat .codex/skills/pharo-coding/SKILL.md"], status: "completed", exit_code: 0, aggregated_output: "see skills/pharo-image-sync", duration: { secs: 0, nanos: 5000000 } }),
  ended(2, { type: "McpToolCall", server: "pharo", tool: "method_remove", arguments: { class: "A", selector: "b" }, status: "completed", result: { content: [{ type: "text", text: "Removed." }] }, duration: { secs: 1, nanos: 500000000 } }),
  ended(3, { type: "McpToolCall", server: "pharo", tool: "evaluate", arguments: { code: "1/0" }, status: "completed", result: { isError: true, content: [{ type: "text", text: "ZeroDivide" }] }, duration: { secs: 0, nanos: 0 } }),
  ended(3, { type: "Reasoning", id: "r" }),
  line(3, "response_item", { type: "custom_tool_call_output", call_id: "c1", output: "done" }),
  count(3, usage(1000, 0, 50, 10), usage(1000, 0, 50, 10)),
  // The same count again, which is no request.
  count(3, usage(1000, 0, 50, 10), usage(1000, 0, 50, 10)),
  line(4, "response_item", { type: "message", role: "assistant", content: [{ type: "output_text", text: "Fixed." }] }),
  count(5, usage(1200, 900, 30, 5), usage(2200, 900, 80, 15)),
  line(5, "event_msg", { type: "task_complete", last_agent_message: "Fixed: b went." }),
];

test("a Codex run reads as an OpenCode run does", () => {
  const trace = codex.read(session.map((event) => JSON.stringify(event)).join("\n"));
  assert.equal(trace.steps, 2);
  assert.equal(trace.finishReason, "stop");
  assert.equal(trace.wallMs, 5000);
  assert.deepEqual(trace.models, ["gpt-6.2-sol"]);
  assert.deepEqual(trace.tokens, { newInput: 1300, processedInput: 2200, peakContext: 1200, output: 65, reasoning: 15 });
  assert.deepEqual(trace.calls.map((call) => `${call.surface}:${call.name}:${call.ok}:${call.ms}`), ["host:shell:true:5", "mcp:method_remove:true:1500", "mcp:evaluate:false:0"]);
  assert.deepEqual(trace.skillsRead, ["pharo-coding"]);
  assert.equal(trace.finalText, "Fixed: b went.");
  assert.deepEqual(trace.offered, { tools: ["exec", "wait", "clock__curr_time", "mcp__pharo"], skills: ["pharo-coding"] });
  assert.deepEqual(codex.beyond(trace), []);
  // Image generation, a skill of the user's home: the run is not counted.
  const more = { ...trace, offered: { tools: [...trace.offered.tools, "image_gen__imagegen"], skills: ["pharo-coding", "my-skill"] } };
  assert.deepEqual(codex.beyond(more), ["skill my-skill", "tool image_gen__imagegen"]);
  assert.match(notMeasured({ exitCode: 0, timedOut: false }, more, { host: "Codex", beyond: codex.beyond }), /Codex offered skill my-skill, tool image_gen__imagegen/);
  assert.equal(notMeasured({ exitCode: 0, timedOut: false }, trace, { host: "Codex", asked: "gpt-6.2-sol", answersAs: codex.answersAs }), undefined);
});

test("a Codex run stopped by a limit, cut short or answered by another model says nothing of the agent", () => {
  const read = (events) => codex.read(events.map((event) => JSON.stringify(event)).join("\n"));
  const ok = { exitCode: 0, timedOut: false };
  const options = { host: "Codex", asked: "gpt-6.2-sol", answersAs: codex.answersAs };
  const reached = { limit_id: "codex", primary: { used_percent: 100 }, rate_limit_reached_type: "primary" };
  assert.match(notMeasured(ok, read([...session.slice(0, -1), count(6, usage(1, 0, 1, 0), usage(2201, 900, 81, 15), reached)]), options), /usage limit/);
  const said = line(6, "event_msg", { type: "error", message: "You've hit your usage limit.", codex_error_info: "usage_limit_reached" });
  assert.match(notMeasured({ exitCode: 1, timedOut: false }, read([...session.slice(0, -1), said]), options), /usage limit/);
  // The context full is the agent's own end, as OpenCode's output limit is.
  const full = line(6, "event_msg", { type: "error", message: "Codex ran out of room in the model's context window.", codex_error_info: "context_window_exceeded" });
  assert.equal(notMeasured({ exitCode: 1, timedOut: false }, read([...session.slice(0, -1), full]), options), undefined);
  const failed = line(6, "event_msg", { type: "error", message: "unexpected status 500", codex_error_info: "internal_server_error" });
  assert.match(notMeasured({ exitCode: 1, timedOut: false }, read([...session.slice(0, -1), failed]), options), /Codex ended with an error: unexpected status 500/);
  // The turn asks for the model; each response says which answered.
  const answered = (model) => line(4, "token_usage_record", { model, usage: usage(1200, 900, 30, 5) });
  assert.equal(notMeasured(ok, read([...session.slice(0, -1), answered("gpt-6.2-sol"), session.at(-1)]), options), undefined);
  assert.match(notMeasured(ok, read([...session.slice(0, -1), answered("gpt-6.2-astra"), session.at(-1)]), options), /gpt-6.2-astra answered, not gpt-6.2-sol/);
  const rerouted = line(4, "event_msg", { type: "model_reroute", from_model: "gpt-6.2-sol", to_model: "gpt-6.2-astra", reason: "highRiskCyberActivity" });
  assert.match(notMeasured(ok, read([...session.slice(0, -1), rerouted, session.at(-1)]), options), /gpt-6.2-astra answered/);
  // The protocol's names of a limit, and a spend limit's words.
  const exceeded = line(6, "event_msg", { type: "error", message: "You've reached your spend limit.", codex_error_info: "usage_limit_exceeded" });
  assert.match(notMeasured({ exitCode: 1, timedOut: false }, read([...session.slice(0, -1), exceeded]), options), /usage limit/);
  // Still asking the model again when stopped, the turn aborted by the stop.
  const retrying = [line(6, "event_msg", { type: "stream_error", message: "Reconnecting... 2/5" }), line(7, "event_msg", { type: "turn_aborted", reason: "interrupted" })];
  assert.equal(notMeasured({ exitCode: 1, timedOut: false }, read([...session.slice(0, -1), ...retrying]), options), "the model stopped answering");
  // Stopped while a call ran: the call failed, and the run has no end of its own.
  const cut = read(session.slice(0, 6));
  assert.deepEqual(cut.calls.map((call) => `${call.name}:${call.ok}`), ["exec:false"]);
  assert.ok(cut.noResult);
  assert.equal(notMeasured({ exitCode: null, timedOut: true }, cut, options), undefined);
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

test("OpenCode's code mode is its own variant, and every other variant runs in every host", () => {
  for (const variant of Object.values(variants)) {
    assert.equal(runsIn(variant, "opencode"), true, variant.id);
    for (const host of ["claude", "codex"]) assert.equal(runsIn(variant, host), variant.id !== "mcp-codemode", `${variant.id} in ${host}`);
  }
});

test("a disruption watches the file a host makes once the run starts", async () => {
  const work = temporary();
  try {
    let file;
    let acted = 0;
    const disruption = { when: (call) => call.name === "method_remove", act: async () => { acted += 1; return "done"; } };
    const watcher = watchForDisruption({ eventsFile: () => file, disruption, context: {}, started: Date.now(), read: codex.read, interval: 10 });
    await new Promise((resolve) => { setTimeout(resolve, 40); });
    file = path.join(work, "rollout.jsonl");
    fs.writeFileSync(file, session.map((event) => JSON.stringify(event)).join("\n"));
    await new Promise((resolve) => { setTimeout(resolve, 60); });
    const record = await watcher.stop();
    assert.equal(acted, 1);
    assert.equal(record.after, "method_remove");
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
});
