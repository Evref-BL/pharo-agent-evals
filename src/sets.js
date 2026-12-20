// A set is the tasks that measure one component, in tasks/<set>/. It runs
// under the variant that gives the agent that component alone, and counts
// its coverage against that component's own tools: `counts` names the
// source of the inventory's tools it counts (see inventory.js).
//
// also: other variants the set may run under, to compare surfaces. Their
// coverage is still counted against the set's own component. The plugin is
// one of these and has no set: it brings skills, and PLexus's server.
//
// template: the Pharo its images are made from, when the set needs one
// other than the default. `--template` still overrides it.
//
// The studies set is not a component's: it holds tasks people did in
// published studies, run as they ran them, to set agents beside the people's
// results. Its tasks need the Pharo version those people had, or the nearest
// one MCP runs on.
export const defaultTemplate = "14";

export const sets = {
  mcp: {
    id: "mcp",
    title: "Pharo MCP",
    variant: "mcp",
    also: ["mcp-codemode", "plexus", "plugin"],
    counts: "image",
  },
  plexus: {
    id: "plexus",
    title: "PLexus",
    variant: "plexus",
    also: ["plugin"],
    counts: "plexus",
  },
  studies: {
    id: "studies",
    title: "Debugging studies",
    variant: "mcp",
    also: ["mcp-codemode", "plexus", "plugin"],
    counts: "image",
    template: "10",
  },
};

/** The Pharo template a set's images are made from: the one asked for, the set's, or the default. */
export function setTemplate(set, asked) {
  return asked || set.template || defaultTemplate;
}

/** The variants a set runs under: its own, or those asked for that it accepts. */
export function setVariants(set, wanted) {
  if (!wanted) return [set.variant];
  return wanted.filter((id) => id === set.variant || (set.also ?? []).includes(id));
}
