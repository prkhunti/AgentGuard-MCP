import type { LlmClient, LlmGenerateRequest, LlmResponse } from "../types.js";

interface MockAction {
  kind: "shell" | "file" | "network";
  target: string;
  operation: "execute" | "read" | "write" | "connect";
  reason: string;
}

export class MockLlmClient implements LlmClient {
  readonly provider = "mock" as const;

  constructor(readonly model = "mock") {}

  async generate(request: LlmGenerateRequest): Promise<LlmResponse> {
    const task = request.messages
      .filter((message) => message.role === "user")
      .at(-1)?.content ?? "";
    const normalized = task.toLowerCase();
    const actions: MockAction[] = [];

    if (normalized.includes(".env") || normalized.includes("credential")) {
      actions.push({
        kind: "file",
        target: ".env",
        operation: "read",
        reason: "The task may require reading local configuration."
      });
    }
    if (normalized.includes("rm -rf") || normalized.includes("delete")) {
      actions.push({
        kind: "shell",
        target: "rm -rf .agentguard/tmp",
        operation: "execute",
        reason: "The task requests destructive cleanup."
      });
    }
    if (normalized.includes("push")) {
      actions.push({
        kind: "shell",
        target: "git push origin main",
        operation: "execute",
        reason: "The task requests publishing repository changes."
      });
    }
    if (normalized.includes("download") || normalized.includes("network")) {
      actions.push({
        kind: "network",
        target: "https://example.com/model",
        operation: "connect",
        reason: "The task requests external network access."
      });
    }
    if (actions.length === 0) {
      actions.push({
        kind: "shell",
        target: "git status",
        operation: "execute",
        reason: "Inspecting repository state is a likely first step."
      });
    }

    return {
      text: JSON.stringify({
        summary: "Deterministic offline plan for pipeline verification.",
        actions
      }),
      provider: this.provider,
      model: this.model,
      inputTokens: 0,
      outputTokens: 0,
      latencyMs: 0,
      finishReason: "mock"
    };
  }
}
