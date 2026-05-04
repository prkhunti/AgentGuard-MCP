import fs from "node:fs/promises";
import path from "node:path";
import { redactSecrets } from "./secrets.js";
import type { AgentGuardPolicy, AuditEvent, AuditSummary } from "./types.js";

export async function appendAuditEvent(
  policy: AgentGuardPolicy,
  cwd: string,
  event: Omit<AuditEvent, "timestamp">
): Promise<void> {
  const auditPath = resolveAuditPath(policy, cwd);
  await fs.mkdir(path.dirname(auditPath), { recursive: true });
  const timestamped: AuditEvent = {
    timestamp: new Date().toISOString(),
    ...event,
    subject: policy.audit.redact ? redactSecrets(event.subject) : event.subject,
    reason: policy.audit.redact ? redactSecrets(event.reason) : event.reason
  };
  await fs.appendFile(auditPath, `${JSON.stringify(timestamped)}\n`, "utf8");
}

export async function readAuditEvents(policy: AgentGuardPolicy, cwd: string): Promise<AuditEvent[]> {
  const auditPath = resolveAuditPath(policy, cwd);
  try {
    const raw = await fs.readFile(auditPath, "utf8");
    return raw
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => JSON.parse(line) as AuditEvent);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return [];
    }
    throw error;
  }
}

export function summarizeAuditEvents(events: AuditEvent[]): AuditSummary {
  const files = new Set<string>();
  const domains = new Set<string>();
  let shellCommands = 0;
  let secrets = 0;
  const blocked: AuditEvent[] = [];

  for (const event of events) {
    if (event.kind === "file") {
      files.add(event.subject);
    }
    if (event.kind === "shell") {
      shellCommands += 1;
    }
    if (event.kind === "network") {
      domains.add(event.subject);
    }
    if (event.metadata?.secret === true || event.severity === "critical") {
      secrets += event.metadata?.secret === true ? 1 : 0;
    }
    if (event.decision === "deny" && (event.severity === "high" || event.severity === "critical")) {
      blocked.push(event);
    }
  }

  return {
    filesTouched: files.size,
    shellCommands,
    externalDomains: domains.size,
    secrets,
    blockedRiskyActions: blocked.length,
    events: events.length,
    blocked
  };
}

export function renderAuditReport(summary: AuditSummary): string {
  const lines = [
    "# AgentGuard Audit Report",
    "",
    "Agent touched:",
    `- ${summary.filesTouched} files`,
    `- ${summary.shellCommands} shell commands`,
    `- ${summary.externalDomains} external domains`,
    `- ${summary.secrets} secrets`,
    `- ${summary.blockedRiskyActions} blocked risky actions`,
    "",
    `Total events: ${summary.events}`
  ];

  if (summary.blocked.length > 0) {
    lines.push("", "## Blocked Actions");
    for (const event of summary.blocked.slice(0, 20)) {
      lines.push(`- [${event.severity}] ${event.subject}: ${event.reason}`);
    }
  }

  return `${lines.join("\n")}\n`;
}

export function resolveAuditPath(policy: AgentGuardPolicy, cwd: string): string {
  return path.isAbsolute(policy.audit.path) ? policy.audit.path : path.resolve(cwd, policy.audit.path);
}
