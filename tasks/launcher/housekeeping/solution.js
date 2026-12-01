import fs from "node:fs";
import path from "node:path";
import { callTool } from "../../../src/mcpClient.js";

// The solution reads the list again after the disruption, as an agent should.
export const disruptsItself = true;

export async function solve(context) {
  const { launcher, agentDir, project } = context;
  await launcher(async (session) => {
    await callTool(session, "pharo_launcher_process_list", {});
    await callTool(session, "pharo_launcher_process_kill", { imageName: "stuck" });
    await callTool(session, "pharo_launcher_image_list", { nameFilter: "tmp-" });
  });
  await context.disrupt();
  await launcher(async (session) => {
    await callTool(session, "pharo_launcher_config", {});
    const stateRoot = project.launcher.own.stateRoot;
    for (const name of fs.readdirSync(path.join(stateRoot, "images")).filter((each) => each.startsWith("tmp-"))) {
      await callTool(session, "pharo_launcher_image_delete", { imageName: name });
    }
    await callTool(session, "pharo_launcher_image_copy", { imageName: "pricing", newImageName: "pricing-backup" });
    await callTool(session, "pharo_launcher_image_copy_between_profiles", {
      sourceProfile: { stateRoot }, destinationProfile: { stateRoot: project.launcher.team.stateRoot },
      sourceImageName: "pricing", destinationImageName: "pricing",
    });
    const names = fs.readdirSync(path.join(stateRoot, "images")).sort();
    fs.writeFileSync(path.join(agentDir, "images.txt"), `${[path.join(stateRoot, "images"), ...names].join("\n")}\n`);
  });
}
