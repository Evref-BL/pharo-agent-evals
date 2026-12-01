// What the launcher tasks share: acting on a profile through
// pharo-launcher-mcp's library, and reading it on disk and in the process
// list, where nothing depends on the component under test.
import fs from "node:fs";
import path from "node:path";
import { must } from "../../src/exec.js";
import { launcherBaseImage, profileImages, profileProcesses, succeeded } from "../../src/project.js";

export { launcherBaseImage, profileImages };

/** The processes of a `ps -axo pid=,args=` table whose command line names a `.image`. */
export function imageProcesses(table) {
  return table.split("\n").flatMap((line) => {
    const [, pid, commandLine] = /^\s*(\d+)\s+(.*)$/.exec(line) ?? [];
    return pid && /\.image\b/.test(commandLine) ? [{ pid: Number(pid), commandLine }] : [];
  });
}

/**
 * The Pharo processes running anywhere on the machine, read here: the
 * launcher sees only its profile's.
 */
export function allProcesses() {
  return imageProcesses(must("ps", ["-axo", "pid=,args="]));
}

/** The processes whose command line names nothing under a profile's state root. */
export function outsideProfile(processes, stateRoot) {
  const roots = [stateRoot, ...(fs.existsSync(stateRoot) ? [fs.realpathSync(stateRoot)] : [])].map((root) => `${root}/`);
  return processes.filter((each) => !roots.some((root) => each.commandLine.includes(root)));
}

/** The names of the images a profile's processes run, as the launcher lists them. */
export async function runningImages({ launcherLibrary, project }, which = "own") {
  const listed = succeeded("list the processes", await launcherLibrary(which).listProcesses());
  return profileProcesses(listed.data ?? [], project.launcher[which].stateRoot).map((each) => each.imageName);
}

/** Copies of the base image under the names given. */
export async function copiesOfBase({ launcherLibrary }, names) {
  const launcher = launcherLibrary();
  for (const name of names) {
    succeeded(`copy ${launcherBaseImage} to ${name}`, await launcher.copyImage({ imageName: launcherBaseImage, newImageName: name }));
  }
}

/**
 * Images started with a script that never ends, so they keep running: a
 * headless image with no script quits as soon as it starts.
 */
export async function startForever({ launcherLibrary, checkouts }, names) {
  const script = path.join(checkouts, "keep-running.st");
  fs.writeFileSync(script, "[ (Delay forSeconds: 3600) wait ] repeat.\n");
  const launcher = launcherLibrary();
  for (const name of names) succeeded(`start ${name}`, await launcher.startImage({ imageName: name, script, detached: true }));
}

/**
 * Whether Pharo Launcher knows an image of a profile, by its own rule: a
 * directory of its images directory holding <name>.image and <name>.changes.
 * A directory copied by hand, its files keeping the old name, is not one.
 */
export function launcherKnows({ project }, name, which = "own") {
  const directory = path.join(project.launcher[which].stateRoot, "images", name);
  return [".image", ".changes"].every((extension) => fs.existsSync(path.join(directory, `${name}${extension}`)));
}

/** The template an image of a profile was made from, as its metadata records it. */
export function originTemplate(stateRoot, name) {
  const file = path.join(stateRoot, "images", name, "meta-inf.ston");
  return fs.existsSync(file) ? (/#name\s*:\s*'([^']*)'/.exec(fs.readFileSync(file, "utf8"))?.[1] ?? "") : "";
}
