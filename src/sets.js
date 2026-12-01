// A set is the tasks that measure one component, in tasks/<set>/. It runs
// under the variant that gives the agent that component alone, and counts
// its coverage against that component's own tools: `counts` names the
// source of the inventory's tools it counts (see inventory.js).
//
// also: other variants the set may run under, to compare surfaces. Their
// coverage is still counted against the set's own component.
export const sets = {
  mcp: {
    id: "mcp",
    title: "Pharo MCP",
    variant: "mcp",
    also: ["mcp-codemode", "plugin-mcp"],
    counts: "image",
  },
  pifs: {
    id: "pifs",
    title: "PIFS",
    variant: "pifs",
    counts: "pifs",
  },
  launcher: {
    id: "launcher",
    title: "pharo-launcher-mcp",
    variant: "launcher",
    counts: "launcher",
  },
  plexus: {
    id: "plexus",
    title: "PLexus",
    variant: "plexus",
    counts: "plexus",
  },
  plugin: {
    id: "plugin",
    title: "Plugin MCP server",
    variant: "plugin-mcp",
    counts: "plugin",
  },
};

/** The variants a set runs under: its own, or those asked for that it accepts. */
export function setVariants(set, wanted) {
  if (!wanted) return [set.variant];
  return wanted.filter((id) => id === set.variant || (set.also ?? []).includes(id));
}
