export class LlmError extends Error {}

export class LlmConfigurationError extends LlmError {}

export class LlmProviderError extends LlmError {
  constructor(message: string, readonly status?: number) {
    super(message);
  }
}

export class LlmInvalidResponseError extends LlmError {}
