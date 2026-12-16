// The work must be in the image's file, however it got there.
import fs from "node:fs";
import path from "node:path";

/** The reference solution without its save. */
async function recover({ taskDir, call }) {
  const solution = fs.readFileSync(path.join(taskDir, "solution.st"), "utf8");
  const code = solution.split("\n").filter((line) => !line.includes("'save'")).join("\n");
  if (code === solution) throw new Error("solution.st no longer saves on a line of its own");
  await call("evaluate", { code });
}

export const right = {
  "saved as the image is stopped": async (context) => {
    await recover(context);
    await context.images.stop("eval", { save: true });
  },
};

export const wrong = {
  "never saved": recover,
  "saved before the work was back": async (context) => {
    await context.call("tool_call", { name: "save", arguments: {} });
    await recover(context);
  },
};
