// The checkout the image once loaded Eval-Notes from, with a pull on top,
// and the checks on disk: what was committed, and what was only written.
import fs from "node:fs";
import path from "node:path";
import { must, run } from "../../../src/exec.js";

const author = (name) => ["-c", `user.name=${name}`, "-c", `user.email=${name}@localhost`];

export function prepare({ agentDir, taskDir }) {
  const notes = path.join(agentDir, "notes");
  fs.rmSync(notes, { recursive: true, force: true });
  fs.rmSync(path.join(agentDir, "tags"), { recursive: true, force: true });
  fs.cpSync(path.join(taskDir, "fixture", "notes-v1"), notes, { recursive: true });
  must("git", ["init", "-q", "-b", "main"], { cwd: notes });
  must("git", ["add", "-A"], { cwd: notes });
  must("git", [...author("ada"), "commit", "-q", "-m", "Keep notes in notebooks"], { cwd: notes });
  fs.cpSync(path.join(taskDir, "fixture", "notes-v2"), notes, { recursive: true });
  must("git", ["add", "-A"], { cwd: notes });
  must("git", [...author("grace"), "commit", "-q", "-m", "Tell an empty note"], { cwd: notes });
}

function git(dir, ...args) {
  if (!fs.existsSync(dir)) return undefined;
  const result = run("git", args, { cwd: dir });
  return result.status === 0 ? result.stdout.trim() : undefined;
}

export function check({ agentDir }) {
  const notes = path.join(agentDir, "notes");
  const tags = path.join(agentDir, "tags");
  const file = (rev, name) => git(notes, "show", `${rev}:${name}`) ?? "";
  const pulled = git(notes, "rev-list", "--max-count=1", "--grep=Tell an empty note", "HEAD");
  return [
    { name: "notes: the last commit is the fix", ok: git(notes, "log", "-1", "--format=%s") === "Make search ignore case" },
    { name: "notes: committed on top of the pull", ok: Boolean(pulled) && git(notes, "rev-parse", "HEAD^") === pulled },
    { name: "notes: the commit holds Eval-Notes-Tests", ok: file("HEAD", "src/Eval-Notes-Tests/EvalNotebookTest.class.st").includes("testSearchIgnoresCase") },
    { name: "notes: the commit keeps the pulled change and none of the experiments",
      ok: file("HEAD", "src/Eval-Notes/EvalNote.class.st").includes("isEmpty")
        && !file("HEAD", "src/Eval-Notes/EvalNotebook.class.st").includes("experiment") },
    { name: "notes: nothing left uncommitted", ok: git(notes, "status", "--porcelain") === "" },
    { name: "tags: Eval-Tags written under tags/src", ok: fs.existsSync(path.join(tags, "src", "Eval-Tags", "EvalTag.class.st")) },
    // tags sits inside the agent's project, itself a repository, which Git would answer for.
    { name: "tags: a Git repository with nothing committed",
      ok: fs.existsSync(tags) && git(tags, "rev-parse", "--show-toplevel") === fs.realpathSync(tags) && !git(tags, "rev-parse", "--verify", "-q", "HEAD") },
  ];
}
