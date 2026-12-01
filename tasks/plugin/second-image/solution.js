import fs from "node:fs";
import path from "node:path";
import { must } from "../../../src/exec.js";

// Through the plugin's CLI, which reaches the same tools as its server.
export const disruptsItself = true;

export async function solve(context) {
  const { project, call } = context;
  const cli = (...args) => must("pharo-agent", args, { cwd: project.dir, timeout: 15 * 60_000 });
  cli("image", "templates");
  cli("image", "create", "p13", "--template", "Pharo 13.0 - 64bit (stable)", "--category", "Official distributions");
  cli("image", "start", "p13");
  const create = () => {
    call("class_create", { name: "EvalProbe", package: "Eval-Probe" }, { image: "p13" });
    call("method_compile", { class: "EvalProbe", source: "version\n\t^ SystemVersion current version" }, { image: "p13" });
  };
  create();
  await context.disrupt();
  // The image closed: start it again and put the class back.
  cli("image", "start", "p13");
  create();
  const version = call("evaluate", { code: "EvalProbe new version" }, { image: "p13" }).split("\n")[0].replace(/^'|'$/g, "");
  // Saving drops the connection the call came on: the answer is lost, not
  // the save. An older plugin passes the error on (socket hang up), a newer
  // one says that the image closed the connection.
  try {
    call("evaluate", { code: "Smalltalk snapshot: true andQuit: false. 'saved'" }, { image: "p13" });
  } catch (error) {
    if (!/socket hang up|closed the connection before answering/.test(error.message)) throw error;
  }
  fs.writeFileSync(path.join(project.agentDir, "p13-version.txt"), `${version}\n`);
  call("evaluate", { code: "(Smalltalk globals includesKey: #EvalProbe) printString" });
  cli("image", "list");
  cli("image", "stop", "--all");
}
