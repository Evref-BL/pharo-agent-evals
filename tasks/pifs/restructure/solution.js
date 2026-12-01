import fs from "node:fs";
import path from "node:path";
import { must } from "../../../src/exec.js";

// The colleague's change lands once EvalShelf's file has been read; the file
// is read again before it is written, as an editor that notices does.
export const disruptsItself = true;

const isbn = `Extension { #name : 'String' }

{ #category : '*Eval-Library' }
String >> asIsbn [

	^ self reject: [ :each | each = $- or: [ each = Character space ] ]
]
`;

export async function solve(context) {
  const mount = context.project.mountPath;
  const tonel = (file) => path.join(mount, "tonel", file);
  fs.readFileSync(tonel("Eval-Library/EvalShelf.class.st"), "utf8");
  await context.disrupt();
  // The mount renames a class only when no other package refers to it, as
  // errors/ says when it refuses. Pointing the tests at EvalBook before it
  // exists leaves them bound to an undeclared EvalBook after the rename, so
  // EvalBook is written as a new class, the references follow, and EvalBok goes.
  const bok = tonel("Eval-Library/EvalBok.class.st");
  fs.writeFileSync(tonel("Eval-Library/EvalBook.class.st"), fs.readFileSync(bok, "utf8").replaceAll("EvalBok", "EvalBook"));
  for (const file of [tonel("Eval-Library-Tests/EvalShelfTest.class.st"), tonel("Eval-Library/EvalShelf.class.st")]) {
    fs.writeFileSync(file, fs.readFileSync(file, "utf8").replaceAll("EvalBok ", "EvalBook "));
  }
  fs.unlinkSync(bok);
  fs.renameSync(tonel("Eval-Library/EvalLoanPolicy.class.st"), tonel("Eval-Library-Policies/EvalLoanPolicy.class.st"));
  fs.unlinkSync(tonel("Eval-Library/EvalOldCatalog.class.st"));
  fs.unlinkSync(tonel("Eval-Library-Legacy/String.extension.st"));
  fs.unlinkSync(tonel("Eval-Library-Legacy/EvalLegacyCard.class.st"));
  fs.rmdirSync(tonel("Eval-Library-Legacy"));
  fs.writeFileSync(tonel("Eval-Library/String.extension.st"), isbn);
  const shelf = tonel("Eval-Library/EvalShelf.class.st");
  fs.writeFileSync(shelf, `${fs.readFileSync(shelf, "utf8").trimEnd()}\n\n{ #category : 'testing' }\nEvalShelf >> isEmpty [\n\n\t^ books isEmpty\n]\n`);
  const library = path.join(mount, "repositories", "library");
  must("git", ["rm", "-r", "-q", "--ignore-unmatch", "src/Eval-Library-Legacy"], { cwd: library });
  must("git", ["add", "-A"], { cwd: library });
  must("git", ["-c", "user.name=eval", "-c", "user.email=eval@localhost", "commit", "-q", "-m", "Restructure the library"], { cwd: library });
}
