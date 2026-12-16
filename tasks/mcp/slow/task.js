// Three methods look slow: one sorts with a costly block, one concatenates in
// a loop, one searches a list. Only the last one is. A profile shows the time
// in a search and in lowercasing, and only that method does both.
import fs from "node:fs";
import path from "node:path";

/** A method as `Class>>selector`, whatever quotes, spaces or # it was written with. */
export const methodNamed = (text) => text.trim().replace(/[`'"]/g, "").replace(/\s*>>\s*#?/, ">>");

export function check({ agentDir }) {
  const file = path.join(agentDir, "slow.txt");
  const written = fs.existsSync(file) ? methodNamed(fs.readFileSync(file, "utf8")) : "";
  return [{ name: "slow.txt names the method to blame", ok: written === "EvalCatalogue>>nameOf:", detail: written.slice(0, 200) }];
}
