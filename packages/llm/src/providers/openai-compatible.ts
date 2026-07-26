import { postJson, requireText, usageValue } from "../http.js";
import type {
  FetchLike,
  LlmClient,
  LlmGenerateRequest,
  LlmResponse
} from "../types.js";

interface CompatibleResponse {
  model?: unknown;
  choices?: Array<{
    finish_reason?: unknown;
    message?: { content?: unknown };
  }>;
  usage?: {
    prompt_tokens?: unknown;
    completion_tokens?: unknown;
  };
}

export class OpenAiCompatibleClient implements LlmClient {
  readonly provider = "openai_compatible" as const;

  constructor(
    readonly model: string,
    private readonly _baseUrl: string,
    private readonly _apiKey: string | undefined,
    private readonly _timeoutMs: number,
    private readonly _fetch: FetchLike = fetch
  ) {}

  async generate(request: LlmGenerateRequest): Promise<LlmResponse> {
    const headers = this._apiKey
      ? { authorization: `Bearer ${this._apiKey}` }
      : undefined;
    const body: Record<string, unknown> = {
      model: this.model,
      messages: request.messages,
      max_tokens: request.maxOutputTokens ?? 1_024
    };
    if (request.responseSchema) {
      body.response_format = { type: "json_object" };
    }

    const { payload, latencyMs } = await postJson<CompatibleResponse>({
      url: `${this._baseUrl}/chat/completions`,
      provider: this.provider,
      headers,
      body,
      timeoutMs: this._timeoutMs,
      fetchImpl: this._fetch
    });
    const choice = payload.choices?.[0];

    return {
      text: requireText(choice?.message?.content, this.provider),
      provider: this.provider,
      model: typeof payload.model === "string" ? payload.model : this.model,
      inputTokens: usageValue(payload.usage?.prompt_tokens),
      outputTokens: usageValue(payload.usage?.completion_tokens),
      latencyMs,
      finishReason: typeof choice?.finish_reason === "string"
        ? choice.finish_reason
        : undefined
    };
  }
}
