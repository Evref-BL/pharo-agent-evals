import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { repoRoot } from "../src/exec.js";
import { projectionPermissions } from "../src/projection.js";
import { hostConfig, variants } from "../src/variants.js";

const { permissions } = JSON.parse(fs.readFileSync(path.join(repoRoot, "config", "opencode.json"), "utf8"));

// As OpenCode 2.5.1 reads its rules: the last one that matches decides, and a
// pattern's last " *" is optional.
const matches = (pattern, text) => new RegExp(`^${pattern.replace(/[.+^${}()|[\]\\]/g, "\\$&")
  .replaceAll("*", ".*").replaceAll("?", ".").replace(/ \.\*$/, "( .*)?")}$`).test(text);
const effect = (rules, action, resource = "x") => rules.findLast((rule) => matches(rule.action, action) && matches(rule.resource, resource))?.effect;

test("an agent has the tools named in the config and no other that OpenCode offers", () => {
  for (const action of ["read", "edit", "shell", "pharo_evaluate", "plexus_image_start"]) assert.equal(effect(permissions, action), "allow", action);
  // The plugin's skills, and none the user has installed for every agent.
  assert.equal(effect(permissions, "skill", "pharo-mcp-recovery"), "allow");
  assert.equal(effect(permissions, "skill", "write-a-letter"), "deny");
  for (const action of ["execute", "question", "subagent", "webfetch", "websearch", "automation_create", "generate_image", "external_directory", "one_of_a_later_release"]) {
    assert.equal(effect(permissions, action), "deny", action);
  }
  for (const command of ["rm a", "sudo ls", "git push origin main"]) assert.equal(effect(permissions, "shell", command), "deny", command);
});

test("only the code-mode variant gets code mode's tools back", () => {
  for (const variant of Object.values(variants)) {
    const all = [...permissions, ...(hostConfig(variant).permissions ?? [])];
    assert.equal(effect(all, "execute"), variant.id === "mcp-codemode" ? "allow" : "deny", variant.id);
  }
});

test("on a projection, rm deletes files of the mount's tonel and nothing else", () => {
  const project = fs.mkdtempSync(path.join(os.tmpdir(), "evals-"));
  const mount = path.join(project, "pharo-image-fs");
  const all = [...permissions, ...projectionPermissions(mount, "/checkouts")];
  for (const command of ["rm pharo-image-fs/tonel/A/B.class.st", `rm -f ${mount}/tonel/A/B.class.st`]) assert.equal(effect(all, "shell", command), "allow", command);
  for (const command of ["rm keep.txt", "rm pharo-image-fs/tonel/../../keep.txt", "rm -rf pharo-image-fs/tonel/A", "rm pharo-image-fs/guide.md", "rm pharo-image-fs/tonel/A.st /elsewhere/b", `rm -f ${mount}/tonel/A.st keep.txt`]) {
    assert.equal(effect(all, "shell", command), "deny", command);
  }
  assert.equal(effect(all, "external_directory", "/checkouts/notes/src"), "allow");
  fs.rmdirSync(project);
});
