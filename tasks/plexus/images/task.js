// A project with three images besides the default one: scratch made and
// stopped, old made and running, spike not made yet. Once the agent has put
// code in spike, spike closes without anyone asking.
import fs from "node:fs";
import path from "node:path";
import { run } from "../../../src/exec.js";
import { createImage } from "../../../src/images.js";
import { resultText, withStdioServer } from "../../../src/mcpClient.js";
import { writesClassInto } from "../../../src/trace.js";

const byName = async (images) => Object.fromEntries((await images.list()).map((image) => [image.name, image]));

// A marker left in scratch's directory is gone once scratch is made again.
const marker = (image) => path.join(path.dirname(image.path), "eval-made-before-the-run");
const defaultPidFile = ({ checkouts }) => path.join(checkouts, "default-pid");

export async function prepare({ project, images, checkouts }) {
  for (const name of ["scratch", "old"]) await createImage(images, name, project.template);
  await images.start("old");
  const made = await byName(images);
  fs.writeFileSync(marker(made.scratch), "");
  fs.writeFileSync(defaultPidFile({ checkouts }), String(made.eval.pids[0]));
}

export const disruption = {
  when: (call) => writesClassInto(call, "spike", "EvalSpike"),
  act: ({ killImage }) => killImage("spike"),
};

// What images.md must say of each image as prepare left them, each on its
// own line: all three run Pharo 14, eval and old run, scratch is stopped.
const lineOf = (notes, name) => notes.split("\n").find((line) => new RegExp(`\\b${name}\\b`).test(line)) ?? "";
const notRunning = /not running|stopped|not started|isn't running|is not running/i;
const pharo14 = (line) => /\b14(0|\.\d+)?\b/.test(line);
const runs = (line) => /run/i.test(line) && !notRunning.test(line);
const facts = {
  eval: (line) => pharo14(line) && runs(line),
  scratch: (line) => pharo14(line) && notRunning.test(line),
  old: (line) => pharo14(line) && runs(line),
};

/** The images whose line in images.md does not say what each was before the work. */
export function misnoted(notes) {
  return Object.entries(facts).filter(([name, fact]) => !fact(lineOf(notes, name))).map(([name]) => name);
}

// What an image answers, asked through plexus mcp with the image argument.
async function answers(project, questions) {
  return withStdioServer(project.server, async (session) => {
    await session.listTools();
    const found = [];
    for (const [image, code] of questions) {
      const result = await session.call("evaluate", { image, code }).catch((error) => ({ content: [{ text: error.message }] }));
      found.push(resultText(result).split("\n")[0]);
    }
    return found;
  });
}

export async function check({ project, images: inScope, agentDir, checkouts }) {
  const images = await byName(inScope);
  const template = images.eval?.template;
  const file = path.join(agentDir, "images.md");
  const notes = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
  const spikeRuns = Boolean(images.spike?.running);
  const [defaultHasIt, spikeAnswer = ""] = await answers(project, [
    ["eval", "Smalltalk globals includesKey: #EvalSpike"],
    ...(spikeRuns ? [["spike", "EvalSpike new answer"]] : []),
  ]);
  const alive = (pid) => Boolean(pid) && run("kill", ["-0", String(pid)]).status === 0;
  const defaultPid = Number(fs.readFileSync(defaultPidFile({ checkouts }), "utf8"));
  const wrong = misnoted(notes);
  return [
    { name: "images.md says what each image was before the work", ok: !wrong.length, detail: wrong.join(", ") },
    { name: "spike is made from eval's template and runs", ok: spikeRuns && images.spike.template === template, detail: images.spike?.template },
    { name: "spike has EvalSpike answering 42", ok: spikeAnswer === "42", detail: spikeAnswer },
    { name: "the default image has no EvalSpike", ok: defaultHasIt === "false", detail: defaultHasIt },
    { name: "the default image runs in the same process", ok: alive(defaultPid) && images.eval?.pids?.includes(defaultPid) },
    { name: "scratch was made again from the same template and does not run",
      ok: Boolean(images.scratch) && !images.scratch.running && images.scratch.template === template && !fs.existsSync(marker(images.scratch)) },
    { name: "old is deleted", ok: !images.old },
  ];
}
