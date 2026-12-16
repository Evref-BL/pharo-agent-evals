// A reference solution, through the tools an agent has: the grader must pass on it.
import path from "node:path";

export async function solve({ agentDir, call }) {
  const notes = path.join(agentDir, "notes");
  await call("tool_call", { name: "repository_attach", arguments: { repository: "notes", location: notes, subdirectory: "src", packages: ["Eval-Notes"] } });
  await call("tool_call", { name: "repository_change_discard", arguments: { repository: "notes" } });
  await call("tool_call", { name: "repository_update", arguments: { repository: "notes", addPackages: ["Eval-Notes-Tests"] } });
  await call("method_compile", {
    class: "EvalNotebook", protocol: "searching",
    source: "search: aString\n\t\"The notes whose text contains aString, whatever its case.\"\n\n\t^ self notes select: [ :each | each text includesSubstring: aString caseSensitive: false ]",
  });
  await call("tool_call", { name: "repository_commit", arguments: { repository: "notes", message: "Make search ignore case" } });
  await call("tool_call", { name: "repository_identity_verify", arguments: { repository: "notes", isModified: false } });
  await call("tool_call", { name: "repository_create", arguments: { repository: "tags", location: path.join(agentDir, "tags"), subdirectory: "src", packages: ["Eval-Tags"] } });
  await call("tool_call", { name: "repository_export", arguments: { repository: "tags" } });
}
