// The images of a variant: made, started, stopped, deleted and called through
// PLexus's library, in the evals' own PLexus home.
import { Images, callTool, plexusHome } from "@evref-bl/plexus";
import { unreleased } from "./exec.js";
import { resultText } from "./mcpClient.js";

/** The image a task starts with. */
export const imageId = "eval";

/** The images of a scope, or of every scope when none is named. */
export const imagesIn = (scope) => new Images({ ...(scope && { scope }), home: plexusHome() });

/** An image as PLexus lists it now, or undefined when there is none. */
export async function imageNamed(images, name) {
  return (await images.list()).find((each) => each.name === name);
}

/** Stop an image and delete it, whatever it was doing. */
export async function deleteImage(images, name) {
  // A stop refuses an image whose create never finished, and a delete takes
  // it; a delete refuses an image that still runs, and says so.
  await images.stop(name).catch(() => {});
  await images.delete(name);
}

/** Every image in scope, stopped and deleted. */
export async function deleteImages(images) {
  for (const { name } of await images.list()) await deleteImage(images, name);
}

/**
 * The image to copy for an MCP no release has: its template with that MCP
 * loaded, made once per commit and never started.
 */
async function unreleasedMcpImage(template) {
  const { commit, script } = unreleased.mcp;
  const images = imagesIn("unreleased");
  const name = `mcp-${commit.slice(0, 7)}-${template.replace(/[^A-Za-z0-9.]+/g, "_")}`.slice(0, 64);
  let image = await imageNamed(images, name);
  if (image && image.state !== "stopped") {
    await deleteImage(images, name);
    image = undefined;
  }
  return (image ?? await images.create(name, { template, script })).path;
}

/**
 * Make an image with the MCP under test: the release PLexus pins, or the
 * commit src/unreleased.js built.
 */
export async function createImage(images, name, template) {
  return images.create(name, unreleased.mcp ? { from: await unreleasedMcpImage(template) } : { template });
}

/** A call the image gave no answer to. */
export class Unanswered extends Error {}

/**
 * Call one tool of a running image and answer its text, failing on a tool
 * error. The call waits longer than the `timeoutSeconds` it gives, or for
 * `waitMs` at most.
 */
export async function callImage(images, tool, args = {}, { image = imageId, waitMs } = {}) {
  const result = await callTool(await images.endpoint(image), tool, args, waitMs && { signal: AbortSignal.timeout(waitMs) })
    .catch((error) => { throw new Unanswered(`${tool} in image ${image}: ${error.message}`, { cause: error }); });
  const text = resultText(result);
  if (result.isError) throw new Error(`${tool} failed: ${text}`);
  return text;
}
