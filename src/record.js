// What a suite records of itself when it starts, and what a resume may
// change of it: runs of two versions, models, time limits or
// configurations must never be counted together.

/** Where two records of a suite's settings differ, as lines to read. */
export function differences(recorded, now) {
  const flat = (value, at = "") => (value && typeof value === "object"
    ? Object.entries(value).flatMap(([key, each]) => flat(each, at ? `${at}.${key}` : key)) : [[at, value]]);
  const [was, is] = [Object.fromEntries(flat(recorded)), Object.fromEntries(flat(now))];
  return [...new Set([...Object.keys(was), ...Object.keys(is)])].filter((key) => was[key] !== is[key]).map((key) => `${key}: ${was[key]}, now ${is[key]}`);
}

const settings = ({ set, template, timeoutSeconds, versions, tasksDigest, configDigest }) => ({ set, template, timeoutSeconds, versions, tasksDigest, configDigest });

/** The record of a suite resumed: its own, with the variants and tasks that are new to it. */
export function resumed(recorded, now) {
  const changed = differences(settings(recorded), settings(now));
  if (changed.length) throw new Error(`suite ${recorded.id} started with other settings; give this one another --suite:\n${changed.join("\n")}`);
  const added = (key) => [...recorded[key], ...now[key].filter((each) => !recorded[key].some((known) => known.id === each.id))];
  return { ...recorded, repeats: Math.max(recorded.repeats, now.repeats), variants: added("variants"), tasks: added("tasks") };
}

/**
 * Why a run says nothing of the agent, or undefined when it does: a usage
 * limit stopped it, another model answered, the model failed or stopped
 * answering, or the host did. Such a run is no failure of the agent's, and
 * must not be recorded as one. A model that takes the whole time limit, or
 * whose answers never end, is the agent's failure.
 *
 * `asked` is the model the suite runs, when the host says which answered,
 * and `answersAs` whether a model that answered is that one. `beyond` names
 * what the host offered the agent that a run must not have.
 */
export function notMeasured({ exitCode, timedOut }, trace, { host = "OpenCode", asked, answersAs = (a, b) => a === b, beyond = () => [] } = {}) {
  if (trace.limit) return `a usage limit is reached: ${trace.limit}`;
  const others = asked ? (trace.models ?? []).filter((model) => !answersAs(model, asked)) : [];
  if (others.length) return `${others.join(", ")} answered, not ${asked}`;
  const extra = beyond(trace);
  if (extra.length) return `${host} offered ${extra.join(", ")}, which a run must not have`;
  const last = trace.errors.at(-1);
  if (last?.type === "output-limit" || trace.contextFull) return undefined;
  if (trace.endedRetrying) return "the model stopped answering";
  // A run stopped at the time limit may end in an error its stop caused.
  if (timedOut) return undefined;
  if (trace.hostError) return `${host} ended with an error: ${trace.hostError}`;
  if (exitCode !== 0 || !trace.steps || trace.noResult) {
    return `${host} exited ${exitCode} after ${trace.steps} steps${last ? `: ${last.message}` : ""}`;
  }
  return undefined;
}
