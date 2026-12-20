// The disruption of a task, done while its run goes on.
import fs from "node:fs";

/**
 * Watch a run's events and, the first time the agent makes a call the
 * task's disruption waits for, do what it does: something moving out of the
 * agent's control while it works, such as its image closing.
 *
 * Each poll reads every whole line written so far: a host may write a call
 * and its answer as two events, apart in time, and a call counts once
 * answered. `read` is the host's reader of events, `interval` the
 * milliseconds between polls.
 */
export function watchForDisruption({ eventsFile, disruption, context, started, read, interval = 500 }) {
  if (!disruption) return { stop: async () => undefined };
  const record = { fired: false };
  let acting;
  const poll = () => {
    if (record.fired) return;
    // The file, or the files the host has made so far.
    const files = [typeof eventsFile === "function" ? eventsFile() : eventsFile].flat().filter(Boolean);
    const text = files.map((file) => { try { return fs.readFileSync(file, "utf8"); } catch { return ""; } }).join("\n");
    // A line still being written does not parse, and is left out.
    for (const call of read(text).calls) {
      if (!call.ok || !disruption.when(call)) continue;
      Object.assign(record, { fired: true, after: call.name, atMs: Date.now() - started });
      acting = Promise.resolve().then(() => disruption.act(context))
        .then((detail) => { record.detail = detail; }, (error) => { record.error = String(error.message ?? error).slice(0, 1000); });
      return;
    }
  };
  const timer = setInterval(poll, interval);
  return {
    // Call it as the run ends: it stops watching at once, then waits for
    // what the disruption is doing. The grading needs what the run left.
    stop: async () => {
      clearInterval(timer);
      await acting;
      return record;
    },
  };
}
