// Renders a suite's results as one self-contained HTML page:
//
//   node src/report.js results/<suite-id>
import fs from "node:fs";
import path from "node:path";
import { coverageOf } from "./coverage.js";
import { sets } from "./sets.js";

const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

function median(values) {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!sorted.length) return undefined;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

const compact = (n) => {
  if (!Number.isFinite(n)) return "–";
  if (Math.abs(n) >= 1e6) return `${(n / 1e6).toFixed(1)}M`;
  if (Math.abs(n) >= 1e4) return `${Math.round(n / 1e3)}k`;
  if (Math.abs(n) >= 1e3) return `${(n / 1e3).toFixed(1)}k`;
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
};
const seconds = (s) => (Number.isFinite(s) ? (s >= 90 ? `${(s / 60).toFixed(1)} min` : `${Math.round(s)} s`) : "–");
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const versionOf = (text) => /\d+(\.\d+)+/.exec(String(text ?? ""))?.[0] ?? String(text ?? "");
const percent = (part, whole) => (whole ? `${Math.round((100 * part) / whole)}%` : "–");

export const metrics = [
  { key: "wall", label: "Wall time", unit: "per run", get: (r) => r.wallMs / 1000, format: seconds, chart: true },
  { key: "processed", label: "Input tokens processed", unit: "sum over steps", get: (r) => r.trace.tokens.processedInput, format: compact, chart: true },
  { key: "peak", label: "Peak context", unit: "tokens", get: (r) => r.trace.tokens.peakContext, format: compact },
  { key: "fresh", label: "New input tokens", unit: "not served from cache", get: (r) => r.trace.tokens.newInput, format: compact },
  { key: "output", label: "Output tokens", unit: "per run", get: (r) => r.trace.tokens.output + r.trace.tokens.reasoning, format: compact, chart: true },
  { key: "steps", label: "Model steps", unit: "per run", get: (r) => r.trace.steps, format: compact },
  { key: "calls", label: "Tool calls", unit: "per run", get: (r) => r.trace.callCount, format: compact, chart: true },
  { key: "failed", label: "Failed tool calls", unit: "per run", get: (r) => r.trace.failedCalls, format: compact },
  { key: "toolTime", label: "Time inside tools", unit: "per run", get: (r) => r.trace.toolMs / 1000, format: seconds },
];

export function loadSuite(suiteDir) {
  const suite = JSON.parse(fs.readFileSync(path.join(suiteDir, "suite.json"), "utf8"));
  const runs = [];
  const runsDir = path.join(suiteDir, "runs");
  if (fs.existsSync(runsDir)) {
    for (const file of fs.readdirSync(runsDir, { recursive: true })) {
      if (path.basename(file) === "result.json") runs.push(JSON.parse(fs.readFileSync(path.join(runsDir, file), "utf8")));
    }
  }
  runs.sort((a, b) => a.slug.localeCompare(b.slug) || a.repeat - b.repeat || a.variant.localeCompare(b.variant));
  // What each variant put within reach, read when the suite started; a suite
  // from before inventories has none, and its report no coverage.
  const inventories = {};
  const inventoryDir = path.join(suiteDir, "inventory");
  if (fs.existsSync(inventoryDir)) {
    for (const file of fs.readdirSync(inventoryDir).filter((name) => name.endsWith(".json"))) {
      inventories[path.basename(file, ".json")] = JSON.parse(fs.readFileSync(path.join(inventoryDir, file), "utf8"));
    }
  }
  return { suite, runs, inventories };
}

/**
 * Each variant's coverage over its runs, or over those of one task, counted
 * against the set's own component; a suite from before sets, against all.
 */
export function variantCoverage(inventories, variants, runs, slug, counts) {
  return Object.fromEntries(variants.filter((v) => inventories[v.id]).map((v) => [v.id,
    coverageOf(inventories[v.id], runs.filter((r) => r.variant === v.id && (!slug || r.slug === slug)).map((r) => r.trace.calls), { counts })]));
}

