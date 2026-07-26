import readline from "node:readline";
import {
  appendAuditEvent,
  evaluateFileAccess,
  evaluateNetworkAccess,
  evaluateShellCommand,
  readAuditEvents,
  renderAuditReport,
  summarizeAuditEvents
} from "../../core/src/index.js";
import type { AgentGuardPolicy, PolicyDecision } from "../../core/src/index.js";
import {
  createLlmClient,
  loadLlmRuntimeConfig
} from "../../llm/src/index.js";
import type { LlmRuntimeConfig } from "../../llm/src/index.js";
import { runSafetyPipeline } from "../../runtime/src/index.js";

interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

interface ToolCallParams {
  name?: string;
  arguments?: Record<string, unknown>;
}

export async function startMcpServer(options: {
  cwd: string;
  policy: AgentGuardPolicy;
  llmConfig?: LlmRuntimeConfig;
}): Promise<void> {
  const runtimeOptions = {
    ...options,
    llmConfig: options.llmConfig ?? loadLlmRuntimeConfig()
  };
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    terminal: false
  });

  rl.on("line", (line) => {
    void handleLine(line, runtimeOptions).catch((error) => {
      writeError(null, -32603, (error as Error).message);
    });
  });
}

async function handleLine(
  line: string,
  options: { cwd: string; policy: AgentGuardPolicy; llmConfig: LlmRuntimeConfig }
): Promise<void> {
  if (!line.trim()) {
    return;
  }

  let request: JsonRpcRequest;
  try {
    request = JSON.parse(line) as JsonRpcRequest;
  } catch {
    writeError(null, -32700, "Parse error");
    return;
  }

  if (request.id === undefined && request.method.startsWith("notifications/")) {
    return;
  }

  switch (request.method) {
    case "initialize":
      writeResult(request.id, {
        protocolVersion: "2024-11-05",
        capabilities: {
          tools: {}
        },
        serverInfo: {
          name: "agentguard-mcp",
          version: "0.1.0"
        }
      });
      return;
    case "ping":
      writeResult(request.id, {});
      return;
    case "tools/list":
      writeResult(request.id, {
        tools: [
          {
            name: "agentguard_check_shell",
            description: "Classify a shell command against the active AgentGuard policy.",
            inputSchema: {
              type: "object",
              properties: {
                command: { type: "string" },
                agent: { type: "string" }
              },
              required: ["command"]
            }
          },
          {
            name: "agentguard_check_file",
            description: "Classify a filesystem read/write target against the active AgentGuard policy.",
            inputSchema: {
              type: "object",
              properties: {
                path: { type: "string" },
                operation: { type: "string", default: "read" },
                agent: { type: "string" }
              },
              required: ["path"]
            }
          },
          {
            name: "agentguard_check_network",
            description: "Classify an outbound network domain or URL against the active AgentGuard policy.",
            inputSchema: {
              type: "object",
              properties: {
                target: { type: "string" },
                agent: { type: "string" }
              },
              required: ["target"]
            }
          },
          {
            name: "agentguard_audit_summary",
            description: "Return a Markdown audit summary for the active AgentGuard audit log.",
            inputSchema: {
              type: "object",
              properties: {}
            }
          },
          {
            name: "agentguard_evaluate_task",
            description: "Ask an allowlisted LLM to propose task actions, then evaluate them with deterministic AgentGuard policy. No action is executed.",
            inputSchema: {
              type: "object",
              properties: {
                task: { type: "string" },
                provider: { type: "string" },
                model: { type: "string" },
                agent: { type: "string" }
              },
              required: ["task"]
            }
          }
        ]
      });
      return;
    case "tools/call":
      await handleToolCall(request, options);
      return;
    default:
      writeError(request.id, -32601, `Method not found: ${request.method}`);
  }
}

async function handleToolCall(
  request: JsonRpcRequest,
  options: { cwd: string; policy: AgentGuardPolicy; llmConfig: LlmRuntimeConfig }
): Promise<void> {
  const params = (request.params ?? {}) as ToolCallParams;
  const args = params.arguments ?? {};

  if (params.name === "agentguard_check_shell") {
    const command = requireString(args.command, "command");
    const decision = evaluateShellCommand(command, options.policy);
    await writeDecisionAudit(options, "shell", command, decision, String(args.agent ?? "mcp"));
    writeToolResult(request.id, decision);
    return;
  }

  if (params.name === "agentguard_check_file") {
    const filePath = requireString(args.path, "path");
    const operation = String(args.operation ?? "read");
    const decision = evaluateFileAccess(filePath, options.policy, options.cwd, operation);
    await writeDecisionAudit(options, "file", filePath, decision, String(args.agent ?? "mcp"));
    writeToolResult(request.id, decision);
    return;
  }

  if (params.name === "agentguard_check_network") {
    const target = requireString(args.target, "target");
    const decision = evaluateNetworkAccess(target, options.policy);
    await writeDecisionAudit(options, "network", target, decision, String(args.agent ?? "mcp"));
    writeToolResult(request.id, decision);
    return;
  }

  if (params.name === "agentguard_audit_summary") {
    const summary = summarizeAuditEvents(await readAuditEvents(options.policy, options.cwd));
    writeResult(request.id, {
      content: [{ type: "text", text: renderAuditReport(summary) }]
    });
    return;
  }

  if (params.name === "agentguard_evaluate_task") {
    const selection = options.llmConfig.catalog.resolve(
      optionalString(args.provider, "provider"),
      optionalString(args.model, "model")
    );
    const result = await runSafetyPipeline({
      task: requireString(args.task, "task"),
      selection,
      client: createLlmClient(selection, options.llmConfig),
      policy: options.policy,
      cwd: options.cwd,
      agent: optionalString(args.agent, "agent") ?? "mcp-pipeline"
    });
    writeResult(request.id, {
      content: [{ type: "text", text: JSON.stringify(result, null, 2) }]
    });
    return;
  }

  writeError(request.id, -32602, `Unknown tool: ${String(params.name)}`);
}

async function writeDecisionAudit(
  options: { cwd: string; policy: AgentGuardPolicy },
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

function writeToolResult(id: JsonRpcRequest["id"], decision: PolicyDecision): void {
  writeResult(id, {
    content: [{ type: "text", text: JSON.stringify(decision, null, 2) }],
    isError: decision.decision === "deny"
  });
}

function writeResult(id: JsonRpcRequest["id"], result: unknown): void {
  if (id === undefined) {
    return;
  }
  process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", id, result })}\n`);
}

function writeError(id: JsonRpcRequest["id"], code: number, message: string): void {
  process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", id, error: { code, message } })}\n`);
}

function requireString(value: unknown, field: string): string {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`Missing required string argument: ${field}`);
  }
  return value;
}

function optionalString(value: unknown, field: string): string | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }
  return requireString(value, field);
}
