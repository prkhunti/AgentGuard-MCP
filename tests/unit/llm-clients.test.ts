import assert from "node:assert/strict";
import test from "node:test";
import {
  AnthropicClient,
  OllamaClient,
  OpenAiClient,
  OpenAiCompatibleClient
} from "../../packages/llm/src/index.js";
import type {
  FetchLike,
  LlmGenerateRequest
} from "../../packages/llm/src/index.js";

const REQUEST: LlmGenerateRequest = {
  messages: [
    { role: "system", content: "Return a plan." },
    { role: "user", content: "Inspect the repository." }
  ],
  maxOutputTokens: 256,
  responseSchema: {
    name: "plan",
    schema: {
      type: "object",
      properties: {
        summary: { type: "string", minLength: 1, maxLength: 4_096 }
      },
      required: ["summary"],
      additionalProperties: false
    }
  }
};

test("OpenAI adapter uses Responses structured outputs and normalizes usage", async () => {
  let requestBody: Record<string, unknown> = {};
  const fetchImpl = jsonFetch({
    model: "gpt-5.6-terra-2026-07-01",
    status: "completed",
    output: [{
      type: "message",
      content: [{ type: "output_text", text: "{\"summary\":\"ok\"}" }]
    }],
    usage: { input_tokens: 12, output_tokens: 7 }
  }, (body) => {
    requestBody = body;
  });
  const client = new OpenAiClient("gpt-5.6-terra", "test-key", 5_000, fetchImpl);

  const response = await client.generate(REQUEST);

  assert.equal(response.text, "{\"summary\":\"ok\"}");
  assert.equal(response.inputTokens, 12);
  assert.equal(response.outputTokens, 7);
  assert.equal(requestBody.store, false);
  assert.deepEqual(requestBody.reasoning, { effort: "none" });
  assert.equal(
    ((requestBody.text as Record<string, unknown>).format as Record<string, unknown>).type,
    "json_schema"
  );
});

test("Anthropic adapter uses the native Messages structured-output contract", async () => {
  let requestBody: Record<string, unknown> = {};
  const fetchImpl = jsonFetch({
    model: "claude-sonnet-5",
    stop_reason: "end_turn",
    content: [{ type: "text", text: "{\"summary\":\"ok\"}" }],
    usage: { input_tokens: 10, output_tokens: 5 }
  }, (body) => {
    requestBody = body;
  });
  const client = new AnthropicClient("claude-sonnet-5", "test-key", 5_000, fetchImpl);

  const response = await client.generate(REQUEST);

  assert.equal(response.text, "{\"summary\":\"ok\"}");
  assert.equal(requestBody.system, "Return a plan.");
  const outputConfig = requestBody.output_config as Record<string, unknown>;
  const outputFormat = outputConfig.format as Record<string, unknown>;
  assert.equal(
    outputFormat.type,
    "json_schema"
  );
});

test("Ollama adapter uses the local chat endpoint without streaming", async () => {
  let requestBody: Record<string, unknown> = {};
  const fetchImpl = jsonFetch({
    model: "qwen2.5:1.5b-instruct",
    done_reason: "stop",
    message: { content: "{\"summary\":\"ok\"}" },
    prompt_eval_count: 9,
    eval_count: 4
  }, (body) => {
    requestBody = body;
  });
  const client = new OllamaClient(
    "qwen2.5:1.5b-instruct",
    "http://ollama:11434",
    5_000,
    fetchImpl
  );

  const response = await client.generate(REQUEST);

  assert.equal(response.text, "{\"summary\":\"ok\"}");
  assert.equal(requestBody.stream, false);
  assert.deepEqual(requestBody.format, {
    type: "object",
    properties: { summary: { type: "string" } },
    required: ["summary"],
    additionalProperties: false
  });
});

test("OpenAI-compatible adapter keeps endpoint configuration server-side", async () => {
  let requestUrl = "";
  const fetchImpl: FetchLike = async (input) => {
    requestUrl = String(input);
    return new Response(JSON.stringify({
      model: "provider-model",
      choices: [{
        finish_reason: "stop",
        message: { content: "{\"summary\":\"ok\"}" }
      }],
      usage: { prompt_tokens: 8, completion_tokens: 3 }
    }), {
      status: 200,
      headers: { "content-type": "application/json" }
    });
  };
  const client = new OpenAiCompatibleClient(
    "provider-model",
    "https://provider.example/v1",
    undefined,
    5_000,
    fetchImpl
  );

  const response = await client.generate(REQUEST);

  assert.equal(response.text, "{\"summary\":\"ok\"}");
  assert.equal(requestUrl, "https://provider.example/v1/chat/completions");
});

function jsonFetch(
  payload: unknown,
  capture?: (body: Record<string, unknown>) => void
): FetchLike {
  return async (_input, init) => {
    capture?.(JSON.parse(String(init?.body)) as Record<string, unknown>);
    return new Response(JSON.stringify(payload), {
      status: 200,
      headers: { "content-type": "application/json" }
    });
  };
}
