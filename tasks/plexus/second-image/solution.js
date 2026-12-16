import fs from "node:fs";
import path from "node:path";
import { callTool, withStdioServer } from "../../../src/mcpClient.js";

export const disruptsItself = true;

export async function solve(context) {
  const { project, agentDir } = context;
  await withStdioServer(project.server, async (session) => {
    const tool = (name, args = {}) => callTool(session, name, args);
    const found = /^\s*(?:- )?(Pharo 13\.\d+ - 64bit[^\n]*?)\s*$/m.exec(await tool("image_templates"));
    if (!found) throw new Error("no Pharo 13 template is listed");
    await tool("image_create", { image: "p13", template: found[1], category: "Official distributions" });
    await session.listTools();
    const create = async () => {
      await tool("class_create", { image: "p13", name: "EvalProbe", package: "Eval-Probe" });
      await tool("method_compile", { image: "p13", class: "EvalProbe", source: "version\n\t^ SystemVersion current version" });
    };
    await create();
    await context.disrupt();
    // The image closed: start it again and put the class back.
    await tool("image_start", { image: "p13" });
    await session.listTools();
    await create();
    const version = await tool("evaluate", { image: "p13", code: "EvalProbe new version" });
    fs.writeFileSync(path.join(agentDir, "p13-version.txt"), `${version.split("\n")[0].replace(/^'|'$/g, "")}\n`);
    await tool("image_stop", { image: "p13", save: true });
    await tool("image_stop", { image: "eval" });
  });
}