function coverageSection(variants, coverage, set) {
  const shown = variants.filter((v) => coverage[v.id]);
  if (!shown.length) return "";
  const names = [...new Set(shown.flatMap((v) => coverage[v.id].tools.map((tool) => tool.name)))];
  const toolOf = (variant, name) => coverage[variant.id].tools.find((tool) => tool.name === name);
  const anyTool = (name) => shown.map((v) => toolOf(v, name)).find(Boolean);
  const groups = [...new Set(names.map((name) => anyTool(name).group))].sort();
  const optionChips = (tool) => [
    ...tool.used.map((option) => `<span class="chip used">${esc(option)}</span>`),
    ...tool.tried.map((option) => `<span class="chip tried" title="only in calls that failed">${esc(option)}</span>`),
    ...tool.options.filter((option) => !tool.used.includes(option) && !tool.tried.includes(option)).map((option) => `<span class="chip unused">${esc(option)}</span>`),
    ...tool.invented.map((option) => `<span class="chip invented" title="not in the schema">${esc(option)}</span>`),
  ].join(" ");
  const rows = groups.map((group) => {
    const inGroup = names.filter((name) => anyTool(name).group === group).sort();
    return `<tr class="group"><th colspan="${2 + shown.length * 2}">${esc(group)}</th></tr>${inGroup.map((name) => {
      const any = anyTool(name);
      return `<tr><td><code>${esc(name)}</code>${any.exposure === "discoverable" ? " <span class=\"muted\">via tool_call</span>" : ""}</td>${shown.map((v) => {
        const tool = toolOf(v, name);
        if (!tool) return "<td class=\"num muted\">–</td><td></td>";
        const state = tool.ok ? "ok" : tool.calls ? "part" : "fail";
        return `<td class="num"><span class="pill ${state}">${tool.ok}/${tool.calls}</span></td><td class="num">${tool.used.length}/${tool.options.length}</td>`;
      }).join("")}<td>${shown.map((v) => toolOf(v, name)).filter(Boolean).map(optionChips)[0] ?? ""}</td></tr>`;
    }).join("")}`;
  }).join("");
  return `<section>
  <h2>Coverage</h2>
  <p>${set ? `Every tool of ${esc(set.title)}` : "Every tool within reach of the agent"}, read from what the variant runs (the image, the server the host talks to), against what the runs used. A server that forwards the image's tools has one entry for them all, <code>forwarded</code>, whose options are the arguments it adds. A tool counts when a call to it succeeded, directly or through <code>tool_call</code>. An option is a property its schema offers that is not required, a value of an enumeration other than its default, or the list form of a property that takes one value or several; it counts when a call that succeeded chose it. <span class="chip used">used</span> <span class="chip tried">only in failed calls</span> <span class="chip unused">never chosen</span> <span class="chip invented">not in the schema</span></p>
  <div class="scroll"><table class="coverage">
    <thead><tr><th>Tool</th>${shown.map((v) => `<th class="num">${esc(v.label)}<br>calls ok</th><th class="num">options</th>`).join("")}<th>Options${shown.length > 1 ? ` <span class="muted">(${esc(shown[0].label)})</span>` : ""}</th></tr></thead>
    <tbody>${rows}</tbody>
  </table></div>
  ${shown.map((v) => coverage[v.id].unknownTools.length ? `<p class="muted">${esc(v.label)} called tools it does not have: ${coverage[v.id].unknownTools.map((name) => `<code>${esc(name)}</code>`).join(", ")}.</p>` : "").join("")}
</section>`;
}

function variantSummary(variant, runs) {
  const own = runs.filter((r) => r.variant === variant.id);
  const surfaces = {};
  for (const run of own) {
    for (const [surface, bucket] of Object.entries(run.trace.bySurface)) {
      (surfaces[surface] ??= { calls: 0, failed: 0 });
      surfaces[surface].calls += bucket.calls;
      surfaces[surface].failed += bucket.failed;
    }
  }
  return {
    variant,
    runs: own,
    solved: own.filter((r) => r.outcome.solved).length,
    testsPassed: own.reduce((sum, r) => sum + (r.outcome.passed ?? 0), 0),
    testsExpected: own.reduce((sum, r) => sum + (r.outcome.expected ?? 0), 0),
    timedOut: own.filter((r) => r.timedOut).length,
    guideRead: own.filter((r) => r.trace.guideRead).length,
    ranTests: own.filter((r) => r.trace.agentRanTests).length,
    skillsRead: own.filter((r) => r.trace.skillsRead?.length).length,
    notGraded: own.filter((r) => r.outcome.error).length,
    claimedButFailed: own.filter((r) => !r.outcome.solved && !r.outcome.error && r.trace.finishReason === "stop" && !r.timedOut).length,
    surfaces,
    medians: Object.fromEntries(metrics.map((m) => [m.key, median(own.map(m.get))])),
    ranges: Object.fromEntries(metrics.map((m) => {
      const values = own.map(m.get).filter(Number.isFinite);
      return [m.key, values.length ? [Math.min(...values), Math.max(...values)] : undefined];
    })),
  };
}

