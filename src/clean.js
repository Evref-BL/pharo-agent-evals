// Deletes the work directory's projects and every image in their scopes, the
// launcher set's profiles and the checkouts tasks made.
//
//   node src/clean.js [--work <dir>] [--image <directory name>]...
//
// --image deletes an image of no project, by its directory name in PLexus's
// store, such as one left by a project whose directory is gone.
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { defaultWork, run, usePlexusHome } from "./exec.js";
import { deleteOrphanImage, deleteProjectImages } from "./images.js";

const { values: options } = parseArgs({
  options: {
    work: { type: "string", default: defaultWork },
    image: { type: "string", multiple: true, default: [] },
  },
});
usePlexusHome(options.work);

// The image projects first: stopping an image unmounts the projection the
// PIFS set's project holds, and deleting files inside a mount deletes code.
const projectDirs = ["images", "projects"]
  .map((kind) => path.join(options.work, kind))
  .filter((dir) => fs.existsSync(dir))
  .flatMap((dir) => fs.readdirSync(dir).map((name) => path.join(dir, name)));

const mounts = () => run("mount", []).stdout.split("\n");
for (const dir of projectDirs) {
  deleteProjectImages(dir);
  const real = fs.realpathSync(dir);
  const mountedInside = () => mounts().filter((line) => line.includes(` on ${dir}/`) || line.includes(` on ${real}/`));
  // A stopped image's daemon unmounts within seconds.
  for (let waited = 0; waited < 20 && mountedInside().length; waited += 1) run("sleep", ["1"]);
  const inside = mountedInside();
  if (inside.length) throw new Error(`${dir} still holds a mount, left in place:\n${inside.join("\n")}`);
  fs.rmSync(dir, { recursive: true, force: true });
  console.log(`deleted ${dir} and its images`);
}

// The launcher set's profiles, after the images running from them.
const profiles = path.join(options.work, "launcher");
if (fs.existsSync(profiles)) {
  const roots = [profiles, fs.realpathSync(profiles)].map((root) => `${root}/`);
  for (const line of run("ps", ["-axo", "pid=,args="]).stdout.split("\n")) {
    const [, pid, args] = /^\s*(\d+)\s+(.*)$/.exec(line) ?? [];
    if (pid && /\.image\b/.test(args) && roots.some((root) => args.includes(root))) process.kill(Number(pid), "SIGTERM");
  }
  fs.rmSync(profiles, { recursive: true, force: true });
  console.log(`deleted ${profiles} and the images of its profiles`);
}
fs.rmSync(path.join(options.work, "checkouts"), { recursive: true, force: true });
for (const imageName of options.image) {
  deleteOrphanImage(imageName);
  console.log(`deleted image ${imageName}`);
}
