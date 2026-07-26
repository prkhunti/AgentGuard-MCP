import { LlmInvalidResponseError } from "../errors.js";
import { postJson, requireText, usageValue } from "../http.js";
import type {
  FetchLike,
  LlmClient,
  LlmGenerateRequest,
  LlmResponse
} from "../types.js";

interface AnthropicResponse {
  model?: unknown;
  stop_reason?: unknown;
  content?: Array<{ type?: unknown; text?: unknown }>;
  usage?: {
    input_tokens?: unknown;
    output_tokens?: unknown;
  };
}

export class AnthropicClient implements LlmClient {
  readonly provider = "anthropic" as const;

  constructor(
    readonly model: string,
    private readonly _apiKey: string,
    private readonly _timeoutMs: number,
    private readonly _fetch: FetchLike = fetch
  ) {}

  async generate(request: LlmGenerateRequest): Promise<LlmResponse> {
    const system = request.messages
      .filter((message) => message.role === "system")
      .map((message) => message.content)
      .join("\n\n");
    const messages = request.messages
      .filter((message) => message.role !== "system")
      .map((message) => ({ role: message.role, content: message.content }));

    const body: Record<string, unknown> = {
      model: this.model,
      max_tokens: request.maxOutputTokens ?? 1_024,
      messages
    };
    if (system) {
      body.system = system;
    }
    if (request.responseSchema) {
      body.output_config = {
        effort: "low",
        format: {
          type: "json_schema",
          schema: request.responseSchema.schema
        }
      };
    }

    const { payload, latencyMs } = await postJson<AnthropicResponse>({
      url: "https://api.anthropic.com/v1/messages",
      provider: this.provider,
      headers: {
        "x-api-key": this._apiKey,
        "anthropic-version": "2023-06-01"
      },
      body,
      timeoutMs: this._timeoutMs,
      fetchImpl: this._fetch
    });

    if (payload.stop_reason === "refusal" || payload.stop_reason === "max_tokens") {
      throw new LlmInvalidResponseError(
        `Anthropic response stopped with ${payload.stop_reason}`
      );
    }
    const text = payload.content
      ?.filter((item) => item.type === "text")
      .map((item) => typeof item.text === "string" ? item.text : "")
      .join("\n");

    return {
      text: requireText(text, this.provider),
      provider: this.provider,
      model: typeof payload.model === "string" ? payload.model : this.model,
      inputTokens: usageValue(payload.usage?.input_tokens),
      outputTokens: usageValue(payload.usage?.output_tokens),
      latencyMs,
      finishReason: typeof payload.stop_reason === "string"
        ? payload.stop_reason
        : undefined
    };
  }
}
