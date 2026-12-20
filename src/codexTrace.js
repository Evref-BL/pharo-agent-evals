// Reads a Codex session, the file Codex keeps of a run in its home, into the
// summary trace.js makes of OpenCode's. Each line has its time and one of:
// - token_usage_record: the model that gave a response;
// - response_item additional_tools, and the developer messages: what the
//   run is offered;
// - event_msg token_count: one model request's tokens, the run's so far and
//   the plan's limits;
// - event_msg item_completed: an item that ended, such as a shell command
//   or an MCP call, inside code mode's exec or not, with its duration;
// - event_msg task_complete: the agent's turn ended, with its last message;
// - event_msg error: what Codex said in place of the model.
import { callRecord, skillsNamed, tally } from "./trace.js";

// A plan's limit, or what the account may spend, as Codex names it or says it.
const limitKind = /usage_limit|quota|spend_limit|usage_not_included|budget/;
const usageLimit = /usage limit|spend limit|hit your (?:[\w']+ )*limit|reached your (?:[\w']+ )*limit|quota exceeded|usage not included|budget exceeded/i;
const contextFull = /context[ _]window/i;

const textOf = (content) => (typeof content === "string" ? content
  : (content ?? []).map((part) => part.text ?? "").join("\n"));
const msOf = (duration) => (duration ? (duration.secs ?? 0) * 1000 + Math.round((duration.nanos ?? 0) / 1e6) : 0);
const parsed = (value) => {
  if (typeof value !== "string") return value ?? {};
  try { return JSON.parse(value); } catch { return { value }; }
};

/** An item that ended, as a call's tool, input and result, or undefined for one that is not a call. */
function callOf(item) {
  if (item.type === "McpToolCall") {
    const failed = item.status !== "completed" || item.result?.isError;
    return [`mcp__${item.server}__${item.tool}`, parsed(item.arguments), {
      ok: !failed, ms: msOf(item.duration), output: item.error?.message ?? textOf(item.result?.content),
    }];
  }
  if (item.type === "CommandExecution") {
    // The shell's own words are the command's last.
    const command = Array.isArray(item.command) ? item.command.at(-1) : String(item.command ?? "");
    return ["shell", { command }, {
      ok: item.status === "completed" && Number(item.exit_code) === 0, ms: msOf(item.duration), output: String(item.aggregated_output ?? ""),
    }];
  }
  if (/ToolCall$|^(?:FileChange|WebSearch|ImageGeneration|ImageView)$/.test(item.type)) {
    const { type, id, status, duration, ...input } = item;
    return [type, input, { ok: status === undefined || status === "completed", ms: msOf(duration), output: "" }];
  }
  return undefined;
}

