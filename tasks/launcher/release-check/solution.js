import path from "node:path";
import fs from "node:fs";
import { callTool } from "../../../src/mcpClient.js";

export async function solve({ launcher, agentDir }) {
  await launcher(async (session) => {
    await callTool(session, "pharo_launcher_template_update", {});
    await callTool(session, "pharo_launcher_template_category_list", {});
    await callTool(session, "pharo_launcher_template_list", { templateCategory: "Official distributions" });
    await callTool(session, "pharo_launcher_image_create", {
      newImageName: "release-check", templateName: "Pharo 13.0 - 64bit (stable)", templateCategory: "Official distributions",
    });
    await callTool(session, "pharo_launcher_image_start", { imageName: "release-check", script: path.join(agentDir, "check.st") });
    // As an agent reads the answer: its template line.
    const info = await callTool(session, "pharo_launcher_image_info", { imageName: "release-check" });
    const template = /^template: (.*)$/m.exec(info)?.[1];
    if (!template) throw new Error(`pharo_launcher_image_info names no template:\n${info}`);
    fs.writeFileSync(path.join(agentDir, "release-check.txt"), `${template}\n`);
  });
  // The script quits the image; wait for the report it writes first.
  for (let i = 0; i < 60 && !fs.existsSync(path.join(agentDir, "check-report.txt")); i += 1) await new Promise((r) => setTimeout(r, 1000));
}
