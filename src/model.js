// The model a suite runs, as Ollama serves it. Ollama gives a model a context
// too short for an agent unless told, and OpenCode has no way to tell it, so
// the suite runs a variant of the model made here: the same weights, with a
// longer context.

const ollama = "http://localhost:11434";

async function ask(path, body) {
  const response = await fetch(`${ollama}${path}`, body && { method: "POST", body: JSON.stringify(body) });
  const answer = await response.json();
  if (!response.ok || answer.error) throw new Error(`Ollama ${path}: ${answer.error ?? response.status}`);
  return answer;
}

/** The name of a model's variant with a context of so many tokens. */
export function contextVariant(model, context) {
  const [name, tag = "latest"] = model.split(":");
  return `${name}:${tag}-ctx${context}`;
}

/**
 * Make the variant of a pulled model with the context given, and answer its
 * name with what a report should say of the model.
 */
export async function serveModel(model, context) {
  const shown = await ask("/api/show", { model }).catch((error) => {
    throw new Error(`${error.message}; \`ollama pull ${model}\` gets it, \`ollama list\` says what is there`);
  });
  if (!shown.capabilities?.includes("tools")) throw new Error(`${model} takes no tools`);
  const served = contextVariant(model, context);
  await ask("/api/create", { model: served, from: model, parameters: { num_ctx: context }, stream: false });
  const { models } = await ask("/api/tags");
  const listed = models.find((each) => each.name === model || each.name === `${model}:latest`);
  return {
    served,
    details: {
      model, context, digest: listed?.digest, details: shown.details, capabilities: shown.capabilities, parameters: shown.parameters ?? "",
      ollama: (await ask("/api/version")).version,
    },
  };
}
