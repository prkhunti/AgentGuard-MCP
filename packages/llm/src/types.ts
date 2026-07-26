export const LLM_PROVIDERS = [
  "mock",
  "ollama",
  "openai",
  "anthropic",
  "openai_compatible"
] as const;

export type LlmProvider = (typeof LLM_PROVIDERS)[number];
export type LlmMessageRole = "system" | "user" | "assistant";

export interface LlmMessage {
  role: LlmMessageRole;
  content: string;
}

export interface LlmJsonSchema {
  name: string;
  schema: Record<string, unknown>;
}

export interface LlmGenerateRequest {
  messages: LlmMessage[];
  maxOutputTokens?: number;
  responseSchema?: LlmJsonSchema;
}

export interface LlmResponse {
  text: string;
  provider: LlmProvider;
  model: string;
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
  finishReason?: string;
}

export interface LlmClient {
  readonly provider: LlmProvider;
  readonly model: string;
  generate(request: LlmGenerateRequest): Promise<LlmResponse>;
}

export interface ModelSpec {
  provider: LlmProvider;
  model: string;
}

export interface ModelDescriptor extends ModelSpec {
  id: string;
  label: string;
  local: boolean;
  configured: boolean;
  default: boolean;
}

export type FetchLike = (
  input: string | URL | Request,
  init?: RequestInit
) => Promise<Response>;
