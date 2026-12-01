// Builds components from their checkouts beside this repository, at a commit
// no release has yet, so that a suite measures them before they are released.
// See notes/evals-run-what-is-not-released-yet.md in the workspace.
//
//   node src/unreleased.js [--ref origin/main] plugin plexus launcher mcp
//   node src/unreleased.js --released
//
// plugin, plexus, launcher and mcp are packed under a version naming their
// commit and installed in place of the pinned ones; mcp is also loaded by the
// images the harness creates from then on. --released puts the pins back.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { must, repoRoot, st, unreleased, unreleasedDirectory, unreleasedRecord } from "./exec.js";

// A component another depends on is overridden as well as depended on here:
// the override puts it in the place of the version its dependent pins (the
// plugin pins PLexus, PLexus pins the launcher), and depending on it keeps it
// at the top of node_modules, where its command is linked into .bin.
// `directory` is the package's within its repository, and `build` what makes
// it before a pack that builds nothing itself, run at the repository's root.
// MCP's package is pharo-mcp, whose install writes the guidance an agent
// reads: packed, a set measures the guidance of the commit as well as its
// tools. `script` says the images the harness creates load it too, and
// `versionFromTag` that its version is its last release's tag, as the
// repository's package.json is versioned only when it is published.
//
// `pinsMcp` says PLexus loads a release of MCP into the images made without a
// script, which are the images an agent creates. Built with an unreleased MCP,
// it pins that one instead, as its release will pin MCP's: see pinMcp.
export const components = {
  plugin: { repository: "pharo-agent-plugin", package: "@evref-bl/pharo-agent", fields: ["dependencies"] },
  plexus: {
    repository: "PLexus", directory: "packages/plexus", build: ["run", "build"],
    package: "@evref-bl/plexus", fields: ["dependencies", "overrides"], pinsMcp: true,
  },
  launcher: { repository: "pharo-launcher-mcp", package: "@evref-bl/pharo-launcher-mcp", fields: ["dependencies", "overrides"] },
  mcp: {
    repository: "MCP", package: "@evref-bl/pharo-mcp", fields: ["dependencies", "overrides"], script: true, versionFromTag: true,
  },
};

const manifestFile = path.join(repoRoot, "package.json");
const readManifest = () => JSON.parse(fs.readFileSync(manifestFile, "utf8"));
const writeManifest = (manifest) => fs.writeFileSync(manifestFile, `${JSON.stringify(manifest, null, 2)}\n`);

/** What the manifest names for a package, by field: what --released puts back. */
export const specsOf = (manifest, { fields, package: name }) => Object.fromEntries(fields.map((field) => [field, manifest[field]?.[name] ?? null]));

export function setSpecs(manifest, { package: name }, specs) {
  for (const [field, spec] of Object.entries(specs)) {
    if (spec === null) {
      delete manifest[field]?.[name];
      if (manifest[field] && !Object.keys(manifest[field]).length) delete manifest[field];
    } else {
      manifest[field] = { ...manifest[field], [name]: spec };
    }
  }
}

/**
 * What the manifest names for a packed component: its tarball, and the
 * override pointing at that dependency. An override names the dependency's
 * spec, since a path of its own would be read from the package that depends
 * on it.
 */
export const packedSpecs = (component, tarball) => Object.fromEntries(component.fields.map((field) => [field,
  field === "overrides" ? `$${component.package}` : `file:${tarball}`]));

/**
 * The commit's files, never the working tree's, in `destination`; the commit
 * and where its files are. `suffix` names a tree the build will change, so it
 * is never the plain export another build reuses.
 */
export function exportCommit(component, checkout, ref, destination, suffix = "") {
  const commit = must("git", ["-C", checkout, "rev-parse", "--verify", `${ref}^{commit}`]).trim();
  const tree = path.join(destination, `${component.repository}-${commit.slice(0, 7)}${suffix}`);
  if (!fs.existsSync(tree)) {
    const archive = `${tree}.tar`;
    fs.mkdirSync(tree, { recursive: true });
    must("git", ["-C", checkout, "archive", "--format=tar", "-o", archive, commit]);
    must("tar", ["-xf", archive, "-C", tree]);
    fs.rmSync(archive);
  }
  return { commit, tree, checkout };
}

/**
 * A component's package, packed from a commit's files under a version naming
 * the commit, and `label` after it for a build that changed them; the version
 * and the tarball.
 */
export function packCommit(component, { commit, tree, checkout }, destination, label = "") {
  const packageDir = path.join(tree, component.directory ?? "");
  const released = component.versionFromTag
    ? must("git", ["-C", checkout, "describe", "--tags", "--abbrev=0", "--match", "v[0-9]*", commit]).trim().replace(/^v/, "")
    : JSON.parse(fs.readFileSync(path.join(packageDir, "package.json"), "utf8")).version;
  const version = `${released.replace(/-.*$/, "")}-unreleased-${commit.slice(0, 7)}${label}`;
  must("npm", ["pkg", "set", `version=${version}`], { cwd: packageDir });
  // Its own dependencies, for a build its pack runs; a workspace's at its root.
  // A package that depends on nothing has no lockfile to install from.
  if (fs.existsSync(path.join(tree, "package-lock.json"))) must("npm", ["ci", "--no-audit", "--no-fund"], { cwd: tree, timeout: 10 * 60_000 });
  if (component.build) must("npm", component.build, { cwd: tree, timeout: 10 * 60_000 });
  // An array before npm 12, an object by package name since.
  const output = JSON.parse(must("npm", ["pack", "--json", "--pack-destination", destination], { cwd: packageDir, timeout: 10 * 60_000 }));
  const [packed] = Array.isArray(output) ? output : Object.values(output);
  return { version, file: path.join(destination, packed.filename) };
}

