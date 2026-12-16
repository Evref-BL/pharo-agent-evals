// Deletes the work directory's projects and images, and the checkouts tasks
// made. PLexus's bases and VMs stay: the next image is made from them.
//
//   node src/clean.js [--work <dir>]
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { defaultWork, run, useWorkDirectory } from "./exec.js";
import { deleteImages, imagesIn } from "./images.js";

const { values: options } = parseArgs({ options: { work: { type: "string", default: defaultWork } } });
const work = useWorkDirectory(options.work);

// The images first: stopping one unmounts the projection the PIFS set's
// project holds, and deleting files inside a mount deletes code.
await deleteImages(imagesIn());

const projects = path.join(work, "projects");
if (fs.existsSync(projects)) {
  const real = fs.realpathSync(projects);
  const mountedInside = () => run("mount", []).stdout.split("\n").filter((line) => line.includes(` on ${projects}/`) || line.includes(` on ${real}/`));
  // A stopped image's daemon unmounts within seconds.
  for (let waited = 0; waited < 20 && mountedInside().length; waited += 1) run("sleep", ["1"]);
  const inside = mountedInside();
  if (inside.length) throw new Error(`${projects} still holds a mount, left in place:\n${inside.join("\n")}`);
}
for (const name of ["projects", "checkouts", "state"]) fs.rmSync(path.join(work, name), { recursive: true, force: true });
console.log(`deleted the projects and images of ${work}`);
