// Reads an OpenCode `run --format json` event stream into the numbers a
// report compares: steps, tokens, time, and every tool call, attributed to
// the surface it went through.
//
// Surfaces:
//   cli  - `plexus image ...` in the shell
//   pifs - a file tool or shell command on a source projection, with the
//          operations it made there (`mount`: each { op, path }, the path
//          relative to the mount's root)
//   mcp  - a tool of an MCP server registered with the host
//   host - the host's own tools on anything else

import { posix } from "node:path";

// What each host file tool does to the files it names.
const fileToolOps = {
  read: "read", grep: "read", glob: "list", list: "list",
  write: "write", edit: "write", multiedit: "write", patch: "write", apply_patch: "write",
};

// The PIFS set's projection, at pharo-image-fs in the project. Group 1 is the
// path inside it.
const mountPattern = /pharo-image-fs(?=$|[/\s'"`;|&)])(\/[^\s'"`;|&)<>]*)?/g;

// The names the harness registers MCP servers under in an OpenCode config.
const mcpServerPrefix = /^(?:pharo|plexus)[_-]/i;

/** The paths inside a projection a text names, relative to its root ("" for the root). */
export function mountPaths(text) {
  return [...String(text).matchAll(mountPattern)].map((match) => (match[1] ?? "").replace(/^\/+/, "").replace(/\/+$/, ""));
}

/** What a shell command does to the paths it names. */
function commandOp(words) {
  const [command, ...rest] = words;
  if (command === "git") return "git";
  if (command === "mv") return "rename";
  if (command === "rm") return "delete";
  if (command === "mkdir") return "mkdir";
  if (command === "rmdir") return "rmdir";
  if (["cp", "tee", "touch", "install"].includes(command)) return "write";
  if ((command === "sed" || command === "perl") && rest.some((word) => /^-[a-zA-Z]*i/.test(word))) return "write";
  if (["ls", "find", "tree", "du", "fd"].includes(command)) return "list";
  return "read";
}

/**
 * A command as its simple commands, each a list of words: heredoc bodies
 * dropped, and the separators inside quotes kept from splitting it.
 */
function simpleCommands(command) {
  const text = String(command)
    .replace(/(<<-?\s*(['"]?)(\w+)\2[^\n]*)\n[\s\S]*?(?:\n\t*\3[ \t]*(?=\n|$)|$)/g, "$1")
    .replace(/'[^']*'|"(?:[^"\\]|\\.)*"/g, (quoted) => quoted.replace(/[;|&\n]/g, " "));
  return text.split(/&&|\|\||;|\||\n/).map((segment) => {
    const words = segment.trim().split(/\s+/).filter(Boolean);
    while (words.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(words[0])) words.shift();
    return words;
  }).filter((words) => words.length);
}

/**
 * The operations a shell command makes on a projection: each simple command
 * that names a path inside one, or runs in one after a `cd` into it.
 */
export function shellMountOps(command, workdir) {
  const ops = [];
  let context = workdir ? mountPaths(workdir)[0] : undefined;
  // A word as a path inside the projection: named outright, or relative to a cd into it.
  const inMount = (word) => {
    const named = mountPaths(word);
    if (named.length) return named[0];
    if (context === undefined || word.startsWith("/") || word.startsWith("~")) return undefined;
    const relative = posix.normalize(`${context || "."}/${word.replace(/^['"]|['"]$/g, "")}`);
    return relative.startsWith("..") ? undefined : relative.replace(/^\.$/, "").replace(/^\.\//, "");
  };
  for (const words of simpleCommands(command)) {
    if (words[0] === "cd") {
      context = inMount(words.slice(1).join(" "));
      continue;
    }
    const redirects = [];
    const operands = [];
    for (let index = 1; index < words.length; index += 1) {
      const word = words[index];
      if (/^\d?>>?$/.test(word)) { redirects.push(words[index + 1] ?? ""); index += 1; continue; }
      if (/^\d?>>?./.test(word)) { redirects.push(word.replace(/^\d?>>?/, "")); continue; }
      if (word.startsWith("<") || word.startsWith("-")) continue;
      operands.push(word);
    }
    // Option values and patterns are not paths: numbers and sed ranges, and
    // the pattern or script a grep, sed or awk takes first.
    const patternFirst = /^(grep|egrep|fgrep|rg|sed|awk|perl)$/.test(words[0]) && !words.some((word) => /^-[a-zA-Z]*[ef]$/.test(word));
    if (patternFirst) operands.shift();
    for (let index = operands.length - 1; index >= 0; index -= 1) {
      if (/^\d+(,\d+)?[pd]?$/.test(operands[index].replace(/^['"]|['"]$/g, ""))) operands.splice(index, 1);
    }
    for (const target of redirects) {
      const path = inMount(target);
      if (path !== undefined && !/^&\d$/.test(target)) ops.push({ op: "write", path });
    }
    const op = commandOp(words);
    if (op === "git") {
      const dashC = words.indexOf("-C");
      const path = dashC > 0 ? inMount(words[dashC + 1] ?? "") : context;
      if (path !== undefined) ops.push({ op, path });
      continue;
    }
    const paths = operands.map(inMount).filter((path) => path !== undefined);
    // cp reads what it copies and writes only where it copies to.
    const copies = ["cp", "install"].includes(words[0]);
    const last = inMount(operands.at(-1) ?? "");
    for (const path of paths) ops.push({ op: copies && path !== last ? "read" : op, path });
    if (!paths.length && !redirects.length && context !== undefined && /^(ls|find|tree|du|fd|pwd)$/.test(words[0])) ops.push({ op, path: context });
  }
  return ops;
}

/** The paths a file tool's input names: its path fields, and the files a patch touches. */
function fileToolPaths(input) {
  const fields = [input.filePath, input.file_path, input.path].filter((value) => typeof value === "string");
  const patch = String(input.patchText ?? input.patch ?? input.input ?? "");
  const patched = [...patch.matchAll(/^\*\*\* (?:Add|Update|Delete) File: (.+)$|^\*\*\* Move to: (.+)$/gm)].map((match) => match[1] ?? match[2]);
  return mountPaths([...fields, ...patched].join(" "));
}

function unique(ops) {
  const seen = new Set();
  return ops.filter(({ op, path }) => !seen.has(`${op} ${path}`) && seen.add(`${op} ${path}`));
}

export function parseEvents(text) {
  return text.split("\n").filter(Boolean).flatMap((line) => {
    try { return [JSON.parse(line)]; } catch { return []; }
  });
}

export function classifyCall(tool, input = {}) {
  if (tool === "bash" || tool === "shell") {
    const command = String(input.command ?? "");
    // PLexus's own command, or the package through npx.
    const image = /\bplexus(?:@[\w.-]+)?\s+image\s+([a-z]+)/.exec(command);
    if (image) return { surface: "cli", name: `image_${image[1]}` };
    const mount = unique(shellMountOps(command, input.workdir));
    if (mount.length) return { surface: "pifs", name: "shell", mount };
    return { surface: "host", name: "shell" };
  }
  if (fileToolOps[tool]) {
    const paths = fileToolPaths(input);
    if (paths.length) return { surface: "pifs", name: tool, mount: unique(paths.map((path) => ({ op: fileToolOps[tool], path }))) };
    return { surface: "host", name: tool };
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
  if (classified.surface === "pifs") return { mount: classified.mount };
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
      const output = outputText(state);
      const classified = classifyCall(part.tool, input);
      if (part.tool === "skill" && succeeded(state)) skills.add(String(input.id ?? input.name));
      for (const [, name] of JSON.stringify(input).matchAll(/skills\/([\w-]+)/g)) skills.add(name);
      // OpenCode's read on a directory lists it.
      if (classified.mount && part.tool === "read" && /^Read directory/.test(output)) {
        classified.mount = classified.mount.map((each) => ({ ...each, op: "list" }));
      }
      calls.push({
        ...classified,
        tool: part.tool,
        args: argumentsOf(classified, input, part.tool),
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
    errors,
    // OpenCode asks again, without end, a model that does not answer.
    endedRetrying: events.at(-1)?.type === "retry",
    wallMs: timestamps.length ? Math.max(...timestamps) - Math.min(...timestamps) : 0,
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
  };
}
