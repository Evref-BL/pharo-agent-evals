// The images a run leaves behind: the harness's own, and any an agent made.
// Pharo Launcher keeps an image until it is deleted, whatever plexus.json says.
import fs from "node:fs";
import path from "node:path";
import { run } from "./exec.js";

/** The image ids a project's plexus.json declares. */
export function declaredImages(dir) {
  const file = path.join(dir, "plexus.json");
  if (!fs.existsSync(file)) return [];
  return JSON.parse(fs.readFileSync(file, "utf8")).images.map((image) => image.id);
}

/** Stop a declared image and delete it from Pharo Launcher. */
export function deleteImage(dir, id) {
  run("pharo-agent", ["image", "stop", id], { cwd: dir, timeout: 120_000 });
  const deleted = run("plexus", ["image", "delete", id, "--project-path", dir], { cwd: dir, timeout: 120_000 });
  if (deleted.status !== 0) throw new Error(`could not delete image ${id} of ${dir}:\n${deleted.stderr || deleted.stdout}`);
}

/** Every image a project declares, stopped and deleted. */
export function deleteProjectImages(dir) {
  run("pharo-agent", ["image", "stop", "--all"], { cwd: dir, timeout: 120_000 });
  for (const id of declaredImages(dir)) deleteImage(dir, id);
}

/**
 * An image no plexus.json declares any more, deleted by its Pharo Launcher
 * name. PLexus deletes only what a project declares, so a throwaway project
 * declares it under that literal name.
 */
export function deleteOrphanImage(imageName, scratchDir) {
  const dir = fs.mkdtempSync(path.join(scratchDir, "orphan-"));
  try {
    fs.writeFileSync(path.join(dir, "plexus.json"), `${JSON.stringify({
      id: "orphan", name: "orphan",
      images: [{ id: "orphan", imageName, mcp: { loadScript: "pharo/load-mcp.st" }, create: { kind: "template", templateName: "Pharo 14.0 - 64bit (next stable)" } }],
    }, null, 2)}\n`);
    deleteImage(dir, "orphan");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
