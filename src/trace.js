// Reads an OpenCode `run --format json` event stream into the numbers a
// report compares: steps, tokens, time, and every tool call, attributed to
// the surface it went through.
//
// Surfaces:
//   cli  - `pharo-agent ...` in the shell, the plugin's terminal surface
//   pifs - a file tool or shell command on the source projection
//   mcp  - a tool of an MCP server registered with the host
//   host - the host's own tools on anything else

const fileTools = new Set(["read", "write", "edit", "multiedit", "patch", "apply_patch", "glob", "grep", "list"]);
const mountMarker = ".pharo-agent/mounts";

export function parseEvents(text) {
  return text.split("\n").filter(Boolean).flatMap((line) => {
    try { return [JSON.parse(line)]; } catch { return []; }
  });
}

export function classifyCall(tool, input = {}) {
  if (tool === "bash" || tool === "shell") {
    const command = String(input.command ?? "");
    const pharoTool = /pharo-agent\s+pharo\s+([\w-]+)/.exec(command);
    if (pharoTool) return { surface: "cli", name: pharoTool[1] };
    const image = /pharo-agent\s+image\s+([\w-]+)/.exec(command);
    if (image) return { surface: "cli", name: `image_${image[1]}` };
    const other = /pharo-agent\s+([\w-]+)/.exec(command);
    if (other) return { surface: "cli", name: other[1].replace(/^-+/, "") };
    if (command.includes(mountMarker)) return { surface: "pifs", name: "shell" };
    return { surface: "host", name: "shell" };
  }
  if (fileTools.has(tool)) {
    return { surface: JSON.stringify(input).includes(mountMarker) ? "pifs" : "host", name: tool };
  }
  if (/^pharo[_-]/i.test(tool)) return { surface: "mcp", name: tool.replace(/^pharo[_-]/i, "") };
  // OpenCode's code mode: MCP tools are functions inside its JavaScript execute tool.
  if (tool === "execute") {
    const called = [...String(input.code ?? "").matchAll(/tools\.pharo\.(\w+)\s*\(/g)].map((match) => match[1]);
    if (called.length) return { surface: "mcp", name: [...new Set(called)].join("+") };
  }
  return { surface: "host", name: tool };
}

// A call's arguments as a coverage reads them: every name and structure kept,
// long text such as method source cut, so a result stays small.
export function compactArgs(value) {
  if (typeof value === "string") return value.length > 120 ? `${value.slice(0, 120)}…` : value;
  if (Array.isArray(value)) return value.map(compactArgs);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, compactArgs(v)]));
  return value;
}

/** The JSON object a `pharo-agent pharo <tool> '<json>'` command passes, when it can be read. */
export function cliArguments(command) {
  const match = /pharo-agent\s+pharo\s+[\w-]+\s+'(\{.*\})'/s.exec(command) ?? /pharo-agent\s+pharo\s+[\w-]+\s+"(\{.*\})"/s.exec(command);
  if (!match) return {};
  try { return JSON.parse(match[1]); } catch { return {}; }
}

function argumentsOf(classified, input) {
  if (classified.surface === "mcp") return compactArgs(input);
  if (classified.surface === "cli") return compactArgs(cliArguments(String(input.command ?? "")));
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
    } else if (event.type === "text" && part.text) {
      finalText = part.text;
    } else if (event.type === "tool_use") {
      const state = part.state ?? {};
      const input = state.input ?? {};
      const output = outputText(state);
      const classified = classifyCall(part.tool, input);
      calls.push({
        ...classified,
        tool: part.tool,
        args: argumentsOf(classified, input),
        ok: succeeded(state),
        ms: (state.time?.end ?? 0) - (state.time?.start ?? 0),
        inputChars: JSON.stringify(input).length,
        outputChars: output.length,
        input: JSON.stringify(input).slice(0, 400),
        output: output.slice(0, 400),
      });
    }
  }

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
  const timestamps = events.map((event) => event.timestamp).filter(Number.isFinite);
  return {
    steps,
    finishReason,
    wallMs: timestamps.length ? Math.max(...timestamps) - Math.min(...timestamps) : 0,
    toolMs: calls.reduce((sum, call) => sum + call.ms, 0),
    tokens,
    callCount: calls.length,
    failedCalls: calls.filter((call) => !call.ok).length,
    bySurface,
    byName,
    guideRead: mentions(/pharo\.AGENTS\.md/),
    skillsRead: [...new Set(calls.flatMap((call) => [...call.input.matchAll(/skills\/([\w-]+)/g)].map((m) => m[1])))],
    agentRanTests: calls.some((call) => call.name === "test_run" && call.ok),
    calls,
    finalText: finalText.slice(0, 2000),
  };
}
