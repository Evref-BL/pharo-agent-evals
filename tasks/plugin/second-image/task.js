// A second image of another Pharo version, worked in through the image
// argument of the forwarded tools. Once the agent has put code in it, the
// image closes without anyone asking, a crash or a person quitting it, and
// what was not saved is gone: the class must be made again before p13 is
// saved.
import fs from "node:fs";
import path from "node:path";
import { ensureRunning, listImages } from "../../../src/images.js";

const template = "Pharo 13.0 - 64bit (stable)";

const inP13 = (call) => call.surface === "mcp" && /^(class_create|method_compile)$/.test(call.name) && call.args?.image === "p13";

export const disruption = {
  when: inP13,
  act: ({ killImage }) => killImage("p13"),
};

const firstLine = (error) => String(error.message ?? error).split("\n")[0];

/**
 * Whether the default image, eval, has no EvalProbe, started if it must be.
 * An image an agent deleted, or one that will not start or answer, fails the
 * check rather than the grading.
 */
export function defaultHasNoProbe(listed, { start, call }) {
  if (!listed.some((image) => image.name === "eval")) return { ok: false, detail: "the default image eval no longer exists" };
  try {
    start("eval");
    const probe = call("evaluate", { code: "Smalltalk globals includesKey: #EvalProbe" });
    return { ok: probe.startsWith("false"), detail: probe.split("\n")[0] };
  } catch (error) {
    return { ok: false, detail: firstLine(error) };
  }
}

export function check({ project, call }) {
  // Read before the checks below start anything.
  const listed = listImages(project.dir);
  const p13 = listed.find((image) => image.name === "p13");
  const file = path.join(project.agentDir, "p13-version.txt");
  const written = fs.existsSync(file) ? fs.readFileSync(file, "utf8").trim().replace(/^'|'$/g, "") : "";
  // What EvalProbe answers in p13 once restarted: only a saved p13 still has it.
  let answer = "";
  if (p13) {
    try {
      ensureRunning(project.dir, "p13");
      answer = call("evaluate", { code: "EvalProbe new version" }, { image: "p13" }).split("\n")[0].replace(/^'|'$/g, "");
    } catch (error) {
      answer = "";
    }
  }
  const defaultImage = defaultHasNoProbe(listed, { start: (name) => ensureRunning(project.dir, name), call });
  return [
    { name: "p13 is made from the stable Pharo 13 template", ok: p13?.template === template, detail: p13?.template },
    { name: "p13 was saved with EvalProbe", ok: Boolean(answer) },
    { name: "p13-version.txt holds what EvalProbe answers in p13", ok: Boolean(answer) && written === answer, detail: `${written} / ${answer}` },
    { name: "the default image has no EvalProbe", ...defaultImage },
    { name: "every image is stopped", ok: listed.every((image) => !image.running), detail: listed.filter((image) => image.running).map((image) => image.name).join(", ") },
  ];
}
