import assert from "node:assert/strict";
import test from "node:test";
import { contextVariant, serveModel } from "../src/model.js";

test("a model's variant with a longer context is named after it, its tag included", () => {
  assert.equal(contextVariant("qwen4:35b-a3b-q4_K_M", 65536), "qwen4:35b-a3b-q4_K_M-ctx65536");
  assert.equal(contextVariant("qwen4", 65536), "qwen4:latest-ctx65536");
});

test("a model without tools is refused, and a model Ollama does not have is said to be missing", async (t) => {
  const answer = (status, body) => ({ ok: status === 200, status, json: async () => body });
  t.mock.method(globalThis, "fetch", async (url, { body }) => (JSON.parse(body).model === "plain"
    ? answer(200, { capabilities: ["completion"] }) : answer(404, { error: "model 'gone' not found" })));
  await assert.rejects(serveModel("plain", 65536), /plain takes no tools/);
  await assert.rejects(serveModel("gone", 65536), /not found; `ollama pull gone`/);
});
