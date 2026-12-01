import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { exited, resetLauncher, succeeded } from "../src/project.js";
import { imageProcesses, launcherKnows, outsideProfile, runningImages } from "../tasks/launcher/profile.js";

/** The work directory's two launcher profiles, with the image directories named. */
function profiles({ own = [], team = [] } = {}) {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "launcher-"));
  const profile = (name, images) => {
    const stateRoot = path.join(work, "launcher", name);
    for (const image of images) fs.mkdirSync(path.join(stateRoot, "images", image), { recursive: true });
    fs.mkdirSync(stateRoot, { recursive: true });
    return { stateRoot, environment: { PHARO_LAUNCHER_MCP_PROFILE: "isolated", PHARO_LAUNCHER_MCP_STATE_ROOT: stateRoot } };
  };
  return { own: profile("profile", own), team: profile("team", team) };
}

/** A pid no process has any more. */
const gonePid = () => spawnSync("true").pid;

const ok = (data) => ({ ok: true, ...(data === undefined ? {} : { data }), command: { exitCode: 0 } });

/**
 * A library as the launcher's, by profile: its process list, and every call
 * made, deleting an image's directory as the Launcher does when it knows it.
 */
function fakeLibrary(processes, { knows = () => true } = {}) {
  const calls = [];
  const open = (profile) => {
    const record = (name, input) => calls.push({ profile: path.basename(profile.stateRoot), name, ...(input ? { input } : {}) });
    return {
      listProcesses: async () => { record("listProcesses"); return ok(processes); },
      killProcess: async (input) => { record("killProcess", input); return ok(); },
      deleteImage: async (input) => {
        record("deleteImage", input);
        if (!knows(input.imageName)) return { ok: false, diagnostic: `Local image '${input.imageName}' not found.`, command: { exitCode: 1 } };
        fs.rmSync(path.join(profile.stateRoot, "images", input.imageName), { recursive: true });
        return ok();
      },
      updateTemplates: async () => { record("updateTemplates"); return ok(); },
      createImage: async (input) => { record("createImage", input); return ok({}); },
    };
  };
  return { open, calls };
}

test("a reset kills its profiles' processes alone, and deletes every image but the base, without asking", async () => {
  const launcher = profiles({ own: ["base", "pricing", "pricing-hand-copy"], team: ["pricing"] });
  const stuck = gonePid();
  // As a launcher before 0.5.0 lists them: every Pharo process of the machine.
  const processes = [
    { pid: stuck, imagePath: path.join(launcher.own.stateRoot, "images", "stuck", "stuck.image"), imageName: "stuck" },
    { pid: process.pid, imagePath: "/Users/x/Documents/Pharo/images/LatestMCP/LatestMCP.image", imageName: "LatestMCP" },
  ];
  const { open, calls } = fakeLibrary(processes, { knows: (name) => name !== "pricing-hand-copy" });
  await resetLauncher({ template: "Pharo 14.0 - 64bit (next stable)", launcher }, open);
  assert.deepEqual(calls.filter((call) => call.name === "killProcess"), [{ profile: "profile", name: "killProcess", input: { pid: stuck } }]);
  assert.deepEqual(calls.filter((call) => call.name === "deleteImage").map(({ profile, input }) => [profile, input]), [
    ["profile", { imageName: "pricing", force: true }],
    ["profile", { imageName: "pricing-hand-copy", force: true }],
    ["team", { imageName: "pricing", force: true }],
  ]);
  assert.deepEqual(fs.readdirSync(path.join(launcher.own.stateRoot, "images")), ["base"]);
  assert.deepEqual(fs.readdirSync(path.join(launcher.team.stateRoot, "images")), []);
  assert.ok(!calls.some((call) => call.name === "createImage"));
});

test("a reset makes the base image when it is missing, never started", async () => {
  const launcher = profiles();
  const { open, calls } = fakeLibrary([]);
  await resetLauncher({ template: "Pharo 14.0 - 64bit (next stable)", launcher }, open);
  assert.deepEqual(calls.filter((call) => call.profile === "profile").map((call) => call.name),
    ["listProcesses", "updateTemplates", "createImage"]);
  assert.deepEqual(calls.find((call) => call.name === "createImage").input,
    { newImageName: "base", templateName: "Pharo 14.0 - 64bit (next stable)", noLaunch: true });
});

