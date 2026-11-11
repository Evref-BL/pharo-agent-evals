// Writes tasks/exercism/<slug>/ from Exercism's Pharo track at a pinned commit:
// the test class (never the solution), the instructions, and the prompt.
//
//   node src/fetchExercism.js [slug ...]
import fs from "node:fs";
import path from "node:path";
import { repoRoot } from "./exec.js";

const source = {
  repository: "exercism/pharo-smalltalk",
  commit: "245d5611d7454e59f379083ac52b16ca9e8946f5",
};

// A spread of difficulty, from a one-liner to a stateful game.
const defaultSlugs = [
  "leap", "two-fer", "raindrops", "isogram", "roman-numerals",
  "word-count", "clock", "bowling",
];

const camel = (slug) => slug.split("-").map((w) => w[0].toUpperCase() + w.slice(1)).join("");

async function fetchText(relative, { optional = false } = {}) {
  const url = `https://raw.githubusercontent.com/${source.repository}/${source.commit}/${relative}`;
  const response = await fetch(url);
  if (response.status === 404 && optional) return undefined;
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return response.text();
}

export function promptFor({ packageName, testClass, instructions }) {
  return `The running Pharo image has a package \`${packageName}\` whose test class \`${testClass}\` fails: the code it tests does not exist yet. Write it in that package so that every test in \`${testClass}\` passes. Do not change the tests.

${instructions.trim()}
`;
}

async function fetchTask(slug) {
  const base = `exercises/practice/${slug}`;
  const testClass = `${camel(slug)}Test`;
  const test = await fetchText(`${base}/${testClass}.class.st`);
  const packageName = /#category\s*:\s*#?'?([^'\s,}]+)'?/.exec(test)?.[1];
  if (!packageName) throw new Error(`${slug}: no category in ${testClass}`);
  const instructions = [
    await fetchText(`${base}/.docs/instructions.md`),
    await fetchText(`${base}/.docs/instructions.append.md`, { optional: true }),
  ].filter(Boolean).join("\n");

  const dir = path.join(repoRoot, "tasks", "exercism", slug);
  const packageDir = path.join(dir, "src", packageName);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(packageDir, { recursive: true });
  fs.writeFileSync(path.join(packageDir, "package.st"), `Package { #name : #'${packageName}' }\n`);
  fs.writeFileSync(path.join(packageDir, `${testClass}.class.st`), test);
  fs.writeFileSync(path.join(dir, "prompt.md"), promptFor({ packageName, testClass, instructions }));
  fs.writeFileSync(path.join(dir, "task.json"), `${JSON.stringify({
    id: `exercism/${slug}`,
    kind: "exercism",
    packageName,
    testClass,
    source: { ...source, path: base },
  }, null, 2)}\n`);
  return slug;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const slugs = process.argv.slice(2).length ? process.argv.slice(2) : defaultSlugs;
  for (const slug of slugs) console.log(await fetchTask(slug));
}
