// A set is the tasks that measure one component, in tasks/<set>/. It runs
// under the variant that gives the agent that component alone, and counts
// its coverage against that component's own tools: `counts` names the
// source of the inventory's tools it counts (see inventory.js).
//
// also: other variants the set may run under, to compare surfaces. Their
// coverage is still counted against the set's own component. The plugin is
// one of these and has no set: it brings skills, and PLexus's server.
export const sets = {
  mcp: {
    id: "mcp",
    title: "Pharo MCP",
    variant: "mcp",
    also: ["mcp-codemode", "plexus", "plugin"],
    counts: "image",
  },
  pifs: {
    id: "pifs",
    title: "PIFS",
    variant: "pifs",
    counts: "pifs",
  },
  plexus: {
    id: "plexus",
    title: "PLexus",
    variant: "plexus",
    also: ["plugin"],
    counts: "plexus",
  },
};

/** The variants a set runs under: its own, or those asked for that it accepts. */
export function setVariants(set, wanted) {
  if (!wanted) return [set.variant];
  return wanted.filter((id) => id === set.variant || (set.also ?? []).includes(id));
}
