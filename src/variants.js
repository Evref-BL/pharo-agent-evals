// A variant is one way of setting up what the agent gets. Each runs in a
// project of its own, with an image of its own.
//
// standaloneMcp: Pharo MCP alone. The agent's project is what
//   `pharo-mcp install --host <host>` leaves, and talks to the server of
//   the image without PLexus in between.
// plugin: the project is what `pharo-agent install --host <host>` leaves:
//   the plugin's skills, and PLexus's server. Without it, and with neither
//   of the others, the project has PLexus's server alone.
// codeMode: OpenCode's code mode stays on, with its JavaScript execute
//   tool. Every other variant has it off: see hostConfig.
// hosts: the agent hosts the variant runs in, when not all of them.
export const variants = {
  mcp: {
    id: "mcp",
    label: "MCP alone",
    description: "One image, and a project set up by pharo-mcp install for the host to talk to its MCP server; no PLexus or plugin. OpenCode's code mode is off for that server, so the image tools are the agent's own tools.",
    standaloneMcp: true,
  },
  "mcp-codemode": {
    id: "mcp-codemode",
    label: "MCP alone, code mode",
    description: "The same, with code mode as pharo-mcp install leaves it, on: OpenCode's code mode puts the image tools inside its JavaScript execute tool, found through search.",
    standaloneMcp: true,
    codeMode: true,
    hosts: ["opencode"],
  },
  plexus: {
    id: "plexus",
    label: "PLexus alone",
    description: "plexus mcp registered in the project's configuration, with OpenCode's code mode off: the project's images, and the tools of each running one.",
  },
  plugin: {
    id: "plugin",
    label: "Plugin",
    description: "The plugin, installed by pharo-agent install in OpenCode and Codex and loaded with --plugin-dir in Claude Code, with OpenCode's code mode off for its server: the same server as PLexus alone, and the plugin's skills.",
    plugin: true,
  },
};

/** Whether a variant runs in the host. */
export const runsIn = (variant, host) => !variant.hosts || variant.hosts.includes(host);

/** An OpenCode config file's content. */
export const opencodeConfig = (config) => ({ $schema: "https://opencode.ai/config.json", ...config });

/** Rules for OpenCode's config, in its order: the last one that matches a call decides. */
export const rules = (effect, action, resources = ["*"]) => resources.map((resource) => ({ action, resource, effect }));

/**
 * What a variant's runs add to config/opencode.json, which denies every tool
 * but those it names: a tool that a later OpenCode brings changes no run
 * until it is named there. Code mode needs its own tools back. Without it,
 * OpenCode would still offer `execute`, holding only tools of its own, and
 * with `execute` denied, those tools one by one.
 */
export function hostConfig(variant) {
  if (!variant.codeMode) return {};
  return { permissions: ["execute", "question", "opencode_*"].flatMap((action) => rules("allow", action)) };
}