/**
 * PLexus's files changed to load MCP at `commit` into an image made without a
 * script, under `version`, as PLexus's release after MCP's will load that
 * release: its update workflow rewrites the same version. A pinned load reads
 * a release's tag of Evref-BL/MCP on GitHub, so it reads the commit there.
 */
export function pinMcp(tree, { version, commit }) {
  const edit = (file, pattern, replacement) => {
    const full = path.join(tree, file);
    const text = fs.readFileSync(full, "utf8");
    const found = text.match(new RegExp(pattern.source, "g")) ?? [];
    // A tree is exported once per PLexus and MCP commit and kept, so a build
    // of the same pair finds it pinned already.
    if (found.length === 0 && text.split(replacement).length === 2) return;
    if (found.length !== 1) throw new Error(`${file}: expected one ${pattern}, found ${found.length}; PLexus changed how it pins MCP`);
    fs.writeFileSync(full, text.replace(pattern, replacement));
  };
  edit("packages/plexus/src/config/pharoMcpVersion.ts", /export const defaultPharoMcpVersion = "[^"]*";/, `export const defaultPharoMcpVersion = ${JSON.stringify(version)};`);
  edit("packages/plexus/src/images/scripts.ts", /commitish: `v\$\{version\}`,/, `commitish: ${JSON.stringify(commit)},`);
}

// The images the harness creates file this in instead of loading the
// release PLexus pins, and forget the repositories the load registered, as
// PLexus's pinned load does: their locations are no checkout of the agent's.
const mcpScript = ({ checkout, commit, tree }) => `"Written by pharo-agent-evals: MCP at ${commit} of ${checkout}, not a release."
| registry before |
registry := (Smalltalk globals at: #IceRepository) registry.
before := registry copy.
Metacello new
	baseline: 'MCP';
	repository: ${st(`tonel://${tree}/src`)};
	load.
(registry reject: [ :each | before includes: each ])
	do: [ :each | registry remove: each ifAbsent: [ ] ]!
`;

function build(id, ref, record, manifest) {
  const component = components[id];
  if (!component) throw new Error(`unknown component ${id}: one of ${Object.keys(components).join(", ")}`);
  const checkout = path.resolve(repoRoot, "..", component.repository);
  const mcp = component.pinsMcp ? record.mcp : undefined;
  const label = mcp ? `-mcp-${mcp.commit.slice(0, 7)}` : "";
  if (mcp && !must("git", ["-C", mcp.checkout, "branch", "-r", "--contains", mcp.commit]).trim()) {
    throw new Error(`MCP ${mcp.commit} is on no remote branch, and PLexus loads a pinned MCP from GitHub: push it first`);
  }
  const exported = exportCommit(component, checkout, ref, unreleasedDirectory, label);
  const { commit, tree } = exported;
  const short = commit.slice(0, 7);
  const entry = { ref, commit, checkout, ...(mcp && { mcp: mcp.commit }) };
  if (mcp) pinMcp(tree, mcp);

  if (component.script) {
    entry.script = path.join(unreleasedDirectory, `${component.repository}-${short}.st`);
    fs.writeFileSync(entry.script, mcpScript({ checkout, commit, tree }));
  }
  if (component.package) {
    const { version, file } = packCommit(component, exported, unreleasedDirectory, label);
    entry.version = version;
    entry.tarball = path.relative(repoRoot, file);
    // What the manifest named before any build, to put back.
    entry.replaced = record[id] ? record[id].replaced : specsOf(manifest, component);
    setSpecs(manifest, component, packedSpecs(component, entry.tarball));
  }
  console.log(`${id}: ${component.repository} at ${short} (${ref})${entry.version ? `, ${entry.version}` : ""}`);
  return entry;
}

function main() {
  const { values: options, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      ref: { type: "string", default: "origin/main" },
      released: { type: "boolean", default: false },
    },
  });
  const manifest = readManifest();
  if (options.released) {
    for (const [id, entry] of Object.entries(unreleased)) {
      if (components[id]?.package) setSpecs(manifest, components[id], entry.replaced);
    }
    writeManifest(manifest);
    fs.rmSync(unreleasedDirectory, { recursive: true, force: true });
    must("npm", ["install", "--no-audit", "--no-fund"], { cwd: repoRoot, timeout: 10 * 60_000 });
    console.log("back to the released components; npm run clean makes the images again");
    return;
  }
  if (!positionals.length) throw new Error(`name the components to build: ${Object.keys(components).join(", ")}`);
  fs.mkdirSync(unreleasedDirectory, { recursive: true });
  const record = { ...unreleased };
  // MCP first, so a PLexus built beside it pins it; a PLexus built before it
  // is built again at its own ref, so that it does.
  const builds = [...new Set(positionals)].sort((a, b) => (b === "mcp") - (a === "mcp")).map((id) => [id, options.ref]);
  if (positionals.includes("mcp") && record.plexus && !positionals.includes("plexus")) builds.push(["plexus", record.plexus.ref]);
  for (const [id, ref] of builds) record[id] = build(id, ref, record, manifest);
  fs.writeFileSync(unreleasedRecord, `${JSON.stringify(record, null, 2)}\n`);
  writeManifest(manifest);
  if (builds.some(([id]) => components[id].package)) {
    must("npm", ["install", "--no-audit", "--no-fund"], { cwd: repoRoot, timeout: 10 * 60_000 });
  }
  if (record.mcp) console.log("images made from now on load that MCP; npm run clean makes the existing ones again");
}

// Run as a script; imported, as by its tests, it only defines.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
