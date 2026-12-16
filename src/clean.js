// Deletes the work directory's projects and images, and the checkouts tasks
// made. PLexus's bases and VMs stay: the next image is made from them.
//
//   node src/clean.js [--work <dir>]
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { defaultWork, useWorkDirectory } from "./exec.js";
import { deleteImages, imagesIn } from "./images.js";

const { values: options } = parseArgs({ options: { work: { type: "string", default: defaultWork } } });
const work = useWorkDirectory(options.work);

await deleteImages(imagesIn());
for (const name of ["projects", "checkouts"]) fs.rmSync(path.join(work, name), { recursive: true, force: true });
console.log(`deleted the projects and images of ${work}`);
