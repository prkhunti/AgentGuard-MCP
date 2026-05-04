import http from "node:http";
import { fileURLToPath } from "node:url";
import path from "node:path";
import {
  appendAuditEvent,
  evaluateFileAccess,
  evaluateNetworkAccess,
  evaluateShellCommand,
  loadPolicy,
  readAuditEvents,
  renderAuditReport,
  summarizeAuditEvents
} from "../../../packages/core/src/index.js";
import type { AgentGuardPolicy, PolicyDecision } from "../../../packages/core/src/index.js";

interface ServerOptions {
  cwd: string;
  host: string;
  port: number;
  policy: AgentGuardPolicy;
}

export async function startHttpServer(options: ServerOptions): Promise<http.Server> {
  const server = http.createServer((request, response) => {
    void handleRequest(request, response, options).catch((error) => {
      writeJson(response, 500, { error: (error as Error).message });
    });
  });

  await new Promise<void>((resolve) => {
    server.listen(options.port, options.host, resolve);
  });

  return server;
}

async function handleRequest(
  request: http.IncomingMessage,
  response: http.ServerResponse,
  options: ServerOptions
): Promise<void> {
  const method = request.method ?? "GET";
  const url = new URL(request.url ?? "/", `http://${options.host}:${options.port}`);

  if (method === "GET" && url.pathname === "/health") {
    writeJson(response, 200, { ok: true, profile: options.policy.profile });
    return;
  }

  if (method === "GET" && url.pathname === "/v1/audit") {
    const summary = summarizeAuditEvents(await readAuditEvents(options.policy, options.cwd));
    const acceptsText = request.headers.accept?.includes("text/markdown");
    if (acceptsText) {
      response.writeHead(200, { "content-type": "text/markdown; charset=utf-8" });
      response.end(renderAuditReport(summary));
      return;
    }
    writeJson(response, 200, summary);
    return;
  }

  if (method === "POST" && url.pathname === "/v1/check/shell") {
    const body = await readJsonBody(request);
    const command = requireString(body.command, "command");
    const decision = evaluateShellCommand(command, options.policy);
    await recordDecision(options, "shell", command, decision, String(body.agent ?? "api"));
    writeJson(response, decision.decision === "deny" ? 403 : 200, decision);
    return;
  }

  if (method === "POST" && url.pathname === "/v1/check/file") {
    const body = await readJsonBody(request);
    const filePath = requireString(body.path, "path");
    const operation = String(body.operation ?? "read");
    const decision = evaluateFileAccess(filePath, options.policy, options.cwd, operation);
    await recordDecision(options, "file", filePath, decision, String(body.agent ?? "api"));
    writeJson(response, decision.decision === "deny" ? 403 : 200, decision);
    return;
  }

  if (method === "POST" && url.pathname === "/v1/check/network") {
    const body = await readJsonBody(request);
    const target = requireString(body.target, "target");
    const decision = evaluateNetworkAccess(target, options.policy);
    await recordDecision(options, "network", target, decision, String(body.agent ?? "api"));
    writeJson(response, decision.decision === "deny" ? 403 : 200, decision);
    return;
  }

  writeJson(response, 404, { error: "not_found" });
}

async function recordDecision(
  options: ServerOptions,
  kind: "shell" | "file" | "network",
  subject: string,
  decision: PolicyDecision,
  agent: string
): Promise<void> {
  await appendAuditEvent(options.policy, options.cwd, {
    kind,
    subject,
    decision: decision.decision,
    severity: decision.severity,
    reason: decision.reason,
    agent,
    metadata: {
      matched: decision.matched,
      secret: decision.severity === "critical" && decision.reason.toLowerCase().includes("secret")
    }
  });
}

async function readJsonBody(request: http.IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString("utf8");
  if (!raw.trim()) {
    return {};
  }
  return JSON.parse(raw) as Record<string, unknown>;
}

function writeJson(response: http.ServerResponse, status: number, payload: unknown): void {
  response.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(payload, null, 2));
}

function requireString(value: unknown, field: string): string {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`Missing required string field: ${field}`);
  }
  return value;
}

async function main(): Promise<void> {
  const cwd = process.cwd();
  const host = process.env.AGENTGUARD_HOST ?? "127.0.0.1";
  const port = Number(process.env.AGENTGUARD_PORT ?? "8765");
  const policy = await loadPolicy({
    cwd,
    policyPath: process.env.AGENTGUARD_POLICY
  });
  await startHttpServer({ cwd, host, port, policy });
  console.log(`AgentGuard API listening on http://${host}:${port}`);
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : "";
if (invokedPath && fileURLToPath(import.meta.url) === invokedPath) {
  void main().catch((error) => {
    console.error((error as Error).message);
    process.exitCode = 1;
  });
}
