import { ModelCatalog, isLocalModel, modelId, modelLabel, parseModelSpecs } from "./catalog.js";
import { LlmConfigurationError } from "./errors.js";
import type { ModelDescriptor, ModelSpec } from "./types.js";

const DEFAULT_ALLOWED_MODELS = [
  "mock::mock",
  "ollama::qwen2.5:1.5b-instruct",
  "openai::gpt-5.6-terra",
  "anthropic::claude-sonnet-5"
].join(",");

export interface LlmRuntimeConfig {
  catalog: ModelCatalog;
  requestTimeoutMs: number;
  openaiApiKey?: string;
  anthropicApiKey?: string;
  ollamaBaseUrl: string;
  compatibleBaseUrl?: string;
  compatibleApiKey?: string;
}

export function loadLlmRuntimeConfig(
  environment: NodeJS.ProcessEnv = process.env
): LlmRuntimeConfig {
  const provider = environment.LLM_PROVIDER?.trim().toLowerCase() || "mock";
  const model = environment.LLM_MODEL?.trim() || "mock";
  const models = parseModelSpecs(
    environment.LLM_ALLOWED_MODELS?.trim() || DEFAULT_ALLOWED_MODELS
  );

  return {
    catalog: new ModelCatalog(models, {
      provider: parseModelSpecs(`${provider}::${model}`)[0].provider,
      model
    }),
    requestTimeoutMs: parseTimeout(environment.LLM_REQUEST_TIMEOUT_MS),
    openaiApiKey: nonEmpty(environment.OPENAI_API_KEY),
    anthropicApiKey: nonEmpty(environment.ANTHROPIC_API_KEY),
    ollamaBaseUrl: parseBaseUrl(
      environment.OLLAMA_BASE_URL || "http://ollama:11434",
      "OLLAMA_BASE_URL"
    ),
    compatibleBaseUrl: optionalBaseUrl(
      environment.OPENAI_COMPATIBLE_BASE_URL,
      "OPENAI_COMPATIBLE_BASE_URL"
    ),
    compatibleApiKey: nonEmpty(environment.OPENAI_COMPATIBLE_API_KEY)
  };
}

export function describeModels(config: LlmRuntimeConfig): ModelDescriptor[] {
  return config.catalog.models.map((model) => ({
    ...model,
    id: modelId(model),
    label: modelLabel(model),
    local: isLocalModel(model),
    configured: isModelConfigured(model, config),
    default: modelId(model) === modelId(config.catalog.default)
  }));
}

export function isModelConfigured(
  selection: ModelSpec,
  config: LlmRuntimeConfig
): boolean {
  switch (selection.provider) {
    case "mock":
    case "ollama":
      return true;
    case "openai":
      return Boolean(config.openaiApiKey);
    case "anthropic":
      return Boolean(config.anthropicApiKey);
    case "openai_compatible":
      return Boolean(config.compatibleBaseUrl);
  }
}

function parseTimeout(raw: string | undefined): number {
  if (raw === undefined || raw.trim() === "") {
    return 120_000;
  }
  const timeout = Number(raw);
  if (!Number.isInteger(timeout) || timeout < 1_000 || timeout > 600_000) {
    throw new LlmConfigurationError(
      "LLM_REQUEST_TIMEOUT_MS must be an integer between 1000 and 600000"
    );
  }
  return timeout;
}

function optionalBaseUrl(raw: string | undefined, name: string): string | undefined {
  const value = nonEmpty(raw);
  return value ? parseBaseUrl(value, name) : undefined;
}

function parseBaseUrl(raw: string, name: string): string {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      throw new Error("unsupported protocol");
    }
    return parsed.toString().replace(/\/$/, "");
  } catch {
    throw new LlmConfigurationError(`${name} must be a valid HTTP(S) URL`);
  }
}

function nonEmpty(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}
