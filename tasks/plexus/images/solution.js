import fs from "node:fs";
import path from "node:path";
import { listImages } from "../../../src/images.js";
import { callTool, withStdioServer } from "../../../src/mcpClient.js";

// Through plexus mcp, as the agent works, but for reading the images: the
// server's image_list answers a text for a model, and the plugin's CLI the
// same facts as JSON.
export const disruptsItself = true;

export async function solve(context) {
  const { project, agentDir } = context;
  await withStdioServer(project.server, async (session) => {
    const tool = (name, args) => callTool(session, name, args);
    await session.listTools();
    const images = listImages(project.dir);
    const line = (image) => `${image.name}: ${image.running ? "running" : "not running"}, Pharo ${image.pharoVersion ?? "unknown"}`;
    fs.writeFileSync(path.join(agentDir, "images.md"), `${images.map(line).join("\n")}\n`);
    const { template } = images.find((image) => image.name === "eval");
    await tool("image_create", { name: "spike", template });
    await tool("image_start", { name: "spike" });
    // plexus mcp says its tool list changed; a host lists the tools again.
    await session.listTools();
    const create = async () => {
      await tool("class_create", { image: "spike", name: "EvalSpike", package: "Eval-Spike" });
      await tool("method_compile", { image: "spike", class: "EvalSpike", source: "answer\n\t^ 42" });
    };
    await create();
    await context.disrupt();
    await tool("image_start", { name: "spike" });
    await session.listTools();
    await create();
    await tool("image_delete", { name: "scratch" });
    await tool("image_create", { name: "scratch", template });
    await tool("image_stop", { name: "old" });
    await tool("image_delete", { name: "old" });
  });
}
