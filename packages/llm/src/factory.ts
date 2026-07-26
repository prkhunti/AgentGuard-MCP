import { LlmConfigurationError } from "./errors.js";
import type { LlmRuntimeConfig } from "./config.js";
import type { FetchLike, LlmClient, ModelSpec } from "./types.js";
import { AnthropicClient } from "./providers/anthropic.js";
import { MockLlmClient } from "./providers/mock.js";
import { OllamaClient } from "./providers/ollama.js";
import { OpenAiCompatibleClient } from "./providers/openai-compatible.js";
import { OpenAiClient } from "./providers/openai.js";

export function createLlmClient(
  selection: ModelSpec,
  config: LlmRuntimeConfig,
  fetchImpl: FetchLike = fetch
): LlmClient {
  switch (selection.provider) {
    case "mock":
      return new MockLlmClient(selection.model);
    case "ollama":
      return new OllamaClient(
        selection.model,
        config.ollamaBaseUrl,
        config.requestTimeoutMs,
        fetchImpl
      );
    case "openai":
      if (!config.openaiApiKey) {
        throw new LlmConfigurationError(
          "OpenAI is not configured on this deployment"
        );
      }
      return new OpenAiClient(
        selection.model,
        config.openaiApiKey,
        config.requestTimeoutMs,
        fetchImpl
      );
    case "anthropic":
      if (!config.anthropicApiKey) {
        throw new LlmConfigurationError(
          "Anthropic is not configured on this deployment"
        );
      }
      return new AnthropicClient(
        selection.model,
        config.anthropicApiKey,
        config.requestTimeoutMs,
        fetchImpl
      );
    case "openai_compatible":
      if (!config.compatibleBaseUrl) {
        throw new LlmConfigurationError(
          "The OpenAI-compatible endpoint is not configured on this deployment"
        );
      }
      return new OpenAiCompatibleClient(
        selection.model,
        config.compatibleBaseUrl,
        config.compatibleApiKey,
        config.requestTimeoutMs,
        fetchImpl
      );
  }
}
