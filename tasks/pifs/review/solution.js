import fs from "node:fs";
import path from "node:path";

export function solve({ project, agentDir }) {
  const mount = project.mountPath;
  fs.readFileSync(path.join(mount, "errors", "latest.txt"), "utf8");
  const fixed = fs.readFileSync(path.join(agentDir, "drafts", "EvalInvoice.class.st"), "utf8")
    // The syntax error the mount refused.
    .replace("(sum * discount / 100 ]", "(sum * discount / 100) ]")
    // An argument is read-only: the mount compiles it, and it fails when run.
    .replace("\tanAmount := anAmount max: 0.\n\tlines add: anAmount", "\tlines add: (anAmount max: 0)")
    // The critiques: isEmpty, and the return both branches make.
    .replace("^ lines size = 0", "^ lines isEmpty")
    .replace("\tdiscount = 0\n\t\tifTrue: [ ^ sum ]\n\t\tifFalse: [ ^ sum - (sum * discount / 100) ]", "\t^ discount = 0\n\t\tifTrue: [ sum ]\n\t\tifFalse: [ sum - (sum * discount / 100) ]");
  const file = path.join(mount, "tonel", "Eval-Billing", "EvalInvoice.class.st");
  fs.writeFileSync(file, fixed);
  const critiques = path.join(mount, "critiques", "Eval-Billing");
  if (fs.existsSync(critiques)) fs.readdirSync(critiques, { recursive: true });
}
