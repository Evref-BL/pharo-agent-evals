// A variant is one way of setting up what the agent gets. Each runs in a
// project and image of its own.
export const variants = {
  pifs: {
    id: "pifs",
    label: "With PIFS",
    description: "The plugin as it sets up an OpenCode project on macOS: image tools through the CLI, source mounted under .pharo-agent/mounts.",
    projection: true,
  },
  nopifs: {
    id: "nopifs",
    label: "Without PIFS",
    description: "The same, with the source projection stopped after the image starts, as on a platform without fuse-t: image tools through the CLI only.",
    projection: false,
  },
};
