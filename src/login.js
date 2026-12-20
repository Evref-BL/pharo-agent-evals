// Starts a host's own sign-in in the harness's directories, for the user to
// go through: the harness never reads or prints a credential. A suite of a
// model that needs one checks it first.
//
//   node src/login.js --host claude|codex [--work <dir>]
import { spawnSync } from "node:child_process";
import { parseArgs } from "node:util";
import { defaultWork, useWorkDirectory } from "./exec.js";
import { hostNamed } from "./hosts.js";

const { values: options } = parseArgs({
  options: {
    host: { type: "string" },
    work: { type: "string", default: defaultWork },
  },
});
const host = hostNamed(options.host ?? "");
if (!host.login) throw new Error(`${host.name} needs no sign-in`);
const { command, args, env } = host.login(useWorkDirectory(options.work));
const { status } = spawnSync(command, args, { env, stdio: "inherit" });
process.exitCode = status ?? 1;
