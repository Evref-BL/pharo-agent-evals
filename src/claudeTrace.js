// Reads a Claude Code `-p --output-format stream-json --verbose` event
// stream into the summary trace.js makes of OpenCode's.
//
// Claude Code's events carry no time. The harness adds `received`, the
// milliseconds when it read each line: a call's time is from the event that
// asked for it to the event that answered it.
import { callRecord, skillsNamed, tally } from "./trace.js";

// What Claude Code answers in place of the model, such as a usage limit's message.
const synthetic = "<synthetic>";
// A usage limit, the plan's or its extra usage's, and not a server's own
// throttling ("not your usage limit"). Claude Code 2.1.353's messages.
const usageLimit = /usage limit (?:reached|is set)|hit your (?:[\w']+ )*limit|(?:5-hour|weekly|spend) limit/i;
// The model's context is full: the agent's own end, as OpenCode's output-limit is.
const contextFull = /context (?:window )?limit|prompt is too long|exceeded the .*output token/i;

const textOf = (content) => (typeof content === "string" ? content
  : (content ?? []).map((part) => part.text ?? "").join("\n"));

export function summarizeClaude(events) {
  const calls = [];
  const asked = new Map();
  const usages = new Map();
  const models = new Set();
  const errors = [];
  const skills = new Set();
  let finalText = "";
  let finishReason;
  let limit;
  let result;
  // What Claude Code said in place of the model at the end, when not a limit.
  let hostError;
  // Whether the context was full at the end: Claude Code may compact it and go on.
  let contextEnded = false;
  let offered;

  for (const event of events) {
    if (event.type === "assistant" && !event.parent_tool_use_id) {
      const message = event.message ?? {};
      if (message.model === synthetic) {
        const text = textOf(message.content).slice(0, 500);
        const full = contextFull.test(text) && !usageLimit.test(text);
        errors.push({ type: full ? "context-limit" : "synthetic", message: text });
        if (usageLimit.test(text) && !/not your usage limit/i.test(text)) limit ??= text;
        else if (full) contextEnded = true;
        else hostError = text;
        continue;
      }
      hostError = undefined;
      contextEnded = false;
      if (message.model) models.add(message.model);
      // One event for each part of a message, every one with the message's usage so far.
      if (message.usage) usages.set(message.id, message.usage);
      finishReason = message.stop_reason ?? finishReason;
      for (const part of message.content ?? []) {
        if (part.type === "text" && part.text) finalText = part.text;
        if (part.type === "tool_use") asked.set(part.id, { part, at: event.received });
      }
    } else if (event.type === "user" && !event.parent_tool_use_id) {
      for (const part of event.message?.content ?? []) {
        if (part.type !== "tool_result" || !asked.has(part.tool_use_id)) continue;
        const { part: use, at } = asked.get(part.tool_use_id);
        asked.delete(part.tool_use_id);
        const input = use.input ?? {};
        const ok = !part.is_error;
        if (use.name === "Skill" && ok) skills.add(String(input.skill ?? input.name));
        for (const name of skillsNamed(input)) skills.add(name);
        calls.push(callRecord(use.name, input, {
          ok, ms: Number.isFinite(event.received) && Number.isFinite(at) ? event.received - at : 0, output: textOf(part.content),
        }));
      }
    } else if (event.type === "rate_limit_event" && (event.rate_limit_info?.status === "rejected" || event.rate_limit_info?.isUsingOverage)) {
      // Past the plan's limit, or into extra usage, which the plan's owner pays for.
      limit = JSON.stringify(event.rate_limit_info).slice(0, 500);
    } else if (event.type === "result") {
      result = event;
    } else if (event.type === "system" && event.subtype === "init") {
      offered = { tools: event.tools ?? [], skills: event.skills ?? [], servers: (event.mcp_servers ?? []).map((server) => server.name) };
    }
  }
  // A call asked for and never answered: the run ended while it ran.
  for (const { part } of asked.values()) calls.push(callRecord(part.name, part.input ?? {}, { ok: false, ms: 0, output: "" }));

  // A message's input is known when it starts, its output only when it ends:
  // the events give its output so far, and the result the run's whole.
  const tokens = { newInput: 0, processedInput: 0, peakContext: 0, output: 0, reasoning: 0 };
  for (const usage of usages.values()) {
    const context = (usage.input_tokens ?? 0) + (usage.cache_read_input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0);
    // Not read from the cache: the input, and what is written to the cache.
    tokens.newInput += (usage.input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0);
    tokens.processedInput += context;
    tokens.peakContext = Math.max(tokens.peakContext, context);
    tokens.output += usage.output_tokens ?? 0;
  }
  const total = result?.usage;
  if (total) {
    // Claude's output counts its thinking: the summary's output does not.
    tokens.reasoning = total.output_tokens_details?.thinking_tokens ?? 0;
    tokens.output = (total.output_tokens ?? 0) - tokens.reasoning;
  }
  const said = String(result?.result ?? "").slice(0, 500);
  if (result?.is_error) {
    const full = contextFull.test(said);
    errors.push({ type: full ? "context-limit" : result.subtype, message: said });
    if (full) contextEnded = true;
    else hostError = said || (result.api_error_status ? `API error ${result.api_error_status}` : result.subtype);
  }
  const received = events.map((event) => event.received).filter(Number.isFinite);
  const last = events.at(-1);
  return tally({
    steps: usages.size,
    // As OpenCode says it: the model ended its turn itself.
    finishReason: result?.subtype === "success" && !result.is_error && (result.terminal_reason ?? "completed") === "completed"
      && (result.stop_reason ?? "end_turn") === "end_turn"
      ? "stop" : result?.terminal_reason ?? result?.stop_reason ?? result?.subtype ?? finishReason,
    errors,
    // Claude Code was still asking the model again when the run ended.
    endedRetrying: last?.type === "system" && last.subtype === "api_retry",
    wallMs: received.length ? Math.max(...received) - Math.min(...received) : 0,
    tokens,
    calls,
    skills,
    finalText: result?.result || finalText,
    models: [...models],
    ...(limit && { limit }),
    ...(hostError && !limit && { hostError }),
    ...(contextEnded && !hostError && { contextFull: true }),
    // What Claude Code offered the agent, from its first event.
    ...(offered && { offered }),
    // Without the result, the output counted is what the events showed of it.
    ...(!result && { noResult: true, outputPartial: true }),
  });
}
