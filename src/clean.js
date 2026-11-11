// Deletes the work directory's projects and every image they declared.
//
//   node src/clean.js [--work <dir>] [--image <launcher name>]...
//
// --image deletes an image no project declares any more, by its Pharo
// Launcher name, such as one an agent made before the harness removed those.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import { deleteOrphanImage, deleteProjectImages } from "./images.js";

const { values: options } = parseArgs({
  options: {
    work: { type: "string", default: process.env.PHARO_EVALS_WORK ?? path.join(os.tmpdir(), "pharo-agent-evals") },
    image: { type: "string", multiple: true, default: [] },
  },
});

const projectDirs = ["projects", "images"]
  .map((kind) => path.join(options.work, kind))
  .filter((dir) => fs.existsSync(dir))
  .flatMap((dir) => fs.readdirSync(dir).map((name) => path.join(dir, name)));

for (const dir of projectDirs) {
  deleteProjectImages(dir);
  fs.rmSync(dir, { recursive: true, force: true });
  console.log(`deleted ${dir} and its images`);
}
for (const imageName of options.image) {
  fs.mkdirSync(options.work, { recursive: true });
  deleteOrphanImage(imageName, options.work);
  console.log(`deleted image ${imageName}`);
}
