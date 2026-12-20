// Starts a host's own sign-in in the harness's directories, for the user to
// go through: the harness never writes or prints a credential. A suite of a
// model that needs one checks it first.
//
//   node src/login.js --host opencode|claude [--work <dir>]
//
// In OpenCode, pick the provider, then how: OpenAI, then ChatGPT, for a
// ChatGPT plan's models.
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
if (!options.host) throw new Error("name the host to sign in to: --host opencode or --host claude");
const host = hostNamed(options.host);
const { command, args, env } = host.login(useWorkDirectory(options.work));
const { status } = spawnSync(command, args, { env, stdio: "inherit" });
process.exitCode = status ?? 1;
