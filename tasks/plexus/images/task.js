// A project with three images besides the default one: scratch made and
// stopped, old made and running, spike not made yet. Once the agent has put
// code in spike, spike closes without anyone asking.
import fs from "node:fs";
import path from "node:path";
import { must, run } from "../../../src/exec.js";
import { listImages, scopeOf } from "../../../src/images.js";
import { resultText, withStdioServer } from "../../../src/mcpClient.js";

const template = "Pharo 14.0 - 64bit (next stable)";
const plexus = (dir, ...args) => JSON.parse(must("plexus", [...args, "--scope", scopeOf(dir)], { cwd: dir, timeout: 15 * 60_000 }));
const imagesOf = (dir) => Object.fromEntries(listImages(dir).map((image) => [image.name, image]));

// A marker left in scratch's directory is gone once scratch is made again.
const marker = (image) => path.join(path.dirname(image.path), "eval-made-before-the-run");
const defaultPidFile = ({ checkouts }) => path.join(checkouts, "default-pid");

export function prepare({ project, checkouts }) {
  const { dir } = project;
  const before = imagesOf(dir);
  for (const name of ["spike", "scratch", "old"].filter((each) => before[each])) {
    plexus(dir, "image", "stop", name);
    plexus(dir, "image", "delete", name);
  }
  plexus(dir, "image", "create", "scratch", "--template", template);
  plexus(dir, "image", "create", "old", "--template", template);
  plexus(dir, "image", "start", "old");
  const images = imagesOf(dir);
  fs.writeFileSync(marker(images.scratch), "");
  fs.writeFileSync(defaultPidFile({ checkouts }), String(images.eval.pids[0]));
}

export const disruption = {
  when: (call) => call.surface === "mcp" && /^(class_create|method_compile)$/.test(call.name) && call.args?.image === "spike",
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
      // An image made from PLexus's pin may predate MCP's rename of image_evaluate.
      const tool = (await session.listTools()).some((each) => each.name === "evaluate") ? "evaluate" : "image_evaluate";
      const result = await session.call(tool, { image, code }).catch((error) => ({ content: [{ text: error.message }] }));
      found.push(resultText(result).split("\n")[0]);
    }
    return found;
  });
}

export async function check({ project, agentDir, checkouts }) {
  const { dir } = project;
  const images = imagesOf(dir);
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
