import assert from "node:assert/strict";
import test from "node:test";
import {
  LlmConfigurationError,
  createLlmClient,
  describeModels,
  loadLlmRuntimeConfig
} from "../../packages/llm/src/index.js";

test("loads a server-controlled model catalog and reports availability", () => {
  const config = loadLlmRuntimeConfig({
    LLM_PROVIDER: "mock",
    LLM_MODEL: "mock",
    LLM_ALLOWED_MODELS: [
      "mock::mock",
      "ollama::qwen2.5:1.5b-instruct",
      "openai::gpt-5.6-terra"
    ].join(","),
    OPENAI_API_KEY: "test-only-key",
    OLLAMA_BASE_URL: "http://ollama:11434"
  });

  const models = describeModels(config);
  assert.equal(models.length, 3);
  assert.equal(models[0].default, true);
  assert.equal(models[1].local, true);
  assert.equal(models[2].configured, true);
});

test("rejects model selections outside the deployment allowlist", () => {
  const config = loadLlmRuntimeConfig({
    LLM_PROVIDER: "mock",
    LLM_MODEL: "mock",
    LLM_ALLOWED_MODELS: "mock::mock"
  });

  assert.throws(
    () => config.catalog.resolve("openai", "gpt-5.6-terra"),
    LlmConfigurationError
  );
});

test("does not construct a hosted client without its server credential", () => {
  const config = loadLlmRuntimeConfig({
    LLM_PROVIDER: "openai",
    LLM_MODEL: "gpt-5.6-terra",
    LLM_ALLOWED_MODELS: "openai::gpt-5.6-terra"
  });
  const selection = config.catalog.resolve();

  assert.throws(() => createLlmClient(selection, config), LlmConfigurationError);
});
