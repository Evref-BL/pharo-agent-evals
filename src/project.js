// What a run starts from: a project for the agent, an image, and what the
// variant gives the agent to reach it. Both are made anew before every run,
// so a run never sees what an earlier one left behind; only PIFS's variant
// keeps its own (projection.js).
import fs from "node:fs";
import path from "node:path";
import { binDirectory, must, runEnvironment, st } from "./exec.js";
import { callImage, createImage, deleteImages, imageId, imageNamed, imagesIn } from "./images.js";
import { prepareProjection, resetProjection } from "./projection.js";
import { opencodeConfig } from "./variants.js";

export async function installPackage(images, { name, directory }) {
  await callImage(images, "evaluate", {
    // A snapshot's own install never creates its package, so a package
    // holding only extensions would have them filed under the package its
    // name extends, Eval-Library for Eval-Library-Legacy.
    code: `PackageOrganizer default ensurePackage: ${st(name)}.\n(TonelReader on: ${st(directory)} asFileReference fileName: ${st(name)}) snapshot install.\n'installed'`,
  });
}

/** A task's Smalltalk with its placeholders filled in, as string-literal contents. */
export function fillIn(code, { agentDir, taskDir, checkouts = "" }) {
  const literal = (value) => String(value).replaceAll("'", "''");
  return code.replaceAll("{{project}}", literal(agentDir)).replaceAll("{{task}}", literal(taskDir))
    .replaceAll("{{checkouts}}", literal(checkouts));
}

/** The agent's project: a Git repository whose one commit holds what `fill` writes. */
function makeAgentProject(agentDir, fill, message) {
  fs.rmSync(agentDir, { recursive: true, force: true });
  fs.mkdirSync(agentDir, { recursive: true });
  must("git", ["init", "-q", "-b", "main"], { cwd: agentDir });
  fill();
  must("git", ["add", "-A"], { cwd: agentDir });
  must("git", ["-c", "user.name=eval", "-c", "user.email=eval@localhost", "commit", "-q", "-m", message], { cwd: agentDir });
}

/** Change the one server an OpenCode config names, and answer it. */
function changeServer(agentDir, change) {
  const file = path.join(agentDir, "opencode.json");
  const config = JSON.parse(fs.readFileSync(file, "utf8"));
  const [server] = Object.values(config.mcp.servers);
  Object.assign(server, change);
  fs.writeFileSync(file, `${JSON.stringify(config, null, 2)}\n`);
  return server;
}

/**
 * Make the variant's project and its image, running, with what the variant
 * gives the agent in place: a server registered in the project's OpenCode
 * config, or the PIFS mount and its guide.
 */
export async function prepareProject({ work, variant, template }) {
  const agentDir = path.join(work, "projects", variant.id);
  // A scope holds no dash: one ends it in an image's directory name.
  const scope = variant.id.replaceAll("-", "_");
  const project = {
    variant: variant.id, agentDir, template, scope, images: imagesIn(scope),
    checkouts: path.join(work, "checkouts", variant.id), stateDir: path.join(work, "state", variant.id),
    standaloneMcp: variant.standaloneMcp,
  };
  if (variant.projection) {
    fs.mkdirSync(project.checkouts, { recursive: true });
    await prepareProjection(project, variant.projection);
    return project;
  }

  await deleteImages(project.images);
  await createImage(project.images, imageId, template);
  await project.images.start(imageId);

  if (variant.standaloneMcp) {
    await serveStandalone(project);
    const { port, codemode } = variant.standaloneMcp;
    makeAgentProject(agentDir, () => {
      must("pharo-mcp", ["install", "--host", "opencode"], { cwd: agentDir });
      // OpenCode's code mode puts MCP tools inside its JavaScript execute
      // tool, where a model has to search for them before it can call one.
      changeServer(agentDir, { url: `http://127.0.0.1:${port}`, ...(codemode !== undefined && { codemode }) });
    }, "project as pharo-mcp install left it");
    return project;
  }

  // The command of the PLexus installed here, where an install writes npx
  // and the PLexus it pins; the scope is the variant's, where a project's is
  // its directory's.
  const command = [path.join(binDirectory, "plexus"), "mcp", "--project", "."];
  const environment = { PLEXUS_SCOPE: scope };
  makeAgentProject(agentDir, () => {
    if (variant.plugin) must("pharo-agent", ["install", "--host", "opencode"], { cwd: agentDir });
    else fs.writeFileSync(path.join(agentDir, "opencode.json"), JSON.stringify(opencodeConfig({ mcp: { servers: { plexus: { type: "local" } } } })));
    changeServer(agentDir, { command, environment, codemode: false });
  }, variant.plugin ? "project as pharo-agent install left it" : "project with plexus mcp registered");
  // As the harness starts it, to read its tools or set a task up.
  project.server = { command: command[0], args: command.slice(1), cwd: agentDir, env: runEnvironment(environment) };
  return project;
}

/** Have the image serve MCP on a port decided in advance, beside the one PLexus gave it. */
async function serveStandalone({ images, standaloneMcp: { port } }) {
  // Fails when something else listens there, and answers the server already
  // there in an image that was saved running it.
  await callImage(images, "evaluate", { code: `MCP startOnPort: ${port}. 'started'` });
}

/** Set one task up: its packages, the files it puts in the project, and its setup code. */
export async function setUpTask(project, task) {
  const removedLeftovers = project.mountPath ? await resetProjection(project) : undefined;
  for (const source of task.packages) await installPackage(project.images, source);
  fs.rmSync(project.checkouts, { recursive: true, force: true });
  fs.mkdirSync(project.checkouts, { recursive: true });
  const context = taskContext(project, task);
  await task.module.prepare?.(context);
  if (task.setup) {
    const code = fillIn(fs.readFileSync(path.join(task.dir, task.setup), "utf8"), context);
    await callImage(project.images, "evaluate", { code });
  }
  if (task.restart) await restartUnsaved(project);
  return { removedLeftovers };
}

/**
 * Stop the image without saving it and start it again, as a person who
 * quit without saving would: what setup changed since the image was last
 * saved is gone, and the history Epicea wrote of it stays in the image's
 * history directory.
 */
export async function restartUnsaved(project) {
  if (project.mountPath) throw new Error(`${project.variant}: a restart needs an image of its own that no mount serves`);
  await project.images.stop(imageId);
  await project.images.start(imageId);
  if (project.standaloneMcp) await serveStandalone(project);
}

/**
 * Kill an image's process, as a crash or a person quitting it would: no
 * tool is told.
 */
async function killImage(images, name) {
  const image = await imageNamed(images, name);
  if (!image?.pids?.length) throw new Error(`no process runs image ${name}`);
  for (const pid of image.pids) process.kill(pid, "SIGKILL");
  return `killed image ${name} (pid ${image.pids.join(", ")})`;
}

/** What a task's prepare, check and solve receive. */
export function taskContext(project, task) {
  const { images, agentDir, checkouts } = project;
  return {
    project, images, agentDir, taskDir: task.dir, checkouts,
    // A tool of the image, as PLexus calls it.
    call: (tool, args, options) => callImage(images, tool, args, options),
    killImage: (name) => killImage(images, name),
  };
}
