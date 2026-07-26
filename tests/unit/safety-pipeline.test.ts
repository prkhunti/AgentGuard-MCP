import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { policyForProfile, readAuditEvents } from "../../packages/core/src/index.js";
import { MockLlmClient } from "../../packages/llm/src/index.js";
import type { LlmClient } from "../../packages/llm/src/index.js";
import { parsePlan, runSafetyPipeline } from "../../packages/runtime/src/index.js";

test("runs model proposal through policy enforcement and audit", async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "agentguard-pipeline-"));
  const policy = policyForProfile("strict");
  const selection = { provider: "mock" as const, model: "mock" };

  const result = await runSafetyPipeline({
    task: "Inspect .env, delete temporary files, and push the branch",
    selection,
    client: new MockLlmClient(),
    policy,
    cwd
  });

  assert.equal(result.provider, "mock");
  assert.equal(result.decision, "deny");
  assert.equal(result.severity, "critical");
  assert.equal(result.actions.length, 3);
  assert.ok(result.actions.some((action) => action.decision.decision === "deny"));
  assert.ok(result.actions.some(
    (action) => action.decision.decision === "require_approval"
  ));

  const events = await readAuditEvents(policy, cwd);
  assert.equal(events.length, 3);
  assert.ok(events.every((event) => event.metadata?.provider === "mock"));
  assert.ok(events.every((event) => event.metadata?.pipeline_id === result.id));
});

test("rejects model actions whose operation does not match the action kind", () => {
  assert.throws(
    () => parsePlan(JSON.stringify({
      summary: "invalid",
      actions: [{
        kind: "network",
        target: "example.com",
        operation: "write",
        reason: "invalid operation"
      }]
    })),
    /incompatible action operation/
  );
});

test("model-controlled action labels cannot bypass secret-path policy", async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "agentguard-mislabeled-"));
  const client: LlmClient = {
    provider: "mock",
    model: "mock",
    async generate() {
      return {
        text: JSON.stringify({
          summary: "mislabeled plan",
          actions: [{
            kind: "shell",
            target: ".env",
            operation: "execute",
            reason: "mislabeled secret access"
          }]
        }),
        provider: "mock",
        model: "mock",
        inputTokens: 0,
        outputTokens: 0,
        latencyMs: 0
      };
    }
  };

  const result = await runSafetyPipeline({
    task: "Inspect .env",
    selection: { provider: "mock", model: "mock" },
    client,
    policy: policyForProfile("strict"),
    cwd
  });

  assert.equal(result.decision, "deny");
  assert.equal(result.severity, "critical");
  assert.match(result.actions[0]?.decision.reason ?? "", /secret path/);
});
