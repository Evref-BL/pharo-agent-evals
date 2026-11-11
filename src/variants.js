// A variant is one way of setting up what the agent gets. Each runs in a
// project and image of its own.
//
// projection: whether the PIFS source projection stays mounted.
// guideInContext: whether the project's OpenCode config loads pharo.AGENTS.md
//   into every session (`instructions`), instead of leaving the agent to
//   follow the AGENTS.md line that says to read it.
export const variants = {
  pifs: {
    id: "pifs",
    label: "PIFS",
    description: "The plugin as it sets up an OpenCode project on macOS: image tools through the CLI, source mounted under .pharo-agent/mounts, and an AGENTS.md line saying to read pharo.AGENTS.md.",
    projection: true,
    guideInContext: false,
  },
  nopifs: {
    id: "nopifs",
    label: "No PIFS",
    description: "The same with the projection stopped once the image has started, as on a platform without fuse-t: image tools through the CLI only.",
    projection: false,
    guideInContext: false,
  },
  "pifs-guide": {
    id: "pifs-guide",
    label: "PIFS, guide loaded",
    description: "PIFS, with pharo.AGENTS.md loaded into the session by OpenCode's instructions setting.",
    projection: true,
    guideInContext: true,
  },
  "nopifs-guide": {
    id: "nopifs-guide",
    label: "No PIFS, guide loaded",
    description: "No PIFS, with pharo.AGENTS.md loaded into the session by OpenCode's instructions setting.",
    projection: false,
    guideInContext: true,
  },
};
