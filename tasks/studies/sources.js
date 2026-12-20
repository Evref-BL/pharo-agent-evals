// The code the studies' tasks start from: each repository at the commit its
// study's participants loaded. A task's prepare checks them out in the run's
// checkouts directory, where its setup loads them. A mirror kept in the work
// directory spares the network after the first run. Nothing here is copied
// into this repository: not all of these projects have a licence.
import fs from "node:fs";
import path from "node:path";
import { must } from "../../src/exec.js";

// The object-centric breakpoints study (Pharo-XP-Tools/XPImageGeneration,
// branch exp-ocd) loaded each of these at the head of a branch. These are the
// last commits of each, the ones its later participants had: Lights Out's
// restart button, which a participant needs once the bug is found, came
// in September 2023.
export const repositories = {
  AmmoliteMagenta: { url: "https://github.com/StevenCostiou/AmmoliteMagenta.git", commit: "cd8dd7447adf3058881f24079054b2303c6a64f0" },
  LightsOutGame: { url: "https://github.com/ValentinBourcier/LightsOutGame.git", commit: "e63965466bfa226f979c1f335abffd8428357024" },
  OCDEvalTasks: { url: "https://github.com/Pharo-XP-Tools/OCDEval-Tasks.git", commit: "9b40f2099084ae34a258ec6678cc0c1d7d640f59" },
};

/** Check every repository out at its commit under the run's checkouts directory. */
export function checkOut({ checkouts }) {
  // The checkouts directory is <work>/checkouts/<variant>.
  const cache = path.join(path.dirname(path.dirname(checkouts)), "studies");
  fs.mkdirSync(cache, { recursive: true });
  for (const [name, { url, commit }] of Object.entries(repositories)) {
    const mirror = path.join(cache, `${name}.git`);
    if (!hasCommit(mirror, commit)) fetchMirror(mirror, url);
    const checkout = path.join(checkouts, name);
    must("git", ["clone", "-q", "--no-checkout", mirror, checkout]);
    must("git", ["-C", checkout, "checkout", "-q", "--detach", commit]);
  }
}

/**
 * Bring a mirror up to date, every branch of it, or make it anew: a clone
 * goes to a directory of its own first, so that one cut short leaves no
 * mirror behind.
 */
function fetchMirror(mirror, url) {
  if (fs.existsSync(mirror)) {
    try {
      must("git", ["-C", mirror, "fetch", "-q", "--prune", "origin"]);
      return;
    } catch {
      fs.rmSync(mirror, { recursive: true, force: true });
    }
  }
  const partial = `${mirror}.partial`;
  fs.rmSync(partial, { recursive: true, force: true });
  must("git", ["clone", "-q", "--mirror", url, partial]);
  fs.renameSync(partial, mirror);
}

function hasCommit(mirror, commit) {
  if (!fs.existsSync(mirror)) return false;
  try {
    must("git", ["-C", mirror, "cat-file", "-e", `${commit}^{commit}`]);
    return true;
  } catch {
    return false;
  }
}
