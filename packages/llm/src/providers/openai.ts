import { LlmInvalidResponseError } from "../errors.js";
import { postJson, requireText, usageValue } from "../http.js";
import type {
  FetchLike,
  LlmClient,
  LlmGenerateRequest,
  LlmResponse
} from "../types.js";

interface OpenAiResponse {
  model?: unknown;
  status?: unknown;
  output?: Array<{
    type?: unknown;
    content?: Array<{ type?: unknown; text?: unknown }>;
  }>;
  usage?: {
    input_tokens?: unknown;
    output_tokens?: unknown;
  };
}

export class OpenAiClient implements LlmClient {
  readonly provider = "openai" as const;

  constructor(
    readonly model: string,
    private readonly _apiKey: string,
    private readonly _timeoutMs: number,
    private readonly _fetch: FetchLike = fetch
  ) {}

  async generate(request: LlmGenerateRequest): Promise<LlmResponse> {
    const instructions = request.messages
      .filter((message) => message.role === "system")
      .map((message) => message.content)
      .join("\n\n");
    const input = request.messages
      .filter((message) => message.role !== "system")
      .map((message) => ({ role: message.role, content: message.content }));

    const body: Record<string, unknown> = {
      model: this.model,
      input,
      max_output_tokens: request.maxOutputTokens ?? 1_024,
      store: false
    };
    if (instructions) {
      body.instructions = instructions;
    }
    if (request.responseSchema) {
      body.text = {
        format: {
          type: "json_schema",
          name: request.responseSchema.name,
          strict: true,
          schema: request.responseSchema.schema
        }
      };
    }
    if (this.model.startsWith("gpt-5.6")) {
      body.reasoning = { effort: "none" };
    }

    const { payload, latencyMs } = await postJson<OpenAiResponse>({
      url: "https://api.openai.com/v1/responses",
      provider: this.provider,
      headers: { authorization: `Bearer ${this._apiKey}` },
      body,
      timeoutMs: this._timeoutMs,
      fetchImpl: this._fetch
    });

    const text = payload.output
      ?.flatMap((item) => item.type === "message" ? item.content ?? [] : [])
      .filter((item) => item.type === "output_text")
      .map((item) => typeof item.text === "string" ? item.text : "")
      .join("\n");
    if (payload.status === "incomplete") {
      throw new LlmInvalidResponseError("OpenAI returned an incomplete response");
    }

    return {
      text: requireText(text, this.provider),
      provider: this.provider,
      model: typeof payload.model === "string" ? payload.model : this.model,
      inputTokens: usageValue(payload.usage?.input_tokens),
      outputTokens: usageValue(payload.usage?.output_tokens),
      latencyMs,
      finishReason: typeof payload.status === "string" ? payload.status : undefined
    };
  }
}
