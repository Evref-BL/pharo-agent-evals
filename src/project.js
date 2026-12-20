// What a run starts from: a project for the agent, an image, and what the
// variant gives the agent to reach it. Both are made anew before every run,
// so a run never sees what an earlier one left behind.
import fs from "node:fs";
import path from "node:path";
import { binDirectory, must, repoRoot, runEnvironment, st } from "./exec.js";
import { callImage, createImage, deleteImages, imageId, imageNamed, imagesIn } from "./images.js";
import { addServerEntry } from "@evref-bl/pharo-mcp/host-config";
import { hosts as hostFacts } from "@evref-bl/pharo-mcp/hosts";
import { opencodeConfig } from "./variants.js";

export async function installPackage(images, { name, directory }) {
  await callImage(images, "evaluate", {
    // A snapshot's own install never creates its package, so a package
    // holding only extensions would have them filed under the package its
    // name extends: Eval-Todo for Eval-Todo-Legacy. Pharo 12 renamed the
    // organizer's class; `self packageOrganizer` answers it on every Pharo
    // an image runs, since MCP brings the message to Pharo 10 and 11.
    code: `self packageOrganizer ensurePackage: ${st(name)}.\n(TonelReader on: ${st(directory)} asFileReference fileName: ${st(name)}) snapshot install.\n'installed'`,
  });
}

/** A task's Smalltalk with its placeholders filled in, as string-literal contents. */
export function fillIn(code, { agentDir, taskDir, checkouts = "" }) {
  const literal = (value) => String(value).replaceAll("'", "''");
  return code.replaceAll("{{project}}", literal(agentDir)).replaceAll("{{task}}", literal(taskDir))
    .replaceAll("{{checkouts}}", literal(checkouts));
}

const asEval = ["-c", "user.name=eval", "-c", "user.email=eval@localhost"];

/** The agent's project: a Git repository whose one commit holds what `fill` writes, if anything. */
async function makeAgentProject(agentDir, fill, message) {
  fs.rmSync(agentDir, { recursive: true, force: true });
  fs.mkdirSync(agentDir, { recursive: true });
  must("git", ["init", "-q", "-b", "main"], { cwd: agentDir });
  await fill();
  must("git", ["add", "-A"], { cwd: agentDir });
  must("git", [...asEval, "commit", "-q", "--allow-empty", "-m", message], { cwd: agentDir });
}

// Where each host reads a project's servers, and how a server it starts is
// written. A change is said as OpenCode says it: a URL, or a command and its
// environment.
const serverFiles = {
  opencode: {
    file: "opencode.json",
    servers: (config) => config.mcp.servers,
    empty: () => opencodeConfig({ mcp: { servers: {} } }),
    local: (command, environment) => ({ type: "local", command, environment }),
  },
  claude: {
    file: ".mcp.json",
    servers: (config) => config.mcpServers,
    empty: () => ({ mcpServers: {} }),
    local: (command, env) => ({ type: "stdio", command: command[0], args: command.slice(1), env }),
  },
  // TOML, which MCP's installer writes and edits in place.
  codex: {
    file: ".codex/config.toml",
    local: (command, env) => codexServer({ ...hostFacts.codex.local(command), env }),
    entry: ({ url, command, environment }) => codexServer({ ...(url && { url }), ...(command && { command: command[0], args: command.slice(1), env: environment }) }),
  },
};

/**
 * A Codex server's entry as a run needs it. Codex starts a server with an
 * environment of its own, without the homes useWorkDirectory gave PLexus and
 * MCP: the entry names them. Codex asks before a tool that may write, and a
 * run has nobody to ask: the entry approves the server's tools, as Claude
 * Code's runs allow them.
 */
export function codexServer(entry) {
  const homes = { PLEXUS_HOME: process.env.PLEXUS_HOME, XDG_CONFIG_HOME: process.env.XDG_CONFIG_HOME };
  return { ...entry, ...(entry.command && { env: { ...homes, ...entry.env } }), default_tools_approval_mode: "approve" };
}

/** Put the server `name` in a Codex project's config, or change the keys given. */
function editCodex(agentDir, name, entry, replace) {
  const file = path.join(agentDir, serverFiles.codex.file);
  const text = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : undefined;
  const changed = codexConfig(text, name, entry, replace);
  if (changed === text) return;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, changed);
}

/**
 * A Codex config's `text` with the server `name` as `entry` says. A
 * replacement keeps the keys an installer wrote but the transport, such as
 * an `env` of its own: a run would then start PLexus on the user's homes. So
 * the config must list that one server, with each environment value and the
 * approval the entry gives, or it is refused.
 */
