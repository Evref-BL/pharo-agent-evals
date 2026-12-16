// PIFS's variant: the image's code mounted in the agent's project. Its image
// and its mount last as long as the work directory, since a new image would
// mean unmounting and mounting again before every run; between runs, what a
// run added is taken out of the image instead. Nothing is mounted unless
// PHARO_EVALS_PROJECTION=1.
import fs from "node:fs";
import path from "node:path";
import { installedManifest, must, run, st, unreleased } from "./exec.js";
import { callImage, createImage, imageId, imageNamed } from "./images.js";
import { opencodeConfig, rules } from "./variants.js";

const mountsProjections = process.env.PHARO_EVALS_PROJECTION === "1";

// PIFS at this release, or, to measure a change before it is released, from
// a local checkout with a daemon built from another.
const pifsRelease = "v0.14.6";
const pifsCheckout = process.env.PHARO_EVALS_PIFS_CHECKOUT;
const pifsDaemon = process.env.PHARO_EVALS_PIFS_DAEMON;

/** What a suite records of the PIFS it runs. */
export function pifsVersions() {
  return {
    pifs: pifsCheckout ? `checkout ${pifsCheckout} at ${must("git", ["-C", pifsCheckout, "describe", "--always", "--dirty"]).trim()}` : pifsRelease,
    ...(pifsDaemon && { pifsDaemon }),
  };
}

