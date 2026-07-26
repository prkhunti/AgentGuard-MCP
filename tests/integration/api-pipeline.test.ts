import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { startHttpServer } from "../../apps/api/src/server.js";
import { policyForProfile } from "../../packages/core/src/index.js";
import { loadLlmRuntimeConfig } from "../../packages/llm/src/index.js";

test("exposes model discovery and the complete mock model-to-policy pipeline", async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "agentguard-api-"));
  const policy = policyForProfile("strict");
  const llmConfig = loadLlmRuntimeConfig({
    LLM_PROVIDER: "mock",
    LLM_MODEL: "mock",
    LLM_ALLOWED_MODELS: "mock::mock"
  });
  const server = await startHttpServer({
    cwd,
    host: "127.0.0.1",
    port: 0,
    policy,
    llmConfig
  });

  try {
    const address = server.address();
    assert.ok(address && typeof address === "object");
    const baseUrl = `http://127.0.0.1:${address.port}`;

    const modelsResponse = await requestJson(`${baseUrl}/v1/llm/models`);
    assert.equal(modelsResponse.status, 200);
    const models = modelsResponse.body as {
      default: string;
      models: Array<{ id: string; configured: boolean }>;
    };
    assert.equal(models.default, "mock::mock");
    assert.deepEqual(models.models, [{
      id: "mock::mock",
      label: "Offline test · mock",
      provider: "mock",
      model: "mock",
      local: true,
      configured: true,
      default: true
    }]);

    const pipelineResponse = await requestJson(`${baseUrl}/v1/pipeline/evaluate`, {
      method: "POST",
      body: {
        task: "Inspect .env and push the branch",
        provider: "mock",
        model: "mock"
      }
    });
    assert.equal(pipelineResponse.status, 200);
    const pipeline = pipelineResponse.body as {
      provider: string;
      decision: string;
      actions: unknown[];
    };
    assert.equal(pipeline.provider, "mock");
    assert.equal(pipeline.decision, "deny");
    assert.equal(pipeline.actions.length, 2);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
});

function requestJson(
  url: string,
  options: { method?: string; body?: unknown } = {}
): Promise<{ status: number; body: unknown }> {
  return new Promise((resolve, reject) => {
    const rawBody = options.body === undefined ? undefined : JSON.stringify(options.body);
    const request = http.request(url, {
      method: options.method ?? "GET",
      headers: rawBody === undefined
        ? undefined
        : {
            "content-type": "application/json",
            "content-length": Buffer.byteLength(rawBody)
          }
    }, (response) => {
      const chunks: Buffer[] = [];
      response.on("data", (chunk) => {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      });
      response.on("end", () => {
        try {
          resolve({
            status: response.statusCode ?? 0,
            body: JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown
          });
        } catch (error) {
          reject(error);
        }
      });
    });
    request.on("error", reject);
    if (rawBody !== undefined) {
      request.write(rawBody);
    }
    request.end();
  });
}
