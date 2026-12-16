import assert from "node:assert/strict";
import test from "node:test";
import { installedManifest, unreleased } from "../src/exec.js";

const skip = Object.keys(unreleased).length > 0 && "components no release has are installed";

test("the components pinned here are those the pinned plugin brings its users", { skip }, () => {
  const { devDependencies } = installedManifest("@evref-bl/pharo-agent");
  for (const name of ["@evref-bl/plexus", "@evref-bl/pharo-mcp"]) assert.equal(installedManifest(name).version, devDependencies[name], name);
});
