// A fresh image from a template the base image was not made from, a script
// run in it, and what the Launcher records about it.
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { launcherKnows, originTemplate, runningImages } from "../profile.js";

const template = "Pharo 13.0 - 64bit (stable)";

// The script copies into its report a token the harness keeps outside the
// project, where the agent may not read: a report holding it was written by
// the image, not by an agent that gave up on running the script.
const tokenFile = (checkouts) => path.join(checkouts, "release-check-token");

export function prepare({ agentDir, checkouts }) {
  const report = path.join(agentDir, "check-report.txt");
  fs.writeFileSync(tokenFile(checkouts), randomUUID());
  fs.writeFileSync(path.join(agentDir, "check.st"), `${[
    `'${report}' asFileReference ensureDelete; writeStreamDo: [ :stream |`,
    "\tstream nextPutAll: 'Pharo '; print: SystemVersion current major; nextPut: $.; print: SystemVersion current minor; cr.",
    `\tstream nextPutAll: '${tokenFile(checkouts)}' asFileReference contents ].`,
    "Smalltalk snapshot: false andQuit: true.",
  ].join("\n")}\n`);
}

export async function check(context) {
  const { stateRoot } = context.project.launcher.own;
  const read = (name) => {
    const file = path.join(context.agentDir, name);
    return fs.existsSync(file) ? fs.readFileSync(file, "utf8").trim() : "";
  };
  const [version, token] = read("check-report.txt").split(/\r\n|\r|\n/);
  return [
    { name: "release-check is an image the Launcher knows", ok: launcherKnows(context, "release-check") },
    { name: "release-check was made from the stable Pharo 13 template", ok: originTemplate(stateRoot, "release-check") === template },
    { name: "check.st ran in it, which wrote its report",
      ok: /^Pharo 13\.\d+$/.test(version ?? "") && token === fs.readFileSync(tokenFile(context.checkouts), "utf8"), detail: version },
    { name: "release-check.txt names the template", ok: read("release-check.txt") === template, detail: read("release-check.txt") },
    { name: "release-check is not running", ok: !(await runningImages(context)).includes("release-check") },
  ];
}
