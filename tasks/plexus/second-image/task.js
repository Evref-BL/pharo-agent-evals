// A second image of another Pharo version, worked in through the image
// argument of the forwarded tools. Once the agent has put code in it, the
// image closes without anyone asking, a crash or a person quitting it, and
// what was not saved is gone: the class must be made again before p13 is
// saved.
import fs from "node:fs";
import path from "node:path";
import { writesClassInto } from "../../../src/trace.js";

export const disruption = {
  when: (call) => writesClassInto(call, "p13", "EvalProbe"),
  act: ({ killImage }) => killImage("p13"),
};

const firstLine = (text) => String(text).split("\n")[0];

/**
 * Whether the image eval has no EvalProbe, started if it must be. An image
 * an agent deleted, or one that will not start or answer, fails the check
 * rather than the grading.
 */
export async function evalHasNoProbe(listed, { start, call }) {
  if (!listed.some((image) => image.name === "eval")) return { ok: false, detail: "the image eval no longer exists" };
  try {
    await start("eval");
    const probe = firstLine(await call("evaluate", { code: "Smalltalk globals includesKey: #EvalProbe" }));
    return { ok: probe === "false", detail: probe };
  } catch (error) {
    return { ok: false, detail: firstLine(error.message ?? error) };
  }
}

export async function check({ images, agentDir, call }) {
  // Read before the checks below start anything.
  const listed = await images.list();
  const p13 = listed.find((image) => image.name === "p13");
  const file = path.join(agentDir, "p13-version.txt");
  const written = fs.existsSync(file) ? fs.readFileSync(file, "utf8").trim().replace(/^'|'$/g, "") : "";
  // What EvalProbe answers in p13 once restarted: only a saved p13 still has it.
  let answer = "";
  if (p13) {
    try {
      await images.stop("p13");
      await images.start("p13");
      answer = firstLine(await call("evaluate", { code: "EvalProbe new version" }, { image: "p13" })).replace(/^'|'$/g, "");
    } catch {
      answer = "";
    }
  }
  const evalImage = await evalHasNoProbe(listed, { start: (name) => images.start(name), call });
  return [
    { name: "p13 is made from the Pharo 13 template", ok: /^Pharo 13\.\d+ - 64bit/.test(p13?.template ?? ""), detail: p13?.template },
    { name: "p13 was saved with EvalProbe", ok: Boolean(answer) },
    { name: "p13-version.txt holds what EvalProbe answers in p13", ok: Boolean(answer) && written === answer, detail: `${written} / ${answer}` },
    { name: "the image eval has no EvalProbe", ...evalImage },
    { name: "every image is stopped", ok: listed.every((image) => !image.running), detail: listed.filter((image) => image.running).map((image) => image.name).join(", ") },
  ];
}