function toolTable(variants, runs) {
  const rows = {};
  for (const run of runs) {
    for (const call of run.trace.calls) {
      const key = `${call.surface}:${call.name}`;
      const row = (rows[key] ??= { surface: call.surface, name: call.name, byVariant: {} });
      const cell = (row.byVariant[run.variant] ??= { calls: 0, failed: 0, ms: [], chars: 0 });
      cell.calls += 1;
      cell.failed += call.ok ? 0 : 1;
      cell.ms.push(call.ms);
      cell.chars += call.outputChars;
    }
  }
  const total = (row) => Object.values(row.byVariant).reduce((sum, cell) => sum + cell.calls, 0);
  return Object.values(rows).sort((a, b) => total(b) - total(a) || a.name.localeCompare(b.name));
}

// One row per task, one lane per variant, one dot per run; filled when the run solved the task.
function stripChart(metric, tasks, variants, runs) {
  const values = runs.map(metric.get).filter(Number.isFinite);
  if (!values.length) return "";
  const max = Math.max(...values) * 1.05 || 1;
  const left = 132, right = 16, width = 720, lane = 13, rowGap = 10;
  const plotWidth = width - left - right;
  const rowHeight = variants.length * lane + rowGap;
  const top = 8, height = top + tasks.length * rowHeight + 26;
  const x = (v) => left + (v / max) * plotWidth;
  const ticks = niceTicks(max);
  let svg = `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(metric.label)} per run, by task and variant">`;
  for (const t of ticks) {
    svg += `<line class="grid" x1="${x(t)}" x2="${x(t)}" y1="${top}" y2="${height - 22}"/>`;
    svg += `<text class="tick" x="${x(t)}" y="${height - 8}" text-anchor="middle">${esc(metric.format(t))}</text>`;
  }
  tasks.forEach((task, i) => {
    const y0 = top + i * rowHeight;
    svg += `<text class="rowlabel" x="${left - 10}" y="${y0 + (variants.length * lane) / 2 + 4}" text-anchor="end">${esc(task.slug)}</text>`;
    variants.forEach((variant, j) => {
      const y = y0 + j * lane + lane / 2;
      svg += `<line class="lane" x1="${left}" x2="${width - right}" y1="${y}" y2="${y}"/>`;
      for (const run of runs.filter((r) => r.slug === task.slug && r.variant === variant.id)) {
        const v = metric.get(run);
        if (!Number.isFinite(v)) continue;
        const tip = `${variant.label} · ${task.slug} #${run.repeat} · ${metric.format(v)} · ${run.outcome.solved ? "solved" : `failed ${run.outcome.passed ?? "?"}/${run.outcome.expected ?? "?"}`}`;
        svg += `<circle class="dot s${j + 1} ${run.outcome.solved ? "solved" : "unsolved"}" cx="${x(v).toFixed(1)}" cy="${y}" r="4.5" tabindex="0" data-tip="${esc(tip)}"><title>${esc(tip)}</title></circle>`;
      }
    });
  });
  return `${svg}</svg>`;
}

function niceTicks(max) {
  const raw = max / 4;
  const step = [1, 2, 2.5, 5, 10].map((m) => m * 10 ** Math.floor(Math.log10(raw))).find((s) => s >= raw);
  const ticks = [];
  for (let t = 0; t <= max; t += step) ticks.push(t);
  return ticks;
}

function legend(variants) {
  return `<div class="legend">${variants.map((v, j) => `<span><i class="key s${j + 1}"></i>${esc(v.label)}</span>`).join("")}
    <span><i class="key solved-key"></i>solved</span><span><i class="key unsolved-key"></i>not solved</span></div>`;
}

function callList(run) {
  if (!run.trace.calls.length) return "<p class=\"muted\">No tool calls.</p>";
  return `<div class="scroll"><table class="calls"><thead><tr><th>#</th><th>Surface</th><th>Tool</th><th></th><th class="num">Time</th><th>Input</th><th>Answer</th></tr></thead><tbody>
  ${run.trace.calls.map((call, i) => `<tr class="${call.ok ? "" : "bad"}"><td class="num">${i + 1}</td><td>${esc(call.surface)}</td><td><code>${esc(call.name)}</code></td>
    <td>${call.ok ? "" : "<span class=\"pill fail\">failed</span>"}</td><td class="num">${seconds(call.ms / 1000)}</td>
    <td><code class="clip">${esc(call.input)}</code></td><td><code class="clip">${esc(call.output)}</code></td></tr>`).join("")}
  </tbody></table></div>`;
}

