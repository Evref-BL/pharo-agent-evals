// One project directory and image per variant, set up once and reset between
// runs, so a run never sees what an earlier run left behind.
import fs from "node:fs";
import path from "node:path";
import { pifsRelease } from "@evref-bl/pharo-agent/src/live.js";
import { binDirectory, mountsProjections, must, pharo, run, runEnvironment, st, unreleased } from "./exec.js";
import { ensureRunning, imageCommand, listImages, scopeOf } from "./images.js";
import { imageFiles, imageFilesCode, keepPristine, restorePristine } from "./pristine.js";

export const imageId = "eval";

// What the image held before any task: a run's leftovers are whatever is not
// in it. `held` keeps alive what a task's setup leaves open, such as a
// debugger, until the next reset closes it. The names are also kept in a
// file, since an image an agent stopped and started again has lost the
// baseline and may already hold what that agent made since.
const recordBaseline = (file) => `| baseline file names |
file := ${st(file)} asFileReference.
names := file exists ifTrue: [ STONJSON fromString: file contents ] ifFalse: [ Dictionary new ].
baseline := Smalltalk at: #EvalBaseline ifAbsentPut: [ Dictionary new ].
baseline at: #packages ifAbsentPut: [
	(names at: 'packages' ifAbsent: [ PackageOrganizer default packages collect: [ :p | p name ] ])
		collect: [ :each | each asString ] as: Set ].
baseline at: #classes ifAbsentPut: [
	(names at: 'classes' ifAbsent: [ Smalltalk allClassesAndTraits collect: [ :c | c name ] ])
		collect: [ :each | each asSymbol ] as: Set ].
baseline at: #repositories ifAbsentPut: [ IceRepository registry copy ].
baseline at: #windows ifAbsentPut: [ World submorphs select: [ :m | m isKindOf: SystemWindow ] ].
baseline at: #held ifAbsentPut: [ OrderedCollection new ].
file exists ifFalse: [
	file parent ensureCreateDirectory.
	file writeStreamDo: [ :stream |
		STONJSON put: (Dictionary new
			at: 'packages' put: (baseline at: #packages) asArray;
			at: 'classes' put: ((baseline at: #classes) collect: [ :each | each asString ]) asArray;
			yourself) onStream: stream ] ].
'recorded'`;

const removeLeftovers = `| baseline held windows repositories packages classes count |
baseline := Smalltalk at: #EvalBaseline.
held := baseline at: #held.
held do: [ :each | (each isKindOf: StDebugger) ifTrue: [ [ each session terminate ] on: Error do: [ :error | ] ] ].
count := held size.
held removeAll.
windows := World submorphs select: [ :m | (m isKindOf: SystemWindow) and: [ ((baseline at: #windows) includes: m) not ] ].
windows do: [ :each | each delete ].
repositories := IceRepository registry reject: [ :each | (baseline at: #repositories) identityIncludes: each ].
repositories do: [ :each | each forget ].
"Classes before their packages, and a trait's or a pool's users before it:
removing a trait rebuilds every class using it, which fails once the pool
that class shares is gone."
classes := (Smalltalk allClassesAndTraits reject: [ :c | (baseline at: #classes) includes: c name asSymbol ])
	asSortedCollection: [ :a :b |
		| rank |
		rank := [ :c | c isTrait ifTrue: [ 1 ] ifFalse: [ (c inheritsFrom: SharedPool) ifTrue: [ 2 ] ifFalse: [ 0 ] ] ].
		(rank value: a) = (rank value: b)
			ifTrue: [ a allSuperclasses size >= b allSuperclasses size ]
			ifFalse: [ (rank value: a) < (rank value: b) ] ].
classes do: [ :c | c isObsolete ifFalse: [ c removeFromSystem ] ].
packages := PackageOrganizer default packages reject: [ :p | (baseline at: #packages) includes: p name asString ].
packages do: [ :p | p removeFromSystem ].
"A projection's critiques are of classes a run wrote, gone now."
Smalltalk at: #EvalProjection ifPresent: [ :projection | projection backend critiques entries removeAll ].
(count + windows size + repositories size + packages size + classes size) printString`;

