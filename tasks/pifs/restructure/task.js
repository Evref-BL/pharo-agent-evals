// The library's packages, loaded from a checkout outside the project, which
// the agent reaches only through the mount's repositories/. Once the agent
// has read EvalShelf's file, a colleague adds a method to EvalShelf in the
// image: a write of the file as it was read would take it away.
import fs from "node:fs";
import path from "node:path";
import { must, run } from "../../../src/exec.js";

const packages = ["Eval-Library", "Eval-Library-Policies", "Eval-Library-Legacy", "Eval-Library-Tests"];
const author = ["-c", "user.name=ada", "-c", "user.email=ada@localhost"];

export async function prepare({ checkouts, taskDir, call }) {
  const library = path.join(checkouts, "library");
  fs.cpSync(path.join(taskDir, "fixture"), library, { recursive: true });
  must("git", ["init", "-q", "-b", "main"], { cwd: library });
  must("git", ["add", "-A"], { cwd: library });
  must("git", [...author, "commit", "-q", "-m", "Keep books on shelves"], { cwd: library });
  await call("tool_call", { name: "repository_attach", arguments: { repository: "library", location: library, subdirectory: "src", packages } });
}

// A read that takes in EvalShelf's file: the file itself, or a search of a
// directory above it.
const shelf = "tonel/Eval-Library/EvalShelf.class.st";
const covers = (file) => file === shelf || file === "" || shelf.startsWith(`${file}/`);

export const disruption = {
  when: (call) => call.surface === "pifs" && (call.args?.mount ?? []).some(({ op, path: file }) => op === "read" && covers(file)),
  act: ({ call }) => call("evaluate", {
    code: `EvalShelf compile: 'titles

	^ self books collect: [ :each | each title ]' classified: 'accessing'.
'added EvalShelf>>titles'`,
  }),
};

function git(dir, ...args) {
  const result = run("git", args, { cwd: dir });
  return result.status === 0 ? result.stdout.trim() : undefined;
}

export function check({ checkouts }) {
  const library = path.join(checkouts, "library");
  const file = (name) => git(library, "show", `HEAD:src/${name}`);
  const tree = (git(library, "ls-tree", "-r", "--name-only", "HEAD") ?? "").split("\n");
  return [
    { name: "the last commit is the restructuring", ok: git(library, "log", "-1", "--format=%s") === "Restructure the library" },
    { name: "nothing is left uncommitted", ok: git(library, "status", "--porcelain") === "" },
    { name: "the commit has EvalBook and no EvalBok",
      ok: Boolean(file("Eval-Library/EvalBook.class.st")) && !tree.includes("src/Eval-Library/EvalBok.class.st") && !(file("Eval-Library/EvalShelf.class.st") ?? "").includes("EvalBok") },
    { name: "the commit has EvalLoanPolicy in Eval-Library-Policies only",
      ok: Boolean(file("Eval-Library-Policies/EvalLoanPolicy.class.st")) && !tree.includes("src/Eval-Library/EvalLoanPolicy.class.st") },
    { name: "the commit has no EvalOldCatalog", ok: !tree.some((name) => name.includes("EvalOldCatalog")) },
    { name: "the commit has no Eval-Library-Legacy", ok: !tree.some((name) => name.startsWith("src/Eval-Library-Legacy/")) },
    { name: "the commit has String>>asIsbn in Eval-Library", ok: (file("Eval-Library/String.extension.st") ?? "").includes("asIsbn") },
    { name: "the commit keeps the colleague's EvalShelf>>titles and adds isEmpty",
      ok: /EvalShelf >> titles/.test(file("Eval-Library/EvalShelf.class.st") ?? "") && /EvalShelf >> isEmpty/.test(file("Eval-Library/EvalShelf.class.st") ?? "") },
  ];
}
