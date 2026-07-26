import { LlmConfigurationError } from "./errors.js";
import { LLM_PROVIDERS } from "./types.js";
import type { LlmProvider, ModelSpec } from "./types.js";

const SUPPORTED_PROVIDERS = new Set<string>(LLM_PROVIDERS);

export class ModelCatalog {
  readonly models: readonly ModelSpec[];
  readonly default: ModelSpec;
  private readonly _modelsById: Map<string, ModelSpec>;

  constructor(models: readonly ModelSpec[], defaultModel: ModelSpec) {
    if (models.length === 0) {
      throw new LlmConfigurationError("LLM_ALLOWED_MODELS must contain at least one model");
    }

    this.models = models;
    this._modelsById = new Map(models.map((model) => [modelId(model), model]));
    const configuredDefault = this._modelsById.get(modelId(defaultModel));
    if (!configuredDefault) {
      throw new LlmConfigurationError(
        `Default model ${modelId(defaultModel)} is not present in LLM_ALLOWED_MODELS`
      );
    }
    this.default = configuredDefault;
  }

  resolve(provider?: string, model?: string): ModelSpec {
    if (provider === undefined && model === undefined) {
      return this.default;
    }
    if (!provider?.trim() || !model?.trim()) {
      throw new LlmConfigurationError(
        "Both provider and model are required when selecting an LLM"
      );
    }

    const requested = `${provider.trim().toLowerCase()}::${model.trim()}`;
    const selection = this._modelsById.get(requested);
    if (!selection) {
      throw new LlmConfigurationError(
        `Model ${requested} is not enabled by this deployment`
      );
    }
    return selection;
  }
}

export function parseModelSpecs(value: string): ModelSpec[] {
  const specs: ModelSpec[] = [];
  const seen = new Set<string>();

  for (const rawEntry of value.split(",")) {
    const entry = rawEntry.trim();
    if (!entry) {
      continue;
    }

    const separator = entry.indexOf("::");
    const provider = entry.slice(0, separator).trim().toLowerCase();
    const model = entry.slice(separator + 2).trim();
    if (separator < 1 || !model) {
      throw new LlmConfigurationError(
        `Invalid LLM model entry ${JSON.stringify(entry)}; expected provider::model`
      );
    }
    if (!SUPPORTED_PROVIDERS.has(provider)) {
      throw new LlmConfigurationError(
        `Unsupported LLM provider ${JSON.stringify(provider)}`
      );
    }

    const spec = { provider: provider as LlmProvider, model };
    const id = modelId(spec);
    if (!seen.has(id)) {
      specs.push(spec);
      seen.add(id);
    }
  }

  if (specs.length === 0) {
    throw new LlmConfigurationError("LLM_ALLOWED_MODELS must contain at least one model");
  }
  return specs;
}

export function modelId(model: ModelSpec): string {
  return `${model.provider}::${model.model}`;
}

export function modelLabel(model: ModelSpec): string {
  const providerLabels: Record<LlmProvider, string> = {
    mock: "Offline test",
    ollama: "Local Ollama",
    openai: "OpenAI",
    anthropic: "Anthropic",
    openai_compatible: "Compatible API"
  };
  return `${providerLabels[model.provider]} · ${model.model}`;
}

export function isLocalModel(model: ModelSpec): boolean {
  return model.provider === "mock" || model.provider === "ollama";
}