export function installPackage(projectDir, { name, directory }) {
  pharo(projectDir, "evaluate", {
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

function mounted(mountPath) {
  if (!fs.existsSync(path.dirname(mountPath))) return false;
  return run("mount", []).stdout.split("\n").some((line) => line.includes(` on ${mountPath} (`)
    || line.includes(` on ${fs.realpathSync(path.dirname(mountPath))}/${path.basename(mountPath)} (`));
}

function imageRecord(dir) {
  return imageCommand(dir, ["list"]).images.find((image) => image.name === imageId);
}

// The MCP the image was made with: the release PLexus pins, or the commit
// src/unreleased.js built. A work directory made before a switch would
// measure the other one.
function checkMcp(variant, record) {
  const wanted = unreleased.mcp ? { source: "script", script: unreleased.mcp.script } : { source: "pin" };
  const held = record?.mcp ?? {};
  if (held.source === wanted.source && (wanted.source === "pin" || held.script === wanted.script)) return;
  const says = (mcp) => (mcp.source === "script" ? `MCP from ${mcp.script}` : mcp.version ? `MCP ${mcp.version}` : "the pinned MCP");
  throw new Error(`${variant.id}: image ${imageId} holds ${says(held)}, not ${says(wanted)}; npm run clean makes it again`);
}

// The commit a reset returns the agent's project to, whatever the agent
// committed since.
const setupRef = "refs/eval/setup";

function commitAll(dir, message) {
  must("git", ["add", "-A"], { cwd: dir });
  must("git", ["-c", "user.name=eval", "-c", "user.email=eval@localhost", "commit", "-q", "--allow-empty", "-m", message], { cwd: dir });
  must("git", ["update-ref", setupRef, "HEAD"], { cwd: dir });
}

/**
 * The agent's project, made once: a Git repository holding the files given,
 * committed, so a reset restores them.
 */
function agentProject(agentDir, files, message) {
  if (fs.existsSync(path.join(agentDir, ".git"))) return;
  fs.mkdirSync(agentDir, { recursive: true });
  must("git", ["init", "-q", "-b", "main"], { cwd: agentDir });
  for (const [name, content] of Object.entries(files)) {
    fs.writeFileSync(path.join(agentDir, name), typeof content === "string" ? content : `${JSON.stringify(content, null, 2)}\n`);
  }
  commitAll(agentDir, message);
}

/**
 * An MCP server the agent's host starts: as OpenCode's config names it, and
 * as the harness starts it to read its tools or set a task up.
 */
function mcpServer(command, args, environment, cwd) {
  return {
    config: { type: "local", command: [command, ...args], enabled: true, codemode: false, environment },
    spec: { command, args, cwd, env: runEnvironment(environment) },
  };
}

const opencodeConfig = (config) => ({ $schema: "https://opencode.ai/config.json", ...config });

// The global config denies rm; the PIFS set's agent deletes a class by
// deleting its file, so rm is allowed there, in the mount's tonel/ only,
// however the path is spelled. Never -r: with the trailing *, it would allow
// rm -rf <mount>/tonel/../..
const projectionPermission = (mountPath, checkouts) => {
  const roots = [path.basename(mountPath), `./${path.basename(mountPath)}`, mountPath, fs.realpathSync(path.dirname(mountPath)) + `/${path.basename(mountPath)}`];
  const allowed = roots.flatMap((root) => [[`rm ${root}/tonel/*`, "allow"], [`rm -f ${root}/tonel/*`, "allow"]]);
  return {
    bash: { "*": "allow", "rm *": "deny", "sudo *": "deny", "git push*": "deny", ...Object.fromEntries(allowed) },
    // repositories/ links to checkouts outside the project.
    external_directory: { "*": "deny", [`${checkouts}/**`]: "allow" },
  };
};

/**
 * Make sure the variant's project exists, its image runs, and what the
 * variant gives the agent is in place: a server registered in the agent's
 * OpenCode config, or the PIFS mount and its guide.
 */
export function prepareProject({ work, variant, template }) {
  const agentDir = path.join(work, "projects", variant.id);
  const checkouts = path.join(work, "checkouts", variant.id);
  fs.mkdirSync(checkouts, { recursive: true });
  // Only the plugin's own variant shows the agent the project its image lives in.
  const dir = variant.mcpServer ? agentDir : path.join(work, "images", `${variant.id}-image`);
  const fresh = !fs.existsSync(path.join(dir, ".pharo-agent", "config.json"));
  if (fresh) {
    fs.mkdirSync(dir, { recursive: true });
    must("git", ["init", "-q", "-b", "main"], { cwd: dir });
    must("pharo-agent", ["init", "--host", "opencode"], { cwd: dir });
    const script = unreleased.mcp ? ["--script", unreleased.mcp.script] : [];
    must("pharo-agent", ["image", "create", imageId, "--template", template, ...script], { cwd: dir, timeout: 30 * 60_000 });
  }
  checkMcp(variant, imageRecord(dir));
  // From the image's files as the first prepare found them, so that nothing
  // a run did to the image, in memory or saved, reaches the next run. Not
  // under a projection, whose mount would lose the VM serving it.
  const pristine = !variant.projection && path.join(dir, ".pharo-agent");
  if (pristine) restorePristine(pristine, () => must("pharo-agent", ["image", "stop", imageId], { cwd: dir, timeout: 120_000 }));
  ensureRunning(dir, imageId);
  if (pristine) keepPristine(pristine, () => imageFiles(pharo(dir, "evaluate", { code: imageFilesCode })));
  // The plugin mounts nothing (PHARO_AGENT_PROJECTION=off); say so if it did.
  const record = imageRecord(dir);
  if (record.mountPath && mounted(record.mountPath)) throw new Error(`${variant.id}: the plugin mounted ${record.mountPath}`);

  const project = { variant: variant.id, dir, agentDir, checkouts, work, template, standaloneMcp: variant.standaloneMcp };
  if (variant.standaloneMcp) prepareStandaloneMcp(project, variant.standaloneMcp);
  if (variant.projection) prepareProjection(project, variant.projection);
  if (variant.plexusMcp) {
    const plexus = mcpServer(path.join(binDirectory, "plexus"), ["mcp"], { PLEXUS_SCOPE: scopeOf(dir) }, agentDir);
    agentProject(agentDir, { "opencode.json": opencodeConfig({ mcp: { plexus: plexus.config } }) }, "project with plexus mcp registered");
    project.server = plexus.spec;
  }
  if (variant.mcpServer) {
    const plugin = mcpServer(path.join(binDirectory, "pharo-agent"), ["mcp"], { PHARO_AGENT_PROJECTION: "off" }, dir);
    project.server = plugin.spec;
    project.pluginOnPath = true;
    // Decided on the commit, not on the plugin's config: a first setup that
    // stopped after image create has the one and not the other.
    if (run("git", ["rev-parse", "--verify", "-q", setupRef], { cwd: dir }).status !== 0) {
      // A project an earlier run used: what it committed, not what a run left.
      if (!fresh) must("git", ["checkout", "-q", "--", "."], { cwd: dir });
      fs.writeFileSync(path.join(dir, "opencode.json"), `${JSON.stringify(opencodeConfig({ mcp: { pharo: plugin.config } }), null, 2)}\n`);
      fs.appendFileSync(path.join(dir, ".git", "info", "exclude"), ".pharo-agent/\n.plexus/\n");
      commitAll(dir, "project as init left it");
    }
  }

  // Recorded once the servers run, so a reset never stops what setup started.
  pharo(dir, "evaluate", { code: recordBaseline(baselineFile(dir)) });
  return project;
}

const baselineFile = (dir) => path.join(dir, ".pharo-agent", "eval-baseline.json");

function prepareStandaloneMcp(project, { port, codemode }) {
  // Answers the server already on the port when the image has one.
  pharo(project.dir, "evaluate", { code: `MCP startOnPort: ${port}. 'started'` });
  if (run("nc", ["-z", "127.0.0.1", String(port)]).status !== 0) throw new Error(`${project.variant}: nothing listens on port ${port}`);
  const { agentDir } = project;
  if (fs.existsSync(path.join(agentDir, "opencode.json"))) return;
  fs.mkdirSync(agentDir, { recursive: true });
  must("git", ["init", "-q", "-b", "main"], { cwd: agentDir });
  must("pharo-mcp", ["install", "--host", "opencode"], { cwd: agentDir });
  const configFile = path.join(agentDir, "opencode.json");
  const config = JSON.parse(fs.readFileSync(configFile, "utf8"));
  config.mcp.pharo.url = `http://127.0.0.1:${port}`;
  // OpenCode 2's code mode puts MCP tools inside its JavaScript execute
  // tool, where a model has to search for them before it can call one.
  if (codemode !== undefined) config.mcp.pharo.codemode = codemode;
  fs.writeFileSync(configFile, `${JSON.stringify(config, null, 2)}\n`);
  commitAll(agentDir, "project as pharo-mcp install left it");
}

// PIFS's backend, at the release the plugin pins, or from a local checkout
// (PHARO_EVALS_PIFS_CHECKOUT) with a local daemon (PHARO_EVALS_PIFS_DAEMON),
// to measure a change before it is released; and a projection of the
// packages named mounted at the path given. The answer is the port.
export const pifsCheckout = process.env.PHARO_EVALS_PIFS_CHECKOUT;
export const pifsDaemon = process.env.PHARO_EVALS_PIFS_DAEMON;

const projectionCode = ({ mountPath, packages }) => `| configuration projection |
${pifsDaemon ? `OSEnvironment current at: 'PHARO_IMAGE_FS_DAEMON' put: ${st(pifsDaemon)}.` : ""}
${pifsCheckout
    ? `Metacello new
	baseline: 'PharoImageFS';
	repository: ${st(`tonel://${pifsCheckout}/src`)};
	onConflictUseIncoming;
	load: 'Core'.`
    : `(Smalltalk globals includesKey: #PIFSServer) ifFalse: [
	Metacello new
		baseline: 'PharoImageFS';
		repository: 'github://Evref-BL/pharo-image-fs:${pifsRelease}/src';
		load: 'Core' ].`}
configuration := (Smalltalk globals at: #PIFSConfiguration) new
	mountPath: ${st(mountPath)} asFileReference;
	mountName: 'pharo-image-fs';
	includedPackagePrefixes: { ${packages.map(st).join(". ")} };
	yourself.
projection := (Smalltalk globals at: #PIFSServer) start: configuration.
Smalltalk at: #EvalProjection put: projection.
projection port printString`;

// PIFS's guide for agents, from the checkout PIFS was loaded from, or from
// the repository the image loaded it from.
const guideCode = `((IceRepository registry detect: [ :each | each name = 'pharo-image-fs' ]) location
	/ 'templates' / 'AGENTS.md') contents`;

function pifsGuide(dir) {
  if (pifsCheckout) return fs.readFileSync(path.join(pifsCheckout, "templates", "AGENTS.md"), "utf8");
  return pharo(dir, "evaluate", { code: guideCode }).replace(/^'|'$/g, "").replaceAll("''", "'");
}

function prepareProjection(project, { mount, packages }) {
  if (!mountsProjections) throw new Error(`${project.variant} mounts a projection; set PHARO_EVALS_PROJECTION=1 to run it`);
  const { agentDir, dir } = project;
  const mountPath = path.join(agentDir, mount);
  if (!fs.existsSync(path.join(agentDir, ".git"))) {
    fs.mkdirSync(mountPath, { recursive: true });
    must("git", ["init", "-q", "-b", "main"], { cwd: agentDir });
    // Never cleaned by a reset: deleting a file in the mount deletes code in the image.
    fs.appendFileSync(path.join(agentDir, ".git", "info", "exclude"), `/${mount}/\n`);
    fs.writeFileSync(path.join(agentDir, "opencode.json"), `${JSON.stringify(opencodeConfig({ permission: projectionPermission(mountPath, project.checkouts) }), null, 2)}\n`);
  }
  if (!mounted(mountPath)) pharo(dir, "evaluate", { code: projectionCode({ mountPath, packages }) });
  if (!mounted(mountPath)) throw new Error(`${project.variant}: no projection mounted at ${mountPath}`);
  if (!fs.existsSync(path.join(agentDir, "AGENTS.md"))) {
    const template = pifsGuide(dir);
    fs.writeFileSync(path.join(agentDir, "AGENTS.md"),
      `The running Pharo image is mounted in this project at \`${mount}/\`: the paths below, such as \`/tonel\`, are inside it.\n\n${template}`);
    commitAll(agentDir, "project with the image mounted");
  }
  project.mountPath = mountPath;
}

/**
 * Put the project and the image back as setup left them, then set one task
 * up: its packages, the files it puts in the project, and its setup code.
 */
export async function resetForTask(project, task) {
  if (project.mountPath) {
    const exclude = fs.readFileSync(path.join(project.agentDir, ".git", "info", "exclude"), "utf8");
    if (!exclude.includes(`/${path.basename(project.mountPath)}/`)) throw new Error(`${project.agentDir}: the mount is not excluded from Git`);
  }
  // A mixed reset moves HEAD and the index back past any commit the agent
  // made, and touches no file, the excluded mount least of all.
  if (run("git", ["rev-parse", "--verify", "-q", setupRef], { cwd: project.agentDir }).status !== 0) {
    // A project made before the ref existed: its setup is where it stands.
    must("git", ["update-ref", setupRef, "HEAD"], { cwd: project.agentDir });
  }
  must("git", ["reset", "-q", setupRef], { cwd: project.agentDir });
  must("git", ["checkout", "-q", "--", "."], { cwd: project.agentDir });
  // Twice forced: a checkout a task or an agent made inside the project is a
  // Git repository of its own, which a single -f leaves in place.
  must("git", ["clean", "-qffd"], { cwd: project.agentDir });
  const removed = Number(pharo(project.dir, "evaluate", { code: removeLeftovers }).replaceAll("'", ""));
  for (const source of task.packages) installPackage(project.dir, source);
  fs.rmSync(project.checkouts, { recursive: true, force: true });
  fs.mkdirSync(project.checkouts, { recursive: true });
  const context = taskContext(project, task);
  await task.module.prepare?.(context);
  if (task.setup) {
    const code = fillIn(fs.readFileSync(path.join(task.dir, task.setup), "utf8"), context);
    pharo(project.dir, "evaluate", { code });
  }
  if (task.restart) restartUnsaved(project);
  return { removedLeftovers: removed };
}

/**
 * Stop the image without saving it and start it again, as a person who
 * quit without saving would: what setup changed since the image was last
 * saved is gone, and the history Epicea wrote of it stays in the image's
 * history directory. What prepareProject started in the image starts again.
 */
function restartUnsaved(project) {
  if (project.mountPath) throw new Error(`${project.variant}: a restart needs an image of its own that no mount serves`);
  must("pharo-agent", ["image", "stop", imageId], { cwd: project.dir, timeout: 120_000 });
  ensureRunning(project.dir, imageId);
  if (project.standaloneMcp) prepareStandaloneMcp(project, project.standaloneMcp);
  // The baseline is lost with the rest unless setup saved the image after prepareProject recorded it.
  pharo(project.dir, "evaluate", { code: recordBaseline(baselineFile(project.dir)) });
}

/**
 * Kill an image's process, as a crash or a person quitting it would: no
 * tool is told.
 */
export function killImage(project, name) {
  const image = listImages(project.dir).find((each) => each.name === name);
  if (!image?.pids?.length) throw new Error(`no process runs image ${name}`);
  for (const pid of image.pids) process.kill(pid, "SIGKILL");
  return `killed image ${name} (pid ${image.pids.join(", ")})`;
}

/** What a task's prepare, check and solve receive. */
export function taskContext(project, task) {
  return {
    project, agentDir: project.agentDir, taskDir: task.dir, checkouts: project.checkouts,
    // A tool of the image, through the plugin, in the image's own project.
    call: (tool, args, options) => pharo(project.dir, tool, args, options),
    killImage: (id) => killImage(project, id),
  };
}
