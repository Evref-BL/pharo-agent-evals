// One project directory and one image per variant, set up once and reset
// between runs, so a run never sees what an earlier run left behind.
import fs from "node:fs";
import path from "node:path";
import { binDirectory, must, pharo, run, st } from "./exec.js";

export const imageId = "eval";

const exercismLoad = `Metacello new
	baseline: 'Exercism';
	repository: 'github://exercism/pharo-smalltalk:245d5611d7454e59f379083ac52b16ca9e8946f5/dev/src';
	onConflictUseLoaded; onWarningLog;
	load: #('ExercismTools').
'loaded'`;

// What the image held before any task: a run's leftovers are whatever is not in it.
const recordBaseline = `Smalltalk at: #EvalBaseline put: (Dictionary new
	at: #packages put: (PackageOrganizer default packages collect: [ :p | p name ]) asSet;
	at: #classes put: (Smalltalk allClasses collect: [ :c | c name ]) asSet;
	yourself).
'recorded'`;

const removeLeftovers = `| baseline packages classes |
baseline := Smalltalk at: #EvalBaseline.
packages := PackageOrganizer default packages reject: [ :p | (baseline at: #packages) includes: p name ].
packages do: [ :p | p removeFromSystem ].
classes := Smalltalk allClasses reject: [ :c | (baseline at: #classes) includes: c name ].
(classes asSortedCollection: [ :a :b | a allSuperclasses size >= b allSuperclasses size ])
	do: [ :c | c removeFromSystem ].
(packages size + classes size) printString`;

export function installTests(task) {
  return `(TonelReader on: ${st(task.sourceDir)} asFileReference fileName: ${st(task.packageName)}) snapshot install.
'installed'`;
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

  if (pharo(dir, "image_evaluate", { code: "(Smalltalk globals includesKey: #EvalBaseline) printString" }) !== "'true'") {
    pharo(dir, "image_evaluate", { code: exercismLoad });
    pharo(dir, "image_evaluate", { code: recordBaseline });
  }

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

  if (fresh && !variant.standaloneMcp) {
    const config = {
      ...(variant.guideInContext && { instructions: ["pharo.AGENTS.md"] }),
      ...(variant.mcpServer && {
        mcp: { pharo: { type: "local", command: [path.join(binDirectory, "pharo-agent"), "mcp"], enabled: true, codemode: false } },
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

/** Put the project and the image back as setup left them, then install one task's tests. */
export function resetForTask(project, task) {
  must("git", ["checkout", "-q", "--", "."], { cwd: project.agentDir });
  must("git", ["clean", "-qfd"], { cwd: project.agentDir });
  const removed = Number(pharo(project.dir, "image_evaluate", { code: removeLeftovers }).replaceAll("'", ""));
  pharo(project.dir, "image_evaluate", { code: installTests(task) });
  return { removedLeftovers: removed };
}
