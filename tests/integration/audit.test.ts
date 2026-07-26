import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  appendAuditEvent,
  policyForProfile,
  readAuditEvents,
  renderAuditReport,
  summarizeAuditEvents
} from "../../packages/core/src/index.js";

test("writes and summarizes an audit trail", async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "agentguard-audit-"));
  const policy = policyForProfile("strict");

  await appendAuditEvent(policy, cwd, {
    kind: "shell",
    subject: "rm -rf .",
    decision: "deny",
    severity: "critical",
    reason: "command matches denied shell pattern: rm -rf",
    metadata: {
      nested: {
        provider_message: "token=sk-testtesttesttesttesttesttest"
      }
    }
  });
  await appendAuditEvent(policy, cwd, {
    kind: "file",
    subject: "apps/cli/src/index.ts",
    decision: "allow",
    severity: "info",
    reason: "allowed"
  });

  const events = await readAuditEvents(policy, cwd);
  const summary = summarizeAuditEvents(events);
  const report = renderAuditReport(summary);

  assert.equal(events.length, 2);
  assert.equal(summary.filesTouched, 1);
  assert.equal(summary.shellCommands, 1);
  assert.equal(summary.blockedRiskyActions, 1);
  assert.match(report, /AgentGuard Audit Report/);
  assert.doesNotMatch(JSON.stringify(events), /sk-testtesttesttesttesttesttest/);
  assert.match(
    JSON.stringify(events),
    /\[REDACTED:(?:api_key|credential_assignment)\]/
  );
});
