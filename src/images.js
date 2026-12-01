// The images a run leaves behind: the harness's own, and any an agent made.
// An image is a directory in PLexus's store until something deletes it.
import fs from "node:fs";
import path from "node:path";
import { must, run } from "./exec.js";

/** The scope a project's images live under, as the plugin's init wrote it. */
export function scopeOf(dir) {
  const file = path.join(dir, ".pharo-agent", "config.json");
  return JSON.parse(fs.readFileSync(file, "utf8")).scope;
}

/**
 * Whether the plugin's image commands take --json, as its usage says. After
 * 0.18.0 they print text, and with --json the JSON they printed before;
 * 0.18.0 prints that JSON with no flag, and refuses --json.
 */
export const takesJson = (usage) => /^\s*pharo-agent image list \[--json\]/m.test(usage);

let jsonFlag;

/** An image command's answer as JSON, from whichever plugin is pinned. */
export function imageCommand(dir, args, options = {}) {
  jsonFlag ??= takesJson(must("pharo-agent", ["image", "list", "--help"])) ? ["--json"] : [];
  return JSON.parse(must("pharo-agent", ["image", ...args, ...jsonFlag], { cwd: dir, ...options }));
}

/** A project's images as PLexus lists them now: name, running, pids, path... */
export function listImages(dir) {
  return imageCommand(dir, ["list"], { timeout: 120_000 }).images;
}

/** Start an image unless a VM already runs it: a start refuses a running image. */
export function ensureRunning(dir, name) {
  const image = listImages(dir).find((each) => each.name === name);
  if (image?.running) return;
  must("pharo-agent", ["image", "start", name], { cwd: dir, timeout: 15 * 60_000 });
}

/** The names of a project's images. */
export function projectImages(dir) {
  if (!fs.existsSync(path.join(dir, ".pharo-agent", "config.json"))) return [];
  return listImages(dir).map((image) => image.name);
}

/**
 * Stop an image and delete it. Through the plugin, so its projection record
 * goes too; whoever started the VM, a stop kills it.
 */
export function deleteImage(dir, name) {
  run("pharo-agent", ["image", "stop", name], { cwd: dir, timeout: 120_000 });
  const deleted = run("pharo-agent", ["image", "delete", name], { cwd: dir, timeout: 120_000 });
  if (deleted.status !== 0) throw new Error(`could not delete image ${name} of ${dir}:\n${deleted.stderr || deleted.stdout}`);
}

/** Every image of a project, stopped and deleted. */
export function deleteProjectImages(dir) {
  for (const name of projectImages(dir)) deleteImage(dir, name);
}

/** An image of no project, by its directory name in PLexus's store. */
export function deleteOrphanImage(diskName) {
  run("plexus", ["image", "stop", diskName], { timeout: 120_000 });
  const deleted = run("plexus", ["image", "delete", diskName], { timeout: 120_000 });
  if (deleted.status !== 0) throw new Error(`could not delete image ${diskName}:\n${deleted.stderr || deleted.stdout}`);
}
