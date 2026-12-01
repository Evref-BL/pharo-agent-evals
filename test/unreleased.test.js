import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { must } from "../src/exec.js";
import { components, exportCommit, packCommit, packedSpecs, pinMcp, setSpecs, specsOf } from "../src/unreleased.js";

const json = (value) => `${JSON.stringify(value, null, 2)}\n`;

/**
 * A repository shaped as PLexus is: a workspace whose package is built by the
 * root's build, its pack building nothing, and an uncommitted change on top.
 */
function plexusCheckout() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "unreleased-"));
  const checkout = path.join(root, "PLexus");
  const packageDir = path.join(checkout, "packages", "plexus");
  fs.mkdirSync(packageDir, { recursive: true });
  fs.writeFileSync(path.join(checkout, "package.json"), json({
    name: "plexus", version: "0.16.0", private: true, workspaces: ["packages/plexus"], scripts: { build: "node build.mjs" },
  }));
  fs.writeFileSync(path.join(checkout, "build.mjs"), [
    'import fs from "node:fs";',
    'fs.mkdirSync("packages/plexus/dist", { recursive: true });',
    'fs.writeFileSync("packages/plexus/dist/index.js", "export const built = true;\\n");',
  ].join("\n"));
  fs.writeFileSync(path.join(packageDir, "package.json"), json({
    name: "@evref-bl/plexus", version: "0.16.0", type: "module", main: "./dist/index.js", files: ["dist"],
  }));
  must("npm", ["install", "--package-lock-only", "--offline", "--no-audit", "--no-fund"], { cwd: checkout });
  must("git", ["init", "-q", "-b", "main"], { cwd: checkout });
  must("git", ["add", "-A"], { cwd: checkout });
  must("git", ["-c", "user.name=test", "-c", "user.email=test@localhost", "commit", "-q", "-m", "plexus"], { cwd: checkout });
  fs.writeFileSync(path.join(packageDir, "package.json"), json({
    name: "@evref-bl/plexus", version: "0.16.0", description: "uncommitted", files: ["dist"],
  }));
  const destination = path.join(root, "unreleased");
  fs.mkdirSync(destination);
  return { checkout, destination };
}

test("PLexus is packed from its workspace's package, built first, from the commit and not the working tree", () => {
  const { checkout, destination } = plexusCheckout();
  const exported = exportCommit(components.plexus, checkout, "HEAD", destination);
  const short = exported.commit.slice(0, 7);
  assert.equal(exported.tree, path.join(destination, `PLexus-${short}`));
  const { version, file } = packCommit(components.plexus, exported, destination);
  assert.equal(version, `0.16.0-unreleased-${short}`);
  assert.equal(file, path.join(destination, `evref-bl-plexus-0.16.0-unreleased-${short}.tgz`));
  const listing = must("tar", ["-tzf", file]).split("\n");
  assert.ok(listing.includes("package/dist/index.js"), listing.join(", "));
  const packed = JSON.parse(must("tar", ["-xzOf", file, "package/package.json"]));
  assert.equal(packed.version, version);
  assert.equal(packed.description, undefined);
});

/** A repository shaped as MCP is: pharo-mcp at its root, depending on nothing, so with no lockfile. */
function mcpCheckout() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "unreleased-"));
  const checkout = path.join(root, "MCP");
  fs.mkdirSync(path.join(checkout, "templates"), { recursive: true });
  fs.mkdirSync(path.join(checkout, "src"), { recursive: true });
  fs.writeFileSync(path.join(checkout, "package.json"), json({
    name: "@evref-bl/pharo-mcp", version: "0.0.0", type: "module", files: ["templates"],
  }));
  fs.writeFileSync(path.join(checkout, "templates", "AGENTS.md"), "guidance at the release\n");
  fs.writeFileSync(path.join(checkout, "src", "BaselineOfMCP.st"), "\n");
  must("git", ["init", "-q", "-b", "main"], { cwd: checkout });
  must("git", ["add", "-A"], { cwd: checkout });
  must("git", ["-c", "user.name=test", "-c", "user.email=test@localhost", "commit", "-q", "-m", "mcp"], { cwd: checkout });
  must("git", ["tag", "v3.8.0"], { cwd: checkout });
  fs.writeFileSync(path.join(checkout, "templates", "AGENTS.md"), "guidance at this commit\n");
  must("git", ["add", "-A"], { cwd: checkout });
  must("git", ["-c", "user.name=test", "-c", "user.email=test@localhost", "commit", "-q", "-m", "after the release"], { cwd: checkout });
  const destination = path.join(root, "unreleased");
  fs.mkdirSync(destination);
  return { checkout, destination };
}