export function codexConfig(text, name, entry, replace) {
  const changed = addServerEntry(text, { servers: hostFacts.codex.servers, name, entry, replace }) ?? text;
  const listed = new Set([...changed.matchAll(/^\[mcp_servers\.([\w-]+)/gm)].map(([, server]) => server));
  const missing = [
    ...(listed.size === 1 && listed.has(name) ? [] : [`the one server ${name}, not ${[...listed].join(", ")}`]),
    ...Object.entries({ ...entry.env, default_tools_approval_mode: entry.default_tools_approval_mode })
      .filter(([key, value]) => value !== undefined && !changed.includes(`${key} = ${JSON.stringify(value)}`))
      .map(([key, value]) => `${key} = ${JSON.stringify(value)}`),
  ];
  if (missing.length) throw new Error(`the project's ${serverFiles.codex.file} lacks ${missing.join("; ")}: an installer may have written its own`);
  return changed;
}

/** Change the one server a project's config names, `pharo` as both installers name it. */
function changeServer({ agentDir, host }, change) {
  if (host === "codex") return editCodex(agentDir, "pharo", serverFiles.codex.entry(change), true);
  const { file, servers } = serverFiles[host];
  const config = JSON.parse(fs.readFileSync(path.join(agentDir, file), "utf8"));
  const [server] = Object.values(servers(config));
  Object.assign(server, change);
  fs.writeFileSync(path.join(agentDir, file), `${JSON.stringify(config, null, 2)}\n`);
}

/** Register a server the host starts, under the name given, in a project config of its own. */
function writeServer({ agentDir, host }, name, command, environment) {
  if (host === "codex") return editCodex(agentDir, name, serverFiles.codex.local(command, environment), false);
  const { file, servers, empty, local } = serverFiles[host];
  const config = empty();
  servers(config)[name] = local(command, environment);
  fs.writeFileSync(path.join(agentDir, file), `${JSON.stringify(config, null, 2)}\n`);
}

/**
 * The plugin, as Claude Code loads an installed one: a copy of the
 * package's plugin folder, outside the agent's project, whose server is the
 * PLexus installed here in place of the one npx would fetch.
 */
function copyPlugin(work, command, environment) {
  const pluginDir = path.join(work, "plugin");
  fs.rmSync(pluginDir, { recursive: true, force: true });
  fs.cpSync(path.join(repoRoot, "node_modules", "@evref-bl", "pharo-agent", "plugin"), pluginDir, { recursive: true });
  const file = path.join(pluginDir, ".mcp.json");
  const config = JSON.parse(fs.readFileSync(file, "utf8"));
  const [server] = Object.values(config.mcpServers);
  // Its own arguments from `mcp` on, which say where the project is.
  const at = server.args.indexOf("mcp");
  const args = server.args.slice(at);
  if (at < 0) throw new Error(`the plugin's server runs ${server.command} ${server.args.join(" ")}, not plexus mcp`);
  Object.assign(server, { command: command[0], args, env: environment });
  fs.writeFileSync(file, `${JSON.stringify(config, null, 2)}\n`);
  return pluginDir;
}

/**
 * Make the variant's project and its image, running, with what the variant
 * gives the agent in place for the host: a server registered in the
 * project's config, and the plugin's skills.
 */
export async function prepareProject({ work, variant, template, host = "opencode" }) {
  const agentDir = path.join(work, "projects", variant.id);
  // A scope holds no dash: one ends it in an image's directory name.
  const scope = variant.id.replaceAll("-", "_");
  const project = {
    variant: variant.id, agentDir, template, scope, images: imagesIn(scope),
    checkouts: path.join(work, "checkouts", variant.id),
    standaloneMcp: variant.standaloneMcp, host,
  };
  await deleteImages(project.images);
  await createImage(project.images, imageId, template);
  await project.images.start(imageId);

  if (variant.standaloneMcp) {
    await makeAgentProject(agentDir, async () => {
      must("pharo-mcp", ["install", "--host", host], { cwd: agentDir });
      // OpenCode's code mode puts MCP tools inside its JavaScript execute
      // tool, where a model has to search for them before it can call one.
      await pointAtImage(project, host !== "opencode" || variant.codeMode ? {} : { codemode: false });
    }, "project as pharo-mcp install left it");
    return project;
  }

  // The command of the PLexus installed here, where an install writes npx
  // and the PLexus it pins; the scope is the variant's, where a project's is
  // its directory's.
  const command = [path.join(binDirectory, "plexus"), "mcp", "--project", "."];
  const environment = { PLEXUS_SCOPE: scope };
  await makeAgentProject(agentDir, () => {
    if (variant.plugin && host === "claude") {
      project.pluginDir = copyPlugin(work, command, environment);
    } else if (variant.plugin) {
      must("pharo-agent", ["install", "--host", host], { cwd: agentDir });
      changeServer(project, { command, environment, codemode: false });
    } else {
      writeServer(project, "plexus", command, environment);
      if (host === "opencode") changeServer(project, { codemode: false });
    }
  }, variant.plugin ? (host === "claude" ? "project for the plugin Claude Code loads" : "project as pharo-agent install left it") : "project with plexus mcp registered");
  // As the harness starts it, to read its tools or set a task up.
  project.server = { command: command[0], args: command.slice(1), cwd: agentDir, env: runEnvironment(environment) };
  return project;
}

/**
 * Have the project's config name the server of the image, which takes
 * another port at every start.
 */
async function pointAtImage(project, change = {}) {
  changeServer(project, { url: (await project.images.endpoint(imageId)).url, ...change });
}

/** Set one task up: its packages, the files it puts in the project, and its setup code. */
export async function setUpTask(project, task) {
  for (const source of task.packages) await installPackage(project.images, source);
  fs.rmSync(project.checkouts, { recursive: true, force: true });
  fs.mkdirSync(project.checkouts, { recursive: true });
  const context = taskContext(project, task);
  await task.module.prepare?.(context);
  if (task.setup) {
    const code = fillIn(fs.readFileSync(path.join(task.dir, task.setup), "utf8"), context);
    await callImage(project.images, "evaluate", { code });
  }
  if (!task.restart) return;
  await restartUnsaved(project);
  if (project.standaloneMcp) {
    await pointAtImage(project);
    must("git", [...asEval, "commit", "-q", "--amend", "--no-edit", serverFiles[project.host].file], { cwd: project.agentDir });
  }
}

/**
 * Stop the image without saving it and start it again, as a person who
 * quit without saving would: what setup changed since the image was last
 * saved is gone, and the history Epicea wrote of it stays in the image's
 * history directory.
 */
export async function restartUnsaved(project) {
  await project.images.stop(imageId);
  await project.images.start(imageId);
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
