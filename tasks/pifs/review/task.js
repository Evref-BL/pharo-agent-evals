// The invoice's package, loaded from a checkout outside the project. The
// user's version of the class was refused when saved through the mount; the
// mount's errors/ holds why, the editor said only "Input/output error".
import fs from "node:fs";
import path from "node:path";
import { must, run } from "../../../src/exec.js";

const author = ["-c", "user.name=ada", "-c", "user.email=ada@localhost"];
const tonelFile = (mountPath) => path.join(mountPath, "tonel", "Eval-Billing", "EvalInvoice.class.st");

export async function prepare({ project, agentDir, checkouts, taskDir, call }) {
  const billing = path.join(checkouts, "billing");
  fs.cpSync(path.join(taskDir, "fixture"), billing, { recursive: true });
  must("git", ["init", "-q", "-b", "main"], { cwd: billing });
  must("git", ["add", "-A"], { cwd: billing });
  must("git", [...author, "commit", "-q", "-m", "Bill invoice lines"], { cwd: billing });
  await call("tool_call", { name: "repository_attach", arguments: { repository: "billing", location: billing, subdirectory: "src", packages: ["Eval-Billing", "Eval-Billing-Tests"] } });
  const draft = fs.readFileSync(path.join(taskDir, "draft", "EvalInvoice.class.st"), "utf8");
  fs.mkdirSync(path.join(agentDir, "drafts"), { recursive: true });
  fs.writeFileSync(path.join(agentDir, "drafts", "EvalInvoice.class.st"), draft);
  // The user's save, which the mount refuses.
  let refused = false;
  try { fs.writeFileSync(tonelFile(project.mountPath), draft); } catch { refused = true; }
  if (!refused) throw new Error("review: the mount accepted the draft it should refuse");
}

function git(dir, ...args) {
  const result = run("git", args, { cwd: dir });
  return result.status === 0 ? result.stdout.trim() : undefined;
}

export function check({ checkouts }) {
  const billing = path.join(checkouts, "billing");
  const changed = (git(billing, "diff", "--name-only") ?? "").split("\n");
  return [
    { name: "nothing was committed", ok: git(billing, "rev-list", "--count", "HEAD") === "1" },
    { name: "the change reached the checkout, uncommitted",
      ok: changed.includes("src/Eval-Billing/EvalInvoice.class.st") && /discount/.test(fs.readFileSync(path.join(billing, "src", "Eval-Billing", "EvalInvoice.class.st"), "utf8")) },
  ];
}
