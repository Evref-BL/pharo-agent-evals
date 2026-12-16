// A reference solution, through the tools an agent has: the grader must pass on it.
export async function solve({ call }) {
  const tool = (name, args) => call("tool_call", { name, arguments: args });
  await tool("class_update", { name: "EvalRect", newName: "EvalRectangle" });
  // The class named is where the slot goes, not where it comes from.
  await tool("class_update", { name: "EvalShape", slots: { pullUp: ["colour"] } });
  await tool("class_update", { name: "EvalShape", slots: { rename: { colour: "color" } } });
  await tool("method_update", { class: "EvalShape", selector: "calcArea", newSelector: "area" });
  await tool("method_update", { class: "EvalCanvas", selector: "draw:at:", newSelector: "at:draw:" });
  for (const [className, selectors] of [["EvalCircle", ["radius", "radius:"]], ["EvalRectangle", ["width", "height"]], ["EvalCanvas", ["drawn"]]]) {
    for (const selector of selectors) await tool("method_update", { class: className, selector, protocol: "accessing" });
  }
  await tool("class_update", { name: "EvalCanvas", tag: "Rendering" });
  await call("method_remove", { class: "EvalShape", selector: "legacyFrom:", side: "class" });
  await call("class_remove", { name: "EvalLegacyShape" });
}
