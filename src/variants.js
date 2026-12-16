// A variant is one way of setting up what the agent gets. Each runs in a
// project of its own, with an image of its own.
//
// standaloneMcp: Pharo MCP alone. The image serves MCP on this port and the
//   agent's project is what `pharo-mcp install --host opencode` leaves.
// plugin: the project is what `pharo-agent install --host opencode` leaves:
//   the plugin's skills, and PLexus's server. Without it, and with neither
//   of the others, the project has PLexus's server alone.
// projection: PIFS alone. The image's code from the packages named is
//   mounted in the agent's project at `mount`, with PIFS's agent guide, and no
//   MCP server. Only with PHARO_EVALS_PROJECTION=1.
// codeMode: OpenCode's code mode stays on, with its JavaScript execute
//   tool. Every other variant has it off: see hostConfig.
export const variants = {
  mcp: {
    id: "mcp",
    label: "MCP alone",
    description: "One image serving Pharo MCP on port 4000, and a project set up by pharo-mcp install --host opencode, with code mode off for that server, so the image tools are the agent's own tools; no PLexus, plugin or projection.",
    standaloneMcp: { port: 4000, codemode: false },
  },
  "mcp-codemode": {
    id: "mcp-codemode",
    label: "MCP alone, code mode",
    description: "The same, with the OpenCode config exactly as pharo-mcp install writes it: OpenCode's code mode puts the image tools inside its JavaScript execute tool, found through search.",
    standaloneMcp: { port: 4001 },
    codeMode: true,
  },
  plexus: {
    id: "plexus",
    label: "PLexus alone",
    description: "plexus mcp registered in the project's OpenCode config with code mode off: the project's images, and the tools of each running one.",
  },
  plugin: {
    id: "plugin",
    label: "Plugin",
    description: "A project set up by pharo-agent install --host opencode, with code mode off for its server: the same server as PLexus alone, and the plugin's skills.",
    plugin: true,
  },
  pifs: {
    id: "pifs",
    label: "PIFS alone",
    description: "The image's Eval packages mounted in the project at pharo-image-fs/, with PIFS's own agent guide; no MCP server, so the mount and the host's file tools are all there is.",
    projection: { mount: "pharo-image-fs", packages: ["Eval"] },
  },
};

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
