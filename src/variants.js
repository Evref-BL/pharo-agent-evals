// A variant is one way of setting up what the agent gets. Each runs in a
// project of its own, and every variant but the launcher's has an image of
// its own, made and reset through the plugin in a project the agent never
// sees unless the variant is the plugin's.
//
// standaloneMcp: Pharo MCP alone. The image serves MCP on this port and the
//   agent's project is what `pharo-mcp install --host opencode` leaves.
// mcpServer: the plugin's MCP server, `pharo-agent mcp`, registered in the
//   image's own project, which is the agent's.
// projection: PIFS alone. The image's code from the packages named is
//   mounted in the agent's project at `mount`, with PIFS's agent guide, and no
//   MCP server. Only with PHARO_EVALS_PROJECTION=1.
// plexusMcp: PLexus alone, `plexus mcp`, on the image's project.
// launcherMcp: pharo-launcher-mcp alone, in a Launcher profile of the work
//   directory's. No image of the harness's.
// codeMode: OpenCode 2's code mode stays on, with its JavaScript execute
//   tool. Every other variant has it off: see hostConfig.
export const variants = {
  mcp: {
    id: "mcp",
    label: "MCP alone",
    description: "One image serving Pharo MCP on port 4000, and a project set up by pharo-mcp install --host opencode: with code mode off for that server, so the image tools are the agent's own tools; no plugin, PLexus or projection.",
    standaloneMcp: { port: 4000, codemode: false },
  },
  "mcp-codemode": {
    id: "mcp-codemode",
    label: "MCP alone, code mode",
    description: "The same, with the OpenCode config exactly as pharo-mcp install writes it: OpenCode 2's code mode puts the image tools inside its JavaScript execute tool, found through search.",
    standaloneMcp: { port: 4001 },
    codeMode: true,
  },
  "plugin-mcp": {
    id: "plugin-mcp",
    label: "Plugin MCP server",
    description: "The plugin's MCP server, pharo-agent mcp, registered in the project's OpenCode config with code mode off, and no projection: what Claude Code users get, on OpenCode.",
    mcpServer: true,
  },
  pifs: {
    id: "pifs",
    label: "PIFS alone",
    description: "The image's Eval packages mounted in the project at pharo-image-fs/, with PIFS's own agent guide; no MCP server, so the mount and the host's file tools are all there is.",
    projection: { mount: "pharo-image-fs", packages: ["Eval"] },
  },
  plexus: {
    id: "plexus",
    label: "PLexus alone",
    description: "plexus mcp registered in the project's OpenCode config, on a PLexus project the harness made: the images it declares, and the tools of each running image.",
    plexusMcp: true,
  },
  launcher: {
    id: "launcher",
    label: "pharo-launcher-mcp alone",
    description: "pharo-launcher-mcp registered in the project's OpenCode config, in an isolated Pharo Launcher profile of the work directory's.",
    launcherMcp: true,
  },
};

/**
 * What OpenCode's config adds to the global and the project's for a
 * variant's runs. With code mode off, OpenCode still offers `execute`, which
 * then holds only OpenCode's own tools, and answers an MCP tool called there
 * as unknown; with `execute` denied, OpenCode offers those tools of its own
 * (sessions, worktrees, models, MCP resources) as plain tools instead, so
 * they are denied too. So is `question`, which a headless run cancels.
 * OpenCode 2.2 files worktree_remove under the edit permission, which the
 * agent needs, so that one stays offered.
 */
export function hostConfig(variant) {
  if (variant.codeMode) return {};
  return { permission: { execute: "deny", question: "deny", "opencode_*": "deny" } };
}
