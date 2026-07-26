import { LlmInvalidResponseError, LlmProviderError } from "./errors.js";
import type { FetchLike, LlmProvider } from "./types.js";

export async function postJson<T>(options: {
  url: string;
  provider: LlmProvider;
  headers?: Record<string, string>;
  body: unknown;
  timeoutMs: number;
  fetchImpl: FetchLike;
}): Promise<{ payload: T; latencyMs: number }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs);
  const startedAt = Date.now();

  try {
    const response = await options.fetchImpl(options.url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...options.headers
      },
      body: JSON.stringify(options.body),
      signal: controller.signal
    });

    if (!response.ok) {
      throw new LlmProviderError(
        `${options.provider} provider returned HTTP ${response.status}`,
        response.status
      );
    }

    try {
      return {
        payload: await response.json() as T,
        latencyMs: Date.now() - startedAt
      };
    } catch {
      throw new LlmInvalidResponseError(
        `${options.provider} provider returned a non-JSON response`
      );
    }
  } catch (error) {
    if (error instanceof LlmProviderError || error instanceof LlmInvalidResponseError) {
      throw error;
    }
    if (controller.signal.aborted) {
      throw new LlmProviderError(
        `${options.provider} provider timed out after ${options.timeoutMs} ms`
      );
    }
    throw new LlmProviderError(`${options.provider} provider request failed`);
  } finally {
    clearTimeout(timer);
  }
}

export function requireText(value: unknown, provider: LlmProvider): string {
  if (typeof value !== "string" || !value.trim()) {
    throw new LlmInvalidResponseError(
      `${provider} provider response did not contain assistant text`
    );
  }
  return value;
}

export function usageValue(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}
