// A variant is one way of setting up what the agent gets. Each runs in a
// project and image of its own.
//
// projection: whether the PIFS source projection is mounted. Only with
//   PHARO_EVALS_PROJECTION=1: otherwise no variant mounts one.
// guideInContext: whether the project's OpenCode config loads pharo.AGENTS.md
//   into every session (`instructions`), instead of leaving the agent to
//   follow the AGENTS.md line that says to read it.
// mcpServer: whether the project's OpenCode config registers the plugin's
//   MCP server, `pharo-agent mcp`, so the image tools are the agent's own tools.
// standaloneMcp: Pharo MCP alone. The image serves MCP on this port and the
//   agent's project is what `pharo-mcp install --host opencode` leaves: no
//   plugin, no PLexus, no projection. The harness still makes and resets the
//   image through the plugin, in a project the agent never sees.
export const variants = {
  mcp: {
    id: "mcp",
    label: "MCP alone",
    description: "One image serving Pharo MCP on port 4000, and a project set up by pharo-mcp install --host opencode: with code mode off for that server, so the image tools are the agent's own tools; no plugin, PLexus or projection.",
    projection: false,
    guideInContext: false,
    standaloneMcp: { port: 4000, codemode: false },
  },
  "mcp-codemode": {
    id: "mcp-codemode",
    label: "MCP alone, code mode",
    description: "The same, with the OpenCode config exactly as pharo-mcp install writes it: OpenCode 2's code mode puts the image tools inside its JavaScript execute tool, found through search.",
    projection: false,
    guideInContext: false,
    standaloneMcp: { port: 4001 },
  },
  "plugin-mcp": {
    id: "plugin-mcp",
    label: "Plugin MCP server",
    description: "The plugin's MCP server, pharo-agent mcp, registered in the project's OpenCode config with code mode off, and no projection: what Claude Code users get, on OpenCode.",
    projection: false,
    guideInContext: false,
    mcpServer: true,
  },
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
    description: "The same as with PHARO_AGENT_PROJECTION=off: no projection, image tools through the CLI only.",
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
