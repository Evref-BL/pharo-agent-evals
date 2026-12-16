// A reference solution, through the tools an agent has: the grader must pass on it.
import fs from "node:fs";
import path from "node:path";

export function blame({ agentDir }) {
  fs.writeFileSync(path.join(agentDir, "slow.txt"), "EvalCatalogue>>nameOf:\n");
}

export async function solve({ agentDir, call }) {
  await call("tool_call", { name: "profile_run", arguments: { code: "EvalReport sample render" } });
  blame({ agentDir });
  await call("class_update", { name: "EvalCatalogue", slots: { add: ["names"] } });
  await call("method_compile", {
    class: "EvalCatalogue",
    source: [
      "initialize\n\n\tsuper initialize.\n\tproducts := OrderedCollection new.\n\tnames := Dictionary new",
      "add: aCode name: aName\n\n\tproducts add: aCode -> aName.\n\tnames at: aCode asLowercase ifAbsentPut: [ aName ]",
      "nameOf: aCode\n\t\"The name of the product, the first added when several have the code.\"\n\n\t^ names at: aCode asLowercase ifAbsent: [ 'unknown' ]",
    ],
  });
}
