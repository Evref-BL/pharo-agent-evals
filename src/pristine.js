// An image's files as a project's first prepare found them, put back before
// every run: whatever a run did to the image, in memory or saved to its file,
// ends with the VM that ran it. The copies sit in the image's own directory,
// so an image deleted takes them along and one made again is copied afresh;
// the project records which files they are.
import fs from "node:fs";
import path from "node:path";

/** Smalltalk answering the files the image runs from: its image, then its changes. */
export const imageFilesCode = "String lf join: { FileLocator image fullName. FileLocator changes fullName }";

/** The files from the image's answer to imageFilesCode: a Smalltalk string, maybe followed by warnings. */
export function imageFiles(answer) {
  const literal = /^\s*'((?:[^']|'')*)'/.exec(answer);
  const files = (literal?.[1] ?? "").replaceAll("''", "'").split("\n").filter(Boolean);
  if (files.length !== 2 || !files.every((file) => path.isAbsolute(file))) {
    throw new Error(`the image named no image and changes files: ${answer}`);
  }
  return files;
}

const recordFile = (stateDir) => path.join(stateDir, "eval-pristine.json");
const historyRecordFile = (stateDir) => path.join(stateDir, "eval-pristine-history.json");

// Epicea writes one .ombu file per session beside the image, and a run that
// ends without a save leaves its file there: the next run's image would read
// every earlier run's work as changes it lost since its save. The image's own
// directory holds its history in pharo-local/ombu-sessions.
const historyDirectory = (imageFile) => path.join(path.dirname(imageFile), "pharo-local", "ombu-sessions");
const historyFilesIn = (directory) =>
  fs.existsSync(directory) ? fs.readdirSync(directory).filter((name) => name.endsWith(".ombu")) : [];
// Named so that nothing looking for an image or a changes file finds one.
const copyOf = (file) => path.join(path.dirname(file), "eval-pristine", `${path.basename(file)}.pristine`);

function kept(stateDir) {
  const record = recordFile(stateDir);
  if (!fs.existsSync(record)) return undefined;
  const files = JSON.parse(fs.readFileSync(record, "utf8"));
  // An image deleted took its copies along: the one there now was never kept.
  return files.every((file) => fs.existsSync(copyOf(file))) ? files : undefined;
}

// A clone where the filesystem can, renamed into place: an interrupted copy
// never stands for the file, and a VM still exiting cannot write into it.
function replace(from, to) {
  const partial = `${to}.partial-${process.pid}`;
  fs.copyFileSync(from, partial, fs.constants.COPYFILE_FICLONE);
  fs.renameSync(partial, to);
}

/**
 * Copy the image's files unless they are kept already; `files` asks the
 * image which they are, only then. Answers whether it copied.
 */
export function keepPristine(stateDir, files) {
  if (kept(stateDir)) return false;
  const named = files();
  const absent = named.filter((file) => !fs.existsSync(file));
  if (absent.length) throw new Error(`the image runs from files that are not there: ${absent.join(", ")}`);
  for (const file of named) {
    fs.mkdirSync(path.dirname(copyOf(file)), { recursive: true });
    replace(file, copyOf(file));
  }
  fs.mkdirSync(stateDir, { recursive: true });
  fs.writeFileSync(recordFile(stateDir), `${JSON.stringify(named, null, 2)}\n`);
  fs.writeFileSync(historyRecordFile(stateDir), `${JSON.stringify(historyFilesIn(historyDirectory(named[0])), null, 2)}\n`);
  return true;
}

/** Delete the history files written since the image was kept, when the kept ones are recorded. */
function forgetLaterHistory(stateDir, imageFile) {
  const record = historyRecordFile(stateDir);
  if (!fs.existsSync(record)) return;
  const keptNames = new Set(JSON.parse(fs.readFileSync(record, "utf8")));
  const directory = historyDirectory(imageFile);
  for (const name of historyFilesIn(directory)) {
    if (!keptNames.has(name)) fs.rmSync(path.join(directory, name), { force: true });
  }
}

/**
 * Stop the image and put its files back as keepPristine copied them. An
 * image never kept is neither stopped nor touched. Answers whether it
 * restored.
 */
export function restorePristine(stateDir, stop) {
  const files = kept(stateDir);
  if (!files) return false;
  stop();
  for (const file of files) replace(copyOf(file), file);
  forgetLaterHistory(stateDir, files[0]);
  return true;
}