test("MCP is packed as pharo-mcp, after its last release's tag, with the guidance of its commit, though it has no lockfile", () => {
  const { checkout, destination } = mcpCheckout();
  const exported = exportCommit(components.mcp, checkout, "HEAD", destination);
  const short = exported.commit.slice(0, 7);
  const { version, file } = packCommit(components.mcp, exported, destination);
  assert.equal(version, `3.8.0-unreleased-${short}`);
  assert.equal(must("tar", ["-xzOf", file, "package/templates/AGENTS.md"]), "guidance at this commit\n");
  assert.ok(components.mcp.script, "the images the harness creates load MCP from the commit too");
});

test("PLexus, the launcher and pharo-mcp are depended on and put in their dependents' place; --released puts the pins back", () => {
  const released = { dependencies: { "@evref-bl/pharo-agent": "0.18.0" } };
  const manifest = structuredClone(released);
  const replaced = Object.fromEntries(["plugin", "plexus", "launcher", "mcp"].map((id) => [id, specsOf(manifest, components[id])]));
  setSpecs(manifest, components.plugin, packedSpecs(components.plugin, "unreleased/plugin.tgz"));
  setSpecs(manifest, components.plexus, packedSpecs(components.plexus, "unreleased/plexus.tgz"));
  setSpecs(manifest, components.launcher, packedSpecs(components.launcher, "unreleased/launcher.tgz"));
  setSpecs(manifest, components.mcp, packedSpecs(components.mcp, "unreleased/mcp.tgz"));
  assert.deepEqual(manifest, {
    dependencies: {
      "@evref-bl/pharo-agent": "file:unreleased/plugin.tgz",
      "@evref-bl/plexus": "file:unreleased/plexus.tgz",
      "@evref-bl/pharo-launcher-mcp": "file:unreleased/launcher.tgz",
      "@evref-bl/pharo-mcp": "file:unreleased/mcp.tgz",
    },
    overrides: {
      "@evref-bl/plexus": "$@evref-bl/plexus",
      "@evref-bl/pharo-launcher-mcp": "$@evref-bl/pharo-launcher-mcp",
      "@evref-bl/pharo-mcp": "$@evref-bl/pharo-mcp",
    },
  });
  for (const [id, specs] of Object.entries(replaced)) setSpecs(manifest, components[id], specs);
  assert.deepEqual(manifest, released);
});

test("A PLexus built with an unreleased MCP pins it, and refuses a PLexus that pins MCP another way", () => {
  const tree = fs.mkdtempSync(path.join(os.tmpdir(), "unreleased-plexus-"));
  const config = path.join(tree, "packages/plexus/src/config/pharoMcpVersion.ts");
  const scripts = path.join(tree, "packages/plexus/src/images/scripts.ts");
  fs.mkdirSync(path.dirname(config), { recursive: true });
  fs.mkdirSync(path.dirname(scripts), { recursive: true });
  fs.writeFileSync(config, '/** The MCP release. */\nexport const defaultPharoMcpVersion = "3.8.0";\n');
  const pinned = [
    "export function pharoMcpRepository(version: string) {",
    "  return {",
    '    githubUser: "Evref-BL",',
    "    commitish: `v${version}`,",
    "  } as const;",
    "}",
    "const load = `commitish: ${smalltalkString(repository.commitish)}`;",
    "",
  ].join("\n");
  fs.writeFileSync(scripts, pinned);
  const commit = "8d9fcc5".padEnd(40, "0");
  pinMcp(tree, { version: "3.8.0-unreleased-8d9fcc5", commit });
  assert.equal(fs.readFileSync(config, "utf8"), '/** The MCP release. */\nexport const defaultPharoMcpVersion = "3.8.0-unreleased-8d9fcc5";\n');
  assert.equal(fs.readFileSync(scripts, "utf8"), pinned.replace("`v${version}`", `"${commit}"`));
  // The tree is kept per PLexus and MCP pair, so pinning the same pair again finds it pinned.
  pinMcp(tree, { version: "3.8.0-unreleased-8d9fcc5", commit });
  assert.equal(fs.readFileSync(scripts, "utf8"), pinned.replace("`v${version}`", `"${commit}"`));
  assert.throws(() => pinMcp(tree, { version: "3.8.0-unreleased-1fca0f9", commit: "1fca0f9".padEnd(40, "0") }), /PLexus changed how it pins MCP/);
});
