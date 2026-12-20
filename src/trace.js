// Reads an OpenCode `run --format json` event stream into the numbers a
// report compares: steps, tokens, time, and every tool call, attributed to
// the surface it went through. claudeTrace.js reads Claude Code's into the
// same numbers.
//
// Surfaces:
//   cli  - `plexus image ...` in the shell
//   mcp  - a tool of an MCP server registered with the host
//   host - the host's own tools

// The names a host gives the tools of the servers the harness registers:
// pharo_evaluate in OpenCode; mcp__pharo__evaluate in Claude Code, and
// mcp__plugin_pharo-agent_pharo__evaluate for the plugin's server there.
const mcpServerPrefix = /^(?:mcp__(?:plugin_[\w-]+?_)?)?(?:pharo|plexus)(?:__|[_-])/i;

export function parseEvents(text) {
  return text.split("\n").filter(Boolean).flatMap((line) => {
    try { return [JSON.parse(line)]; } catch { return []; }
  });
}

export function classifyCall(tool, input = {}) {
  if (tool === "bash" || tool === "shell" || tool === "Bash") {
    const command = String(input.command ?? "");
    // PLexus's own command, or the package through npx.
    const image = /\bplexus(?:@[\w.-]+)?\s+image\s+([a-z]+)/.exec(command);
    if (image) return { surface: "cli", name: `image_${image[1]}` };
    return { surface: "host", name: "shell" };
  }
  if (mcpServerPrefix.test(tool)) return { surface: "mcp", name: tool.replace(mcpServerPrefix, "") };
  // OpenCode's code mode: MCP tools are functions inside its JavaScript execute tool.
  if (tool === "execute") {
    const called = [...String(input.code ?? "").matchAll(/tools\.pharo\.(\w+)\s*\(/g)].map((match) => match[1]);
    if (called.length) return { surface: "mcp", name: [...new Set(called)].join("+") };
  }
  return { surface: "host", name: tool };
}

const writes = { class_create: /./, class_update: /./, method_compile: /./, evaluate: /<<|subclass:|compile/ };

/**
 * Whether a call writes code naming a class into an image: what a task's
 * disruption waits for, whichever tool the agent took, directly or through
 * tool_call.
 */
export function writesClassInto(call, image, className) {
  if (call.surface !== "mcp") return false;
  const carried = call.name === "tool_call" ? call.args?.arguments : undefined;
  const name = carried ? call.args.name : call.name;
  return Boolean(writes[name]?.test(call.input))
    && (call.args?.image ?? carried?.image) === image && call.input.includes(className);
}

// A call's arguments as a coverage reads them: every name and structure kept,
// long text such as method source cut, so a result stays small.
export function compactArgs(value) {
  if (typeof value === "string") return value.length > 120 ? `${value.slice(0, 120)}…` : value;
  if (Array.isArray(value)) return value.map(compactArgs);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, compactArgs(v)]));
  return value;
}

function argumentsOf(classified, input, tool) {
  // A code-mode program is the call itself: kept whole, whatever it called.
  if (tool === "execute") return { code: String(input.code ?? "") };
  if (classified.surface === "mcp") return compactArgs(input);
  return undefined;
}

function succeeded(state) {
  const inner = state.metadata?.metadata ?? state.metadata ?? {};
  if (state.status === "error" || inner.error === true) return false;
  return inner.exit === undefined || inner.exit === 0;
}

function outputText(state) {
  if (typeof state.output === "string") return state.output;
  if (state.error) return String(state.error);
  return (state.metadata?.content ?? []).map((part) => part.text ?? "").join("\n");
}

const emptyBucket = () => ({ calls: 0, failed: 0, ms: 0, outputChars: 0 });

export function summarize(events) {
  const calls = [];
  const tokens = { newInput: 0, processedInput: 0, peakContext: 0, output: 0, reasoning: 0 };
  let steps = 0;
  let finishReason;
  let finalText = "";
  const errors = [];
  const skills = new Set();

  for (const event of events) {
    const part = event.part ?? {};
    if (event.type === "step_finish") {
      steps += 1;
      finishReason = part.reason;
      const t = part.tokens ?? {};
      const context = (t.input ?? 0) + (t.cache?.read ?? 0) + (t.cache?.write ?? 0);
      tokens.newInput += t.input ?? 0;
      tokens.processedInput += context;
      tokens.peakContext = Math.max(tokens.peakContext, context);
      tokens.output += t.output ?? 0;
      tokens.reasoning += t.reasoning ?? 0;
    } else if (event.type === "error") {
      const { type, message } = event.error ?? {};
      errors.push({ type, message: String(message ?? JSON.stringify(event.error ?? event)).slice(0, 500) });
    } else if (event.type === "text" && part.text) {
      finalText = part.text;
    } else if (event.type === "tool_use") {
      const state = part.state ?? {};
      const input = state.input ?? {};
      if (part.tool === "skill" && succeeded(state)) skills.add(String(input.id ?? input.name));
      for (const name of skillsNamed(input)) skills.add(name);
      calls.push(callRecord(part.tool, input, {
        ok: succeeded(state), ms: (state.time?.end ?? 0) - (state.time?.start ?? 0), output: outputText(state),
      }));
    }
  }

  const timestamps = events.map((event) => event.timestamp).filter(Number.isFinite);
  return tally({
    steps,
    finishReason,
    errors,
    // OpenCode asks again, without end, a model that does not answer.
    endedRetrying: events.at(-1)?.type === "retry",
    wallMs: timestamps.length ? Math.max(...timestamps) - Math.min(...timestamps) : 0,
    tokens,
    calls,
    skills,
    finalText,
  });
}

/** A call as a summary holds it, whichever host made it. */
export function callRecord(tool, input, { ok, ms, output }) {
  const classified = classifyCall(tool, input);
  return {
    ...classified,
    tool,
    args: argumentsOf(classified, input, tool),
    ok,
    ms,
    inputChars: JSON.stringify(input).length,
    outputChars: output.length,
    input: JSON.stringify(input).slice(0, 400),
    output: output.slice(0, 400),
  };
}

/** The skills a call names in its arguments, by their folder. */
export function skillsNamed(input) {
  return [...JSON.stringify(input).matchAll(/skills\/([\w-]+)/g)].map(([, name]) => name);
}

/** A run's summary, from what a host's reader took out of its events. */
export function tally({ steps, finishReason, errors, endedRetrying, wallMs, tokens, calls, skills, finalText, ...more }) {
  const bySurface = {};
  const byName = {};
  for (const call of calls) {
    for (const [table, key] of [[bySurface, call.surface], [byName, `${call.surface}:${call.name}`]]) {
      const bucket = (table[key] ??= emptyBucket());
      bucket.calls += 1;
      bucket.failed += call.ok ? 0 : 1;
      bucket.ms += call.ms;
      bucket.outputChars += call.outputChars;
    }
  }

  const mentions = (pattern) => calls.some((call) => pattern.test(call.input));
  return {
    steps,
    finishReason,
    errors,
    endedRetrying,
    wallMs,
    toolMs: calls.reduce((sum, call) => sum + call.ms, 0),
    tokens,
    callCount: calls.length,
    failedCalls: calls.filter((call) => !call.ok).length,
    bySurface,
    byName,
    guideRead: mentions(/pharo\.AGENTS\.md/),
    skillsRead: [...skills],
    agentRanTests: calls.some((call) => call.name === "test_run" && call.ok),
    calls,
    finalText: finalText.slice(0, 2000),
    ...more,
  };
}