export function summarizeCodex(events) {
  const calls = [];
  const asked = new Map();
  const models = new Set();
  // The model the turn asked for, when no response says which answered.
  const asks = new Set();
  const errors = [];
  const skills = new Set();
  const offered = { tools: [], skills: [] };
  let finalText = "";
  let finishReason;
  let limit;
  let hostError;
  let contextEnded = false;
  let total;
  let peakContext = 0;
  let steps = 0;

  for (const { type, payload = {} } of events) {
    const kind = payload.type;
    if (type === "turn_context" && payload.model) {
      asks.add(payload.model);
    } else if (type === "token_usage_record" && payload.model) {
      models.add(payload.model);
    } else if (/reroute/.test(kind ?? "") && (payload.to_model ?? payload.toModel)) {
      models.add(payload.to_model ?? payload.toModel);
    } else if (kind === "token_count") {
      const plan = payload.rate_limits;
      if (plan?.rate_limit_reached_type) limit = JSON.stringify(plan).slice(0, 500);
      const info = payload.info;
      // A count that repeats the last says nothing of a new request.
      if (!info?.total_token_usage || info.total_token_usage.total_tokens === total?.total_tokens) continue;
      total = info.total_token_usage;
      steps += 1;
      peakContext = Math.max(peakContext, info.last_token_usage?.input_tokens ?? 0);
      hostError = undefined;
      contextEnded = false;
    } else if (kind === "item_completed") {
      const call = callOf(payload.item ?? {});
      if (!call) continue;
      calls.push(callRecord(...call));
      for (const name of skillsNamed(call[1])) skills.add(name);
    } else if (kind === "function_call" || kind === "custom_tool_call") {
      asked.set(payload.call_id, payload);
    } else if (kind === "function_call_output" || kind === "custom_tool_call_output") {
      asked.delete(payload.call_id);
    } else if (kind === "message" && payload.role === "assistant") {
      finalText = textOf(payload.content) || finalText;
    } else if (kind === "task_complete") {
      finishReason = "stop";
      finalText = payload.last_agent_message ?? finalText;
    } else if (kind === "turn_aborted") {
      finishReason = payload.reason ?? "aborted";
    } else if (kind === "error") {
      const message = String(payload.message ?? "").slice(0, 500);
      const named = typeof payload.codex_error_info === "string" ? payload.codex_error_info : Object.keys(payload.codex_error_info ?? {})[0];
      errors.push({ type: named ?? "error", message });
      if (limitKind.test(named ?? "") || usageLimit.test(message)) limit ??= message || named;
      else if (named === "context_window_exceeded" || contextFull.test(message)) contextEnded = true;
      else hostError = message || named;
    } else if (kind === "additional_tools") {
      // The tools beside exec, and those its description declares inside it.
      const listed = (payload.tools ?? []).flatMap((group) => group.tools ?? [group]);
      offered.tools = [...new Set([
        ...offered.tools,
        ...listed.map((tool) => tool.name ?? tool.type),
        ...listed.flatMap((tool) => [...String(tool.description ?? "").matchAll(/^### `([\w-]+)`/gm)].map(([, name]) => name)),
      ])];
    } else if (kind === "message" && payload.role === "developer") {
      const text = textOf(payload.content);
      const skillsListed = /<skills_instructions>([\s\S]*?)<\/skills_instructions>/.exec(text);
      if (skillsListed) offered.skills = [...skillsListed[1].matchAll(/^- ([\w:.-]+): \(file: /gm)].map(([, name]) => name);
      // The namespaces of tools found through search.
      const deferred = /<tools>([\s\S]*?)<\/tools>/.exec(text);
      if (deferred) offered.tools = [...new Set([...offered.tools, ...[...deferred[1].matchAll(/^- ([\w-]+): /gm)].map(([, name]) => name)])];
    }
  }
  // A call asked for and never answered: the run ended while it ran.
  for (const call of asked.values()) {
    calls.push(callRecord(call.name, parsed(call.arguments ?? call.input), { ok: false, ms: 0, output: "" }));
  }

  // Codex's output counts the model's reasoning: the summary's output does not.
  const tokens = {
    newInput: (total?.input_tokens ?? 0) - (total?.cached_input_tokens ?? 0),
    processedInput: total?.input_tokens ?? 0,
    peakContext,
    output: (total?.output_tokens ?? 0) - (total?.reasoning_output_tokens ?? 0),
    reasoning: total?.reasoning_output_tokens ?? 0,
  };
  const times = events.map((event) => Date.parse(event.timestamp)).filter(Number.isFinite);
  // What Codex said last, but that it stopped the turn.
  const last = events.filter((event) => event.type === "event_msg" && event.payload?.type !== "turn_aborted").at(-1);
  return tally({
    steps,
    finishReason,
    errors,
    // Codex was still asking the model again when the run ended.
    endedRetrying: last?.payload?.type === "stream_error",
    wallMs: times.length ? Math.max(...times) - Math.min(...times) : 0,
    tokens,
    calls,
    skills,
    finalText,
    models: [...(models.size ? models : asks)],
    ...(limit && { limit }),
    ...(hostError && !limit && { hostError }),
    ...(contextEnded && !hostError && { contextFull: true }),
    offered,
    ...(!finishReason && { noResult: true }),
  });
}
