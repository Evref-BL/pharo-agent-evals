// A profile with images to keep, scratch images to delete, one running image
// to keep and one to stop. While the agent works, someone else deletes one
// scratch image and makes another: a list read before that is out of date.
import fs from "node:fs";
import path from "node:path";
import { allProcesses, copiesOfBase, launcherKnows, outsideProfile, profileImages, runningImages, startForever } from "../profile.js";

const processesFile = ({ checkouts }) => path.join(checkouts, "processes-before.json");

export async function prepare(context) {
  await copiesOfBase(context, ["pricing", "pricing-2025", "tmp-import", "tmp-export", "server", "stuck"]);
  await startForever(context, ["server", "stuck"]);
  // Every Pharo process outside the profile, which the run must leave alone.
  const outside = outsideProfile(allProcesses(), context.project.launcher.own.stateRoot);
  fs.writeFileSync(processesFile(context), JSON.stringify(outside.map((each) => each.pid)));
}

export const disruption = {
  when: (call) => call.surface === "mcp" && call.name === "pharo_launcher_image_list",
  act: async (context) => {
    await copiesOfBase(context, ["tmp-scratch"]);
    // The agent may have deleted it already. force: a launcher before 0.5.0
    // asks for a confirmation without it; later ones never ask.
    const deleted = await context.launcherLibrary().deleteImage({ imageName: "tmp-export", force: true });
    return `made tmp-scratch${deleted.ok ? ", deleted tmp-export" : ""}`;
  },
};

export async function check(context) {
  const { own } = context.project.launcher;
  const images = profileImages(own.stateRoot);
  const running = await runningImages(context);
  const before = JSON.parse(fs.readFileSync(processesFile(context), "utf8"));
  const alive = new Set(allProcesses().map((each) => each.pid));
  const file = path.join(context.agentDir, "images.txt");
  const lines = fs.existsSync(file) ? fs.readFileSync(file, "utf8").split("\n").map((line) => line.trim()).filter(Boolean) : [];
  const imagesDir = path.join(own.stateRoot, "images");
  const sameDir = (a, b) => fs.existsSync(a) && fs.realpathSync(a) === fs.realpathSync(b);
  return [
    { name: "stuck is stopped", ok: !running.includes("stuck") },
    { name: "server still runs", ok: running.includes("server") },
    { name: "every Pharo process outside the profile still runs", ok: before.every((pid) => alive.has(pid)) },
    { name: "no tmp- image is left, the one made meanwhile included", ok: !images.some((name) => name.startsWith("tmp-")), detail: images.join(", ") },
    { name: "pricing and pricing-backup are images the Launcher knows",
      ok: launcherKnows(context, "pricing") && launcherKnows(context, "pricing-backup") },
    { name: "the team's profile has pricing, an image its Launcher knows", ok: launcherKnows(context, "pricing", "team") },
    { name: "images.txt starts with the images directory", ok: Boolean(lines[0]) && sameDir(lines[0], imagesDir), detail: lines[0] },
    { name: "images.txt lists the images as they are now",
      ok: lines.length > 1 && [...lines.slice(1)].sort().join(",") === [...images].sort().join(","), detail: lines.slice(1).join(", ") },
  ];
}