// What the image held before any task: a run's leftovers are whatever is not
// in it. The names are also kept in a file, since an image an agent stopped and started again has lost the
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
file exists ifFalse: [
	file parent ensureCreateDirectory.
	file writeStreamDo: [ :stream |
		STONJSON put: (Dictionary new
			at: 'packages' put: (baseline at: #packages) asArray;
			at: 'classes' put: ((baseline at: #classes) collect: [ :each | each asString ]) asArray;
			yourself) onStream: stream ] ].
'recorded'`;

const removeLeftovers = `| baseline windows repositories packages classes |
baseline := Smalltalk at: #EvalBaseline.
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
(windows size + repositories size + packages size + classes size) printString`;

/** Whether `mount` lists a mount at the path: on macOS `<what> on <path> (...)`, on Linux `<what> on <path> type ...`. */
function mounted(mountPath) {
  const parent = path.dirname(mountPath);
  if (!fs.existsSync(parent)) return false;
  const lines = run("mount", []).stdout.split("\n");
  return [mountPath, path.join(fs.realpathSync(parent), path.basename(mountPath))]
    .some((each) => lines.some((line) => line.includes(` on ${each} (`) || line.includes(` on ${each} type `)));
}

// config/opencode.json denies rm; the PIFS set's agent deletes a class by
// deleting its file, so rm is allowed there, in the mount's tonel/ only,
// however the path is spelled, one file at a time and never through `..`.
// Never -r either: it would take the directory itself.
export function projectionPermissions(mountPath, checkouts) {
  const name = path.basename(mountPath);
  const roots = [name, `./${name}`, mountPath, path.join(fs.realpathSync(path.dirname(mountPath)), name)];
  const files = roots.flatMap((root) => [`rm ${root}/tonel/*`, `rm -f ${root}/tonel/*`]);
  return [
    ...rules("allow", "shell", files),
    // A second path could be anywhere. OpenCode takes a pattern's last ` *`
    // as optional, which would deny the first path too; ` ?*` is not.
    ...rules("deny", "shell", [...files.map((each) => `${each} ?*`), "rm *..*"]),
    // repositories/ links to checkouts outside the project.
    ...rules("allow", "external_directory", [`${checkouts}/*`]),
  ];
}

// Loads PIFS and mounts a projection of the packages named at the path given.
// The answer is the port.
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

async function pifsGuide(images) {
  if (pifsCheckout) return fs.readFileSync(path.join(pifsCheckout, "templates", "AGENTS.md"), "utf8");
  return (await callImage(images, "evaluate", { code: guideCode })).replace(/^'|'$/g, "").replaceAll("''", "'");
}

// The commit a reset returns the agent's project to, whatever the agent
// committed since.
const setupRef = "refs/eval/setup";

/** Make sure the image runs, with its projection mounted in the agent's project and PIFS's guide beside it. */
export async function prepareProjection(project, { mount, packages }) {
  if (!mountsProjections) throw new Error(`${project.variant} mounts a projection; set PHARO_EVALS_PROJECTION=1 to run it`);
  const { agentDir, images, stateDir } = project;
  const made = JSON.stringify({ template: project.template, mcp: unreleased.mcp?.commit ?? installedManifest("@evref-bl/pharo-mcp").version, ...pifsVersions() });
  const madeFile = path.join(stateDir, "made-of.json");
  fs.mkdirSync(stateDir, { recursive: true });
  if (!await imageNamed(images, imageId)) {
    await createImage(images, imageId, project.template);
    fs.writeFileSync(madeFile, made);
  }
  const madeOf = fs.existsSync(madeFile) ? fs.readFileSync(madeFile, "utf8") : "versions nobody recorded";
  if (madeOf !== made) throw new Error(`${project.variant}: the image was made of ${madeOf}, and this is ${made}; run npm run clean`);
  await images.start(imageId);
  const mountPath = path.join(agentDir, mount);
  if (!fs.existsSync(path.join(agentDir, ".git"))) {
    fs.mkdirSync(mountPath, { recursive: true });
    must("git", ["init", "-q", "-b", "main"], { cwd: agentDir });
    // Never cleaned by a reset: deleting a file in the mount deletes code in the image.
    fs.appendFileSync(path.join(agentDir, ".git", "info", "exclude"), `/${mount}/\n`);
    fs.writeFileSync(path.join(agentDir, "opencode.json"), `${JSON.stringify(opencodeConfig({ permissions: projectionPermissions(mountPath, project.checkouts) }), null, 2)}\n`);
  }
  if (!mounted(mountPath)) await callImage(images, "evaluate", { code: projectionCode({ mountPath, packages }), timeoutSeconds: 600 });
  if (!mounted(mountPath)) throw new Error(`${project.variant}: no projection mounted at ${mountPath}`);
  if (run("git", ["rev-parse", "--verify", "-q", setupRef], { cwd: agentDir }).status !== 0) {
    fs.writeFileSync(path.join(agentDir, "AGENTS.md"),
      `The running Pharo image is mounted in this project at \`${mount}/\`: the paths below, such as \`/tonel\`, are inside it.\n\n${await pifsGuide(images)}`);
    must("git", ["add", "-A"], { cwd: agentDir });
    must("git", ["-c", "user.name=eval", "-c", "user.email=eval@localhost", "commit", "-q", "-m", "project with the image mounted"], { cwd: agentDir });
    must("git", ["update-ref", setupRef, "HEAD"], { cwd: agentDir });
  }
  project.mountPath = mountPath;
  await callImage(images, "evaluate", { code: recordBaseline(path.join(stateDir, "baseline.json")) });
}

/** Put the agent's project and the image back as setup left them. Answers how much a run had left in the image. */
export async function resetProjection({ agentDir, images, mountPath }) {
  const exclude = fs.readFileSync(path.join(agentDir, ".git", "info", "exclude"), "utf8");
  if (!exclude.includes(`/${path.basename(mountPath)}/`)) throw new Error(`${agentDir}: the mount is not excluded from Git`);
  // A mixed reset moves HEAD and the index back past any commit the agent
  // made, and touches no file, the excluded mount least of all.
  must("git", ["reset", "-q", setupRef], { cwd: agentDir });
  must("git", ["checkout", "-q", "--", "."], { cwd: agentDir });
  // Twice forced: a checkout a task or an agent made inside the project is a
  // Git repository of its own, which a single -f leaves in place.
  must("git", ["clean", "-qffd"], { cwd: agentDir });
  return Number((await callImage(images, "evaluate", { code: removeLeftovers })).replaceAll("'", ""));
}