test("a reset whose process list fails says so, and deletes nothing", async () => {
  const launcher = profiles({ own: ["base", "pricing"] });
  const open = () => ({ listProcesses: async () => ({ ok: false, diagnostic: "ps exited with 1", command: { exitCode: null } }) });
  await assert.rejects(resetLauncher({ template: "x", launcher }, open), /could not list the processes: ps exited with 1/);
  assert.deepEqual(fs.readdirSync(path.join(launcher.own.stateRoot, "images")).sort(), ["base", "pricing"]);
});

test("a kill is waited for, and one that does not take says which pid still runs", async () => {
  let polls = 0;
  await exited([1], { pollMs: 1, isAlive: () => (polls += 1) < 3 });
  assert.equal(polls, 3);
  await assert.rejects(exited([7, 8], { timeoutMs: 5, pollMs: 1, isAlive: (pid) => pid === 8 }), /^Error: pid 8 still runs 0.005 s after being killed$/);
  await exited([gonePid()]);
});

test("a library result that failed says what the Launcher said", () => {
  assert.throws(() => succeeded("copy base to pricing", { ok: false, diagnostic: "Target image name 'pricing' already used." }),
    /^Error: could not copy base to pricing: Target image name 'pricing' already used\.$/);
  assert.throws(() => succeeded("start x", { ok: false, command: { exitCode: 1 } }), /could not start x: the Launcher exited 1/);
  const result = ok([]);
  assert.equal(succeeded("list", result), result);
});

test("every process naming an image is read from ps, and the profile's told apart however its path is spelled", () => {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "launcher-"));
  fs.mkdirSync(path.join(work, "real", "launcher", "profile"), { recursive: true });
  fs.symlinkSync(path.join(work, "real"), path.join(work, "link"));
  const stateRoot = path.join(work, "link", "launcher", "profile");
  const realRoot = fs.realpathSync(stateRoot);
  const table = [
    "  123 /x/vms/130-x64/Pharo.app/Contents/MacOS/Pharo /Users/x/Documents/Pharo/images/MCP debug/MCP debug.image",
    "  456 /usr/local/bin/node /x/pharo-launcher-mcp/dist/index.js",
    `  789 /x/Pharo --headless ${stateRoot}/images/stuck/stuck.image /w/keep-running.st`,
    `  790 /x/Pharo --headless ${realRoot}/images/server/server.image`,
    `  791 /x/Pharo --headless ${realRoot}-2025/images/x/x.image`,
    "  792 vim notes.images",
    "",
  ].join("\n");
  const processes = imageProcesses(table);
  assert.deepEqual(processes.map((each) => each.pid), [123, 789, 790, 791]);
  assert.equal(processes[0].commandLine, "/x/vms/130-x64/Pharo.app/Contents/MacOS/Pharo /Users/x/Documents/Pharo/images/MCP debug/MCP debug.image");
  assert.deepEqual(outsideProfile(processes, stateRoot).map((each) => each.pid), [123, 791]);
});

test("the Launcher knows a directory holding <name>.image and <name>.changes, and no hand copy", () => {
  const launcher = profiles({ own: ["pricing", "pricing-backup", "half"] });
  const images = path.join(launcher.own.stateRoot, "images");
  for (const file of ["pricing/pricing.image", "pricing/pricing.changes", "pricing-backup/pricing.image", "pricing-backup/pricing.changes", "half/half.image"]) {
    fs.writeFileSync(path.join(images, file), "");
  }
  const context = { project: { launcher } };
  assert.equal(launcherKnows(context, "pricing"), true);
  assert.equal(launcherKnows(context, "pricing-backup"), false);
  assert.equal(launcherKnows(context, "half"), false);
  assert.equal(launcherKnows(context, "pricing", "team"), false);
});

test("the running images are the profile's, as the launcher lists them, whatever else it lists", async () => {
  const launcher = profiles();
  const processes = [
    { pid: 1, imagePath: path.join(launcher.own.stateRoot, "images", "server", "server.image"), imageName: "server" },
    { pid: 2, imagePath: path.join(launcher.team.stateRoot, "images", "pricing", "pricing.image"), imageName: "pricing" },
    { pid: 3, imagePath: "/Users/x/.plexus/profiles/images/x/x.image", imageName: "x" },
  ];
  const context = { project: { launcher }, launcherLibrary: () => ({ listProcesses: async () => ok(processes) }) };
  assert.deepEqual(await runningImages(context), ["server"]);
  assert.deepEqual(await runningImages(context, "team"), ["pricing"]);
  const failing = { project: { launcher }, launcherLibrary: () => ({ listProcesses: async () => ({ ok: false, diagnostic: "ps exited with 1" }) }) };
  await assert.rejects(runningImages(failing), /could not list the processes: ps exited with 1/);
});
