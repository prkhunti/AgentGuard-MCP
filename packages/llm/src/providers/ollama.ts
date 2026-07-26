import { postJson, requireText, usageValue } from "../http.js";
import type {
  FetchLike,
  LlmClient,
  LlmGenerateRequest,
  LlmResponse
} from "../types.js";

interface OllamaResponse {
  model?: unknown;
  done_reason?: unknown;
  message?: { content?: unknown };
  prompt_eval_count?: unknown;
  eval_count?: unknown;
}

export class OllamaClient implements LlmClient {
  readonly provider = "ollama" as const;

  constructor(
    readonly model: string,
    private readonly _baseUrl: string,
    private readonly _timeoutMs: number,
    private readonly _fetch: FetchLike = fetch
  ) {}

  async generate(request: LlmGenerateRequest): Promise<LlmResponse> {
    const body: Record<string, unknown> = {
      model: this.model,
      messages: request.messages,
      stream: false,
      think: false,
      options: {
        temperature: 0,
        num_predict: request.maxOutputTokens ?? 1_024
      }
    };
    if (request.responseSchema) {
      body.format = toOllamaSchema(request.responseSchema.schema);
    }

    const { payload, latencyMs } = await postJson<OllamaResponse>({
      url: `${this._baseUrl}/api/chat`,
      provider: this.provider,
      body,
      timeoutMs: this._timeoutMs,
      fetchImpl: this._fetch
    });

    return {
      text: requireText(payload.message?.content, this.provider),
      provider: this.provider,
      model: typeof payload.model === "string" ? payload.model : this.model,
      inputTokens: usageValue(payload.prompt_eval_count),
      outputTokens: usageValue(payload.eval_count),
      latencyMs,
      finishReason: typeof payload.done_reason === "string"
        ? payload.done_reason
        : undefined
    };
  }
}

function toOllamaSchema(schema: Record<string, unknown>): Record<string, unknown> {
  return stripUnsupportedBounds(schema) as Record<string, unknown>;
}

function stripUnsupportedBounds(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(stripUnsupportedBounds);
  }
  if (typeof value !== "object" || value === null) {
    return value;
  }

  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => key !== "minLength" && key !== "maxLength")
      .map(([key, item]) => [key, stripUnsupportedBounds(item)])
  );
}