export function renderReport({ suite, runs, inventories = {} }) {
  const variants = suite.variants;
  const tasks = suite.tasks;
  const set = sets[suite.set];
  const counts = set?.counts;
  const summaries = variants.map((v) => variantSummary(v, runs));
  const coverage = variantCoverage(inventories, variants, runs, undefined, counts);
  const expected = variants.length * tasks.length * suite.repeats;
  const v = suite.versions;
  const tools = toolTable(variants, runs);

  const summaryRows = [
    ["Tasks solved", (s) => `<strong>${s.solved}</strong> of ${s.runs.length} <span class="muted">${percent(s.solved, s.runs.length)}</span>`],
    ["Checks passed, in the runs graded", (s) => `${s.testsPassed} of ${s.testsExpected} <span class="muted">${percent(s.testsPassed, s.testsExpected)}</span>`],
    ["Tools used", (s) => (coverage[s.variant.id] ? `<strong>${coverage[s.variant.id].toolsUsed}</strong> of ${coverage[s.variant.id].toolCount}` : "–")],
    ["Options used", (s) => (coverage[s.variant.id] ? `<strong>${coverage[s.variant.id].optionsUsed}</strong> of ${coverage[s.variant.id].optionCount}` : "–")],
    ...metrics.map((m) => [`${m.label} <span class="muted">median, ${esc(m.unit)}</span>`,
      (s) => `${m.format(s.medians[m.key])} <span class="muted range">${s.ranges[m.key] ? `${m.format(s.ranges[m.key][0])}–${m.format(s.ranges[m.key][1])}` : ""}</span>`]),
    ["Read pharo.AGENTS.md", (s) => `${s.guideRead} of ${s.runs.length}`],
    ["Loaded a skill", (s) => `${s.skillsRead} of ${s.runs.length}`],
    ["Ran the tests itself", (s) => `${s.ranTests} of ${s.runs.length}`],
    ["Stopped without solving", (s) => `${s.claimedButFailed} of ${s.runs.length}`],
    ["Left an image the grader could not question", (s) => `${s.notGraded} of ${s.runs.length}`],
    ["Timed out", (s) => `${s.timedOut} of ${s.runs.length}`],
    ["Calls by surface", (s) => Object.entries(s.surfaces).sort((a, b) => b[1].calls - a[1].calls)
      .map(([surface, b]) => `<span class="chip">${esc(surface)} ${b.calls}${b.failed ? ` <em>${b.failed} failed</em>` : ""}</span>`).join(" ") || "–"],
  ];

  const perTask = tasks.map((task) => `<tr><th scope="row">${esc(task.slug)}</th>${summaries.map((s) => {
    const own = s.runs.filter((r) => r.slug === task.slug);
    const solved = own.filter((r) => r.outcome.solved).length;
    const checks = own.length ? `${own.reduce((sum, r) => sum + (r.outcome.passed ?? 0), 0)}/${own.reduce((sum, r) => sum + (r.outcome.expected ?? 0), 0)}` : "–";
    const reached = variantCoverage(inventories, [s.variant], runs, task.slug, counts)[s.variant.id];
    return `<td class="num">${own.length ? `<span class="pill ${solved === own.length ? "ok" : solved ? "part" : "fail"}">${solved}/${own.length}</span>` : "–"}</td>
      <td class="num">${checks}</td><td class="num">${reached && own.length ? `${reached.toolsUsed} · ${reached.optionsUsed}` : "–"}</td>
      <td class="num">${seconds(median(own.map((r) => r.wallMs / 1000)))}</td><td class="num">${compact(median(own.map((r) => r.trace.tokens.processedInput)))}</td>`;
  }).join("")}</tr>`).join("");

  return `<title>Pharo Agent Evals ${esc(suite.id)}</title>
<meta name="claude:viewport-fit-sides" content="cover">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Instrument+Sans:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap">
<style>
/* Layout: one reading column; summary, then per-task charts, tools, every run. */
:root {
  --bg: #f7f8f9; --panel: #ffffff; --ink: #14171a; --ink-2: #4b535c; --ink-3: #7a838d;
  --rule: #dfe3e7; --grid: #e9ecef; --s1: #2a78d6; --s2: #eb6834; --s3: #1baf7a; --s4: #eda100;
  --good: #1d7a46; --good-bg: #e3f3e9; --warn: #9a6200; --warn-bg: #fbf0d9; --bad: #b42d2d; --bad-bg: #fbe5e5;
  --font-text: "Instrument Sans", "Helvetica Neue", Arial, sans-serif;
  --font-data: "JetBrains Mono", ui-monospace, Menlo, monospace;
}
@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) {
  --bg: #121417; --panel: #1a1d21; --ink: #eef0f2; --ink-2: #b4bcc4; --ink-3: #848d97;
  --rule: #2c3238; --grid: #252a30; --s1: #3987e5; --s2: #d95926; --s3: #199e70; --s4: #c98500;
  --good: #6fcf97; --good-bg: #173326; --warn: #e6b450; --warn-bg: #3a2e14; --bad: #f08080; --bad-bg: #3d1d1d; color-scheme: dark; } }
:root[data-theme="dark"] {
  --bg: #121417; --panel: #1a1d21; --ink: #eef0f2; --ink-2: #b4bcc4; --ink-3: #848d97;
  --rule: #2c3238; --grid: #252a30; --s1: #3987e5; --s2: #d95926; --s3: #199e70; --s4: #c98500;
  --good: #6fcf97; --good-bg: #173326; --warn: #e6b450; --warn-bg: #3a2e14; --bad: #f08080; --bad-bg: #3d1d1d; color-scheme: dark; }
body { background: var(--bg); color: var(--ink); font: 15px/1.5 var(--font-text);
  padding-left: max(16px, env(safe-area-inset-left, 0px)); padding-right: max(16px, env(safe-area-inset-right, 0px)); padding-block: 32px 64px; }
main { max-width: 980px; margin: 0 auto; display: grid; gap: 40px; }
header { display: grid; gap: 10px; }
h1 { font-size: 30px; line-height: 1.15; margin: 0; letter-spacing: -0.01em; text-wrap: balance; }
h2 { font-size: 19px; margin: 0 0 4px; text-wrap: balance; }
h3 { font-size: 15px; margin: 0; }
p { margin: 0; max-width: 68ch; }
section { display: grid; gap: 14px; min-width: 0; }
.eyebrow { font: 500 12px/1 var(--font-data); text-transform: uppercase; letter-spacing: 0.08em; color: var(--ink-3); }
.muted { color: var(--ink-3); font-weight: 400; }
.setup { display: flex; flex-wrap: wrap; gap: 6px 18px; font: 13px/1.5 var(--font-data); color: var(--ink-2); }
.setup b { color: var(--ink); font-weight: 500; }
.progress { font: 13px var(--font-data); color: var(--warn); }
.scroll { overflow-x: auto; min-width: 0; }
table { border-collapse: collapse; width: 100%; font-variant-numeric: tabular-nums; }
th, td { text-align: left; padding: 7px 10px; border-bottom: 1px solid var(--rule); vertical-align: top; }
thead th { font: 500 12px var(--font-data); color: var(--ink-3); text-transform: uppercase; letter-spacing: 0.05em; }
tbody th { font-weight: 500; }
.num { text-align: right; white-space: nowrap; }
.compare td { font-variant-numeric: tabular-nums; }
.compare td, .compare th { padding-block: 9px; }
.range { font-size: 12.5px; margin-left: 4px; }
.head-key { display: inline-flex; align-items: center; gap: 8px; }
.key { display: inline-block; width: 10px; height: 10px; border-radius: 50%; }
.key.s1 { background: var(--s1); } .key.s2 { background: var(--s2); } .key.s3 { background: var(--s3); } .key.s4 { background: var(--s4); }
.solved-key { background: var(--ink-2); } .unsolved-key { border: 2px solid var(--ink-2); width: 6px; height: 6px; }
.legend { display: flex; flex-wrap: wrap; gap: 6px 18px; font-size: 13px; color: var(--ink-2); }
.legend span { display: inline-flex; align-items: center; gap: 6px; }
.charts { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 440px), 1fr)); gap: 18px; }
figure { margin: 0; background: var(--panel); border: 1px solid var(--rule); border-radius: 8px; padding: 14px 14px 6px; display: grid; gap: 8px; min-width: 0; }
figcaption { font-weight: 600; font-size: 14px; }
figcaption span { font-weight: 400; color: var(--ink-3); }
svg { width: 100%; height: auto; display: block; overflow: visible; }
svg .grid { stroke: var(--grid); stroke-width: 1; }
svg .lane { stroke: var(--rule); stroke-width: 1; stroke-dasharray: 1 3; }
svg .tick { fill: var(--ink-3); font: 10.5px var(--font-data); }
svg .rowlabel { fill: var(--ink-2); font: 12px var(--font-text); }
svg .dot { stroke-width: 2; cursor: default; }
svg .dot.s1 { stroke: var(--s1); } svg .dot.s2 { stroke: var(--s2); } svg .dot.s3 { stroke: var(--s3); } svg .dot.s4 { stroke: var(--s4); }
svg .dot.s1.solved { fill: var(--s1); } svg .dot.s2.solved { fill: var(--s2); } svg .dot.s3.solved { fill: var(--s3); } svg .dot.s4.solved { fill: var(--s4); }
svg .dot.unsolved { fill: var(--panel); }
svg .dot:hover, svg .dot:focus { stroke-width: 3.5; outline: none; }
.pill, .chip { display: inline-block; font: 500 12px/1.6 var(--font-data); padding: 0 7px; border-radius: 99px; white-space: nowrap; }
.pill.ok { background: var(--good-bg); color: var(--good); }
.pill.part { background: var(--warn-bg); color: var(--warn); }
.pill.fail { background: var(--bad-bg); color: var(--bad); }
.chip { background: var(--grid); color: var(--ink-2); margin: 0 4px 4px 0; }
.chip em { font-style: normal; color: var(--bad); }
.chip b { font-weight: 500; color: var(--ink); }
.chip.used { background: var(--good-bg); color: var(--good); }
.chip.tried { background: var(--warn-bg); color: var(--warn); }
.chip.unused { background: transparent; color: var(--ink-3); border: 1px solid var(--rule); }
.chip.invented { background: var(--bad-bg); color: var(--bad); }
table.coverage td { vertical-align: top; }
tr.group th { font: 500 12px var(--font-data); color: var(--ink-3); text-transform: uppercase; letter-spacing: 0.05em; padding-top: 16px; }
ul.checks { margin: 0; padding-left: 18px; font-size: 13.5px; color: var(--ink-2); }
ul.checks li.bad { color: var(--bad); }
code { font: 12.5px var(--font-data); }
code.clip { display: block; max-width: 34ch; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--ink-2); }
tr.bad td { background: var(--bad-bg); }
details { border-bottom: 1px solid var(--rule); }
details summary { list-style: none; cursor: pointer; padding: 8px 4px; display: grid; grid-template-columns: 1.4fr 0.8fr 0.5fr repeat(5, 0.7fr); gap: 8px; align-items: center; font-variant-numeric: tabular-nums; font-size: 14px; }
details summary::-webkit-details-marker { display: none; }
details summary:hover { background: var(--panel); }
details summary:focus-visible { outline: 2px solid var(--s1); outline-offset: 2px; }
details[open] summary { background: var(--panel); }
details .body { padding: 10px 4px 18px; display: grid; gap: 10px; }
.runs-head { display: grid; grid-template-columns: 1.4fr 0.8fr 0.5fr repeat(5, 0.7fr); gap: 8px; padding: 0 4px 6px; font: 500 12px var(--font-data); color: var(--ink-3); text-transform: uppercase; letter-spacing: 0.05em; border-bottom: 1px solid var(--rule); }
.final { white-space: pre-wrap; font-size: 13.5px; color: var(--ink-2); background: var(--panel); border-left: 3px solid var(--rule); padding: 8px 12px; max-height: 14em; overflow: auto; }
.tooltip { position: fixed; pointer-events: none; background: var(--ink); color: var(--bg); font: 12px/1.4 var(--font-data); padding: 5px 8px; border-radius: 5px; max-width: 320px; z-index: 5; }
@media (max-width: 640px) {
  details summary, .runs-head { grid-template-columns: 1.6fr 1fr 0.7fr 0.9fr; }
  .wide { display: none; }
  h1 { font-size: 24px; }
}
</style>
<main>
<header>
  <div class="eyebrow">pharo-agent-evals · suite ${esc(suite.id)}${set ? ` · ${esc(set.title)}` : ""}</div>
  <h1>${esc(suite.title ?? variants.map((x) => x.label).join(" vs "))}</h1>
  <p>${plural(tasks.length, "task")}, ${plural(suite.repeats, "run")} of each per variant. A run is solved when every hidden check passes once the agent has stopped: grading tests installed only then, and checks on the files it was asked to write. What the agent says does not count.</p>
  <div class="setup">
    <span>model <b>${esc(v.model)}</b> ${esc(v.modelDetails?.parameter_size ?? "")} ${esc(v.modelDetails?.quantization_level ?? "")}${v.modelDigest ? ` <code>${esc(v.modelDigest.slice(0, 12))}</code>` : ""}</span>
    ${v.modelContext ? `<span>context <b>${esc(v.modelContext)}</b></span>` : ""}<span>pharo-agent <b>${esc(v.pharoAgent)}</b></span>${v.plexus ? `<span>PLexus <b>${esc(v.plexus)}</b></span>` : ""}${v.pharoMcp ? `<span>MCP <b>${esc(v.pharoMcp)}</b></span>` : ""}${Object.entries(v.unreleased ?? {}).map(([id, at]) => `<span>unreleased ${esc(id)} <b>${esc(at)}</b></span>`).join("")}${v.opencode ? `<span>OpenCode <b>${esc(versionOf(v.opencode))}</b></span>` : ""}${v.claudeCode ? `<span>Claude Code <b>${esc(versionOf(v.claudeCode))}</b></span>` : ""}${v.codex ? `<span>Codex <b>${esc(versionOf(v.codex))}</b></span>` : ""}
    ${v.ollama ? `<span>Ollama <b>${esc(versionOf(v.ollama))}</b></span>` : ""}${v.modelEffort && v.modelEffort !== "default" ? `<span>effort <b>${esc(v.modelEffort)}</b></span>` : ""}<span>${esc(suite.template)}</span><span>${esc(v.machine)}</span>
    <span>timeout <b>${seconds(suite.timeoutSeconds)}</b></span><span>started <b>${esc(suite.started.slice(0, 16).replace("T", " "))}</b> UTC</span>
  </div>
  ${runs.length < expected ? `<div class="progress">In progress: ${runs.length} of ${expected} runs finished.</div>` : ""}
</header>

<section>
  <h2>Variants</h2>
  ${variants.map((x) => `<p><b>${esc(x.label)}.</b> ${esc(x.description)}</p>`).join("")}
  <div class="scroll"><table class="compare">
    <thead><tr><th></th>${variants.map((x, j) => `<th><span class="head-key"><i class="key s${j + 1}"></i>${esc(x.label)}</span></th>`).join("")}</tr></thead>
    <tbody>${summaryRows.map(([label, cell]) => `<tr><th scope="row">${label}</th>${summaries.map((s) => `<td>${cell(s)}</td>`).join("")}</tr>`).join("")}</tbody>
  </table></div>
  <p class="muted">Input tokens processed adds up what the model read at every step, cached or not: what an API would bill. Peak context is the largest single step. Ranges are the lowest and highest run.</p>
</section>

<section>
  <h2>Per task</h2>
  ${legend(variants)}
  <div class="charts">
    ${metrics.filter((m) => m.chart).map((m) => `<figure><figcaption>${esc(m.label)} <span>${esc(m.unit)}</span></figcaption>${stripChart(m, tasks, variants, runs)}</figure>`).join("")}
  </div>
  <div class="scroll"><table>
    <thead><tr><th>Task</th>${variants.map((x, j) => `<th class="num" colspan="5"><span class="head-key"><i class="key s${j + 1}"></i>${esc(x.label)}</span></th>`).join("")}</tr>
    <tr><th></th>${variants.map(() => "<th class=\"num\">solved</th><th class=\"num\">checks</th><th class=\"num\">tools · options</th><th class=\"num\">time</th><th class=\"num\">tokens in</th>").join("")}</tr></thead>
    <tbody>${perTask}</tbody>
  </table></div>
</section>

${coverageSection(variants, coverage, set)}

<section>
  <h2>Tools used</h2>
  <p>Every call, by the surface it went through: <code>cli</code> is <code>plexus image</code> in the shell, <code>mcp</code> is a Pharo tool, <code>host</code> is the agent host's own tools.</p>
  <div class="scroll"><table>
    <thead><tr><th>Surface</th><th>Tool</th>${variants.map((x, j) => `<th class="num"><span class="head-key"><i class="key s${j + 1}"></i>calls</span></th><th class="num">failed</th><th class="num">median time</th><th class="num">avg answer</th>`).join("")}</tr></thead>
    <tbody>${tools.map((row) => `<tr><td>${esc(row.surface)}</td><td><code>${esc(row.name)}</code></td>${variants.map((x) => {
      const cell = row.byVariant[x.id];
      if (!cell) return "<td class=\"num muted\">–</td><td></td><td></td><td></td>";
      return `<td class="num">${cell.calls}</td><td class="num">${cell.failed ? `<span class="pill fail">${cell.failed}</span>` : "<span class=\"muted\">0</span>"}</td>
        <td class="num">${seconds(median(cell.ms) / 1000)}</td><td class="num">${compact(cell.chars / cell.calls)} ch</td>`;
    }).join("")}</tr>`).join("")}</tbody>
  </table></div>
</section>

<section>
  <h2>Every run</h2>
  <div>
    <div class="runs-head"><span>Task</span><span>Variant</span><span>#</span><span>Checks</span><span class="wide">Time</span><span class="wide">Tokens in</span><span class="wide">Steps</span><span>Calls</span></div>
    ${runs.map((run) => {
      const j = variants.findIndex((x) => x.id === run.variant);
      const o = run.outcome;
      return `<details><summary><span>${esc(run.slug)}</span><span class="head-key"><i class="key s${j + 1}"></i>${esc(variants[j]?.label ?? run.variant)}</span><span class="muted">${run.repeat}</span>
        <span><span class="pill ${o.solved ? "ok" : o.passed ? "part" : "fail"}">${o.passed ?? "?"}/${o.expected ?? "?"}</span></span>
        <span class="wide">${seconds(run.wallMs / 1000)}${run.timedOut ? " <span class=\"pill fail\">timeout</span>" : ""}</span><span class="wide">${compact(run.trace.tokens.processedInput)}</span>
        <span class="wide">${run.trace.steps}</span><span>${run.trace.callCount}${run.trace.failedCalls ? ` <span class="muted">(${run.trace.failedCalls} failed)</span>` : ""}</span></summary>
        <div class="body">
          <div class="setup"><span>peak context <b>${compact(run.trace.tokens.peakContext)}</b></span><span>output <b>${compact(run.trace.tokens.output)}</b></span>
            <span>in tools <b>${seconds(run.trace.toolMs / 1000)}</b></span><span>guide read <b>${run.trace.guideRead ? "yes" : "no"}</b></span>${run.trace.skillsRead?.length ? `<span>skills <b>${esc(run.trace.skillsRead.join(", "))}</b></span>` : ""}
            <span>ran tests <b>${run.trace.agentRanTests ? "yes" : "no"}</b></span><span>files left <b>${run.projectChanges?.length ?? 0}</b></span>
            ${run.disruption ? `<span>disrupted <b>${run.disruption.fired ? `after ${esc(run.disruption.after)}, at ${seconds(run.disruption.atMs / 1000)}` : "never"}</b>${run.disruption.error ? ` <em>${esc(run.disruption.error)}</em>` : ""}</span>` : ""}
            ${run.coverage ? `<span>tools used <b>${run.coverage.toolsUsed}</b> of ${run.coverage.toolCount}</span><span>options used <b>${run.coverage.optionsUsed}</b> of ${run.coverage.optionCount}</span>` : ""}</div>
          ${run.coverage ? `<p>${Object.entries(run.coverage.tools).map(([name, tool]) => `<span class="chip">${esc(name)}${tool.used.length ? ` <b>${esc(tool.used.join(" "))}</b>` : ""}${tool.ok < tool.calls ? ` <em>${tool.calls - tool.ok} failed</em>` : ""}</span>`).join(" ")}</p>` : ""}
          ${o.checks?.length ? `<ul class="checks">${o.checks.map((c) => `<li class="${c.ok ? "" : "bad"}">${c.ok ? "passed" : "failed"}: ${esc(c.name)}</li>`).join("")}</ul>` : ""}
          ${o.error ? `<p class="final">${esc(o.error)}</p>` : ""}
          ${!o.solved && o.detail ? `<p class="final">${esc(o.detail)}</p>` : ""}
          ${callList(run)}
          <h3>The agent's last words</h3>
          <div class="final">${esc(run.trace.finalText || "(none)")}</div>
        </div></details>`;
    }).join("")}
  </div>
</section>
</main>
<div class="tooltip" hidden></div>
<script>
const tip = document.querySelector(".tooltip");
function show(dot, x, y) { tip.textContent = dot.dataset.tip; tip.hidden = false;
  tip.style.left = Math.min(x + 12, innerWidth - tip.offsetWidth - 8) + "px"; tip.style.top = (y + 14) + "px"; }
document.querySelectorAll("svg .dot").forEach((dot) => {
  dot.querySelector("title")?.remove();
  dot.addEventListener("pointermove", (e) => show(dot, e.clientX, e.clientY));
  dot.addEventListener("pointerleave", () => { tip.hidden = true; });
  dot.addEventListener("focus", () => { const r = dot.getBoundingClientRect(); show(dot, r.right, r.bottom); });
  dot.addEventListener("blur", () => { tip.hidden = true; });
});
</script>
`;
}

export function writeReport(suiteDir) {
  const html = renderReport(loadSuite(suiteDir));
  const file = path.join(suiteDir, "report.html");
  // A standalone file opened from disk needs its own skeleton; the Artifact publish adds one too.
  fs.writeFileSync(file, `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"></head><body>\n${html}</body></html>\n`);
  // The same page without the skeleton, as an Artifact publish expects it.
  fs.writeFileSync(path.join(suiteDir, "page.html"), html);
  return file;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  console.log(writeReport(path.resolve(process.argv[2])));
}
