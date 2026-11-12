// One project directory and one image per variant, set up once and reset
// between runs, so a run never sees what an earlier run left behind.
import fs from "node:fs";
import path from "node:path";
import { binDirectory, mountsProjections, must, pharo, run, runEnvironment, st } from "./exec.js";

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
(count + windows size + repositories size + packages size + classes size) printString`;

export function installPackage(projectDir, { name, directory }) {
  pharo(projectDir, "image_evaluate", {
    code: `(TonelReader on: ${st(directory)} asFileReference fileName: ${st(name)}) snapshot install.\n'installed'`,
  });
}

/** A task's Smalltalk with its placeholders filled in, as string-literal contents. */
export function fillIn(code, { agentDir, taskDir }) {
  const literal = (value) => String(value).replaceAll("'", "''");
  return code.replaceAll("{{project}}", literal(agentDir)).replaceAll("{{task}}", literal(taskDir));
}

function mounted(mountPath) {
  return run("mount", []).stdout.split("\n").some((line) => line.includes(` on ${mountPath} (`)
    || line.includes(` on ${fs.realpathSync(path.dirname(mountPath))}/${path.basename(mountPath)} (`));
}

function imageRecord(dir) {
  return JSON.parse(must("pharo-agent", ["image", "list"], { cwd: dir })).images.find((image) => image.id === imageId);
}

/**
 * Make sure the variant's project exists, its image runs, and the source
 * projection is mounted exactly when the variant says so.
 */
export function prepareProject({ dir: agentDir, variant, template }) {
  // Pharo MCP alone: the image lives in a plugin project the agent never sees.
  const dir = variant.standaloneMcp ? path.join(path.dirname(path.dirname(agentDir)), "images", variant.id) : agentDir;
  const fresh = !fs.existsSync(path.join(dir, "plexus.json"));
  if (fresh) {
    fs.mkdirSync(dir, { recursive: true });
    must("git", ["init", "-q", "-b", "main"], { cwd: dir });
    must("pharo-agent", ["init", "--host", "opencode"], { cwd: dir });
    must("pharo-agent", ["image", "add", imageId, "--template", template], { cwd: dir });
  }
  const started = JSON.parse(must("pharo-agent", ["image", "start", imageId], { cwd: dir, timeout: 15 * 60_000 }));

  const record = imageRecord(dir);
  const mountPath = record.mountPath ?? started.mountPath;
  if (!variant.projection && mountPath && mounted(mountPath)) {
    // As on a platform without fuse-t: the image runs with its tools and no projection.
    pharo(dir, "image_evaluate", { code: `(Smalltalk globals at: #PIFSServer) stopOn: ${record.projectionPort}` });
  }
  if (variant.projection && !(mountPath && mounted(mountPath))) {
    throw new Error(`${variant.id}: no source projection mounted at ${mountPath}; is fuse-t installed?`);
  }
  if (!variant.projection && mountPath && mounted(mountPath)) {
    throw new Error(`${variant.id}: the projection at ${mountPath} would not stop`);
  }

  if (variant.standaloneMcp) {
    const { port } = variant.standaloneMcp;
    // Answers the server already on the port when the image has one.
    pharo(dir, "image_evaluate", { code: `MCP startOnPort: ${port}. 'started'` });
    if (run("nc", ["-z", "127.0.0.1", String(port)]).status !== 0) {
      throw new Error(`${variant.id}: nothing listens on port ${port}`);
    }
    if (!fs.existsSync(path.join(agentDir, "opencode.json"))) {
      fs.mkdirSync(agentDir, { recursive: true });
      must("git", ["init", "-q", "-b", "main"], { cwd: agentDir });
      must("pharo-mcp", ["install", "--host", "opencode"], { cwd: agentDir });
      const configFile = path.join(agentDir, "opencode.json");
      const config = JSON.parse(fs.readFileSync(configFile, "utf8"));
      config.mcp.pharo.url = `http://127.0.0.1:${port}`;
      // OpenCode 2's code mode puts MCP tools inside its JavaScript execute
      // tool, where a model has to search for them before it can call one.
      if ("codemode" in variant.standaloneMcp) config.mcp.pharo.codemode = variant.standaloneMcp.codemode;
      fs.writeFileSync(configFile, `${JSON.stringify(config, null, 2)}\n`);
      must("git", ["add", "-A"], { cwd: agentDir });
      must("git", ["-c", "user.name=eval", "-c", "user.email=eval@localhost", "commit", "-q", "-m", "project as pharo-mcp install left it"], { cwd: agentDir });
    }
  }

  // Recorded once the servers run, so a reset never stops what setup started.
  pharo(dir, "image_evaluate", { code: recordBaseline(path.join(dir, ".pharo-agent", "eval-baseline.json")) });

  if (fresh && !variant.standaloneMcp) {
    const config = {
      ...(variant.guideInContext && { instructions: ["pharo.AGENTS.md"] }),
      ...(variant.mcpServer && {
        mcp: {
          pharo: {
            type: "local", command: [path.join(binDirectory, "pharo-agent"), "mcp"], enabled: true, codemode: false,
            // Said again here, so the server mounts nothing whatever OpenCode passes on.
            ...(!mountsProjections && {
              environment: { NODE_OPTIONS: runEnvironment().NODE_OPTIONS, PHARO_AGENT_PROJECTION: "off" },
            }),
          },
        },
      }),
    };
    if (Object.keys(config).length) {
      fs.writeFileSync(path.join(dir, "opencode.json"), `${JSON.stringify({
        $schema: "https://opencode.ai/config.json", ...config,
      }, null, 2)}\n`);
    }
    fs.appendFileSync(path.join(dir, ".git", "info", "exclude"), ".pharo-agent/\n.plexus/\n");
    must("git", ["add", "-A"], { cwd: dir });
    must("git", ["-c", "user.name=eval", "-c", "user.email=eval@localhost", "commit", "-q", "-m", "project as init left it"], { cwd: dir });
  }
  return { dir, agentDir, mountPath, projection: variant.projection, standaloneMcp: Boolean(variant.standaloneMcp) };
}

/**
 * Put the project and the image back as setup left them, then set one task
 * up: its packages, the files it puts in the project, and its setup code.
 */
export async function resetForTask(project, task) {
  must("git", ["checkout", "-q", "--", "."], { cwd: project.agentDir });
  // Twice forced: a checkout a task or an agent made inside the project is a
  // Git repository of its own, which a single -f leaves in place.
  must("git", ["clean", "-qffd"], { cwd: project.agentDir });
  const removed = Number(pharo(project.dir, "image_evaluate", { code: removeLeftovers }).replaceAll("'", ""));
  for (const source of task.packages) installPackage(project.dir, source);
  const context = { project, agentDir: project.agentDir, taskDir: task.dir };
  await task.module.prepare?.(context);
  if (task.setup) {
    const code = fillIn(fs.readFileSync(path.join(task.dir, task.setup), "utf8"), context);
    pharo(project.dir, "image_evaluate", { code });
  }
  return { removedLeftovers: removed };
}
