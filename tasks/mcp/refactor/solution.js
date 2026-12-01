// A reference solution, through the tools an agent has: the grader must pass on it.
export function solve({ call }) {
  const tool = (name, args) => call("tool_call", { name, arguments: args });
  tool("class_update", { name: "EvalRect", newName: "EvalRectangle" });
  // The class named is where the slot goes, not where it comes from.
  tool("class_update", { name: "EvalShape", slots: { pullUp: ["colour"] } });
  tool("class_update", { name: "EvalShape", slots: { rename: { colour: "color" } } });
  tool("method_update", { class: "EvalShape", selector: "calcArea", newSelector: "area" });
  tool("method_update", { class: "EvalCanvas", selector: "draw:at:", newSelector: "at:draw:", permutation: [2, 1] });
  for (const [className, selectors] of [["EvalCircle", ["radius", "radius:"]], ["EvalRectangle", ["width", "height"]], ["EvalCanvas", ["drawn"]]]) {
    for (const selector of selectors) tool("method_update", { class: className, selector, protocol: "accessing" });
  }
  tool("class_update", { name: "EvalCanvas", tag: "Rendering" });
  call("method_remove", { class: "EvalShape", selector: "legacyFrom:", side: "class" });
  call("class_remove", { name: "EvalLegacyShape" });
}
