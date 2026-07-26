#!/usr/bin/env node
import fs from "node:fs/promises";
import path from "node:path";
import {
  appendAuditEvent,
  evaluateFileAccess,
  evaluateNetworkAccess,
  evaluateShellCommand,
  loadPolicy,
  readAuditEvents,
  renderAuditReport,
  resolveAuditPath,
  scanMcpConfigs,
  summarizeAuditEvents,
  writeDefaultPolicy
} from "../../../packages/core/src/index.js";
import type { AgentGuardPolicy, PolicyDecision, ScanFinding, Severity } from "../../../packages/core/src/index.js";
import {
  createLlmClient,
  describeModels,
  loadLlmRuntimeConfig
} from "../../../packages/llm/src/index.js";
import type { ModelDescriptor } from "../../../packages/llm/src/index.js";
import { startMcpServer } from "../../../packages/mcp/src/server.js";
import { runSafetyPipeline } from "../../../packages/runtime/src/index.js";
import type { PipelineResult } from "../../../packages/runtime/src/index.js";
import { startHttpServer } from "../../api/src/server.js";

type Flags = Record<string, string | boolean>;

const SEVERITY_RANK: Record<Severity, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
  info: 4
};

async function main(): Promise<void> {
  const [command = "help", ...args] = process.argv.slice(2);

  switch (command) {
    case "init":
      await initCommand(args);
      return;
    case "scan":
    case "scan-mcp-config":
      await scanCommand(args);
      return;
    case "run":
      await runCommand(args);
      return;
    case "audit":
      await auditCommand(args);
      return;
    case "check":
      await checkCommand(args);
      return;
    case "models":
      modelsCommand(args);
      return;
    case "pipeline":
      await pipelineCommand(args);
      return;
    case "help":
    case "--help":
    case "-h":
      printHelp();
      return;
    default:
      console.error(`Unknown command: ${command}`);
      printHelp();
      process.exitCode = 1;
  }
}

async function initCommand(args: string[]): Promise<void> {
  const { flags } = parseArgs(args);
  const cwd = process.cwd();
  const profile = String(flags.profile ?? "strict");
  const policyPath = path.resolve(cwd, String(flags.policy ?? "agentguard.yaml"));
  await writeDefaultPolicy(policyPath, profile, Boolean(flags.force));
  await fs.mkdir(path.resolve(cwd, ".agentguard"), { recursive: true });
  console.log(`Created ${path.relative(cwd, policyPath)} using the ${profile} profile.`);
}

async function scanCommand(args: string[]): Promise<void> {
  const { flags, positionals } = parseArgs(args);
  const cwd = process.cwd();
  const policy = await policyFromFlags(cwd, flags);
  const result = await scanMcpConfigs({
    cwd,
    policy,
    includeHome: flags["no-home"] !== true,
    explicitFiles: positionals
  });

  if (flags.json) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    printScanResult(result.scannedFiles, result.findings);
  }

  const failOn = flags["fail-on"] ? String(flags["fail-on"]) as Severity : undefined;
  if (failOn && result.findings.some((finding) => SEVERITY_RANK[finding.severity] <= SEVERITY_RANK[failOn])) {
    process.exitCode = 2;
  }
}

async function runCommand(args: string[]): Promise<void> {
  const { flags } = parseArgs(args);
  const cwd = process.cwd();
  const policy = await policyFromFlags(cwd, flags);
  const transport = String(flags.transport ?? "http");

  if (transport === "stdio" || flags.stdio === true) {
    await startMcpServer({ cwd, policy });
    return;
  }

  const host = String(flags.host ?? process.env.AGENTGUARD_HOST ?? "127.0.0.1");
  const port = Number(flags.port ?? process.env.AGENTGUARD_PORT ?? "8765");
  await startHttpServer({ cwd, host, port, policy });
  console.log(`AgentGuard policy API running on http://${host}:${port}`);
  console.log("Use --transport stdio when registering AgentGuard as an MCP server.");
}

async function auditCommand(args: string[]): Promise<void> {
  const { flags } = parseArgs(args);
  const cwd = process.cwd();
  const policy = await policyFromFlags(cwd, flags);
  const events = await readAuditEvents(policy, cwd);
  const summary = summarizeAuditEvents(events);

  if (flags.json) {
    console.log(JSON.stringify(summary, null, 2));
  } else {
    const report = renderAuditReport(summary);
    if (flags.output) {
      const outputPath = path.resolve(cwd, String(flags.output));
      await fs.mkdir(path.dirname(outputPath), { recursive: true });
      await fs.writeFile(outputPath, report, "utf8");
      console.log(`Wrote ${path.relative(cwd, outputPath)}`);
    } else {
      console.log(report.trimEnd());
      console.log(`\nAudit log: ${path.relative(cwd, resolveAuditPath(policy, cwd))}`);
    }
  }
}

async function checkCommand(args: string[]): Promise<void> {
  const { flags, positionals } = parseArgs(args);
  const cwd = process.cwd();
  const policy = await policyFromFlags(cwd, flags);
  const target = positionals[0];
  const value = positionals.slice(1).join(" ");

  if (!target || !value) {
    throw new Error("Usage: agentguard check <shell|file|network> <value>");
  }

  let decision: PolicyDecision;
  if (target === "shell") {
    decision = evaluateShellCommand(value, policy);
  } else if (target === "file") {
    decision = evaluateFileAccess(value, policy, cwd, String(flags.operation ?? "read"));
  } else if (target === "network") {
    decision = evaluateNetworkAccess(value, policy);
  } else {
    throw new Error(`Unknown check target: ${target}`);
  }

  await appendAuditEvent(policy, cwd, {
    kind: target,
    subject: value,
    decision: decision.decision,
    severity: decision.severity,
    reason: decision.reason,
    agent: String(flags.agent ?? "cli"),
    metadata: {
      matched: decision.matched,
      secret: decision.severity === "critical" && decision.reason.toLowerCase().includes("secret")
    }
  });

  console.log(JSON.stringify(decision, null, 2));
  if (decision.decision === "deny") {
    process.exitCode = 2;
  } else if (decision.decision === "require_approval") {
    process.exitCode = 3;
  }
}

function modelsCommand(args: string[]): void {
  const { flags } = parseArgs(args);
  const config = loadLlmRuntimeConfig();
  const models = describeModels(config);
  if (flags.json) {
    console.log(JSON.stringify({
      default: `${config.catalog.default.provider}::${config.catalog.default.model}`,
      models
    }, null, 2));
    return;
  }
  printModels(models);
}

async function pipelineCommand(args: string[]): Promise<void> {
  const { flags, positionals } = parseArgs(args);
  const task = positionals.join(" ").trim();
  if (!task) {
    throw new Error(
      "Usage: agentguard pipeline \"task\" [--provider mock --model mock]"
    );
  }

  const cwd = process.cwd();
  const policy = await policyFromFlags(cwd, flags);
  const config = loadLlmRuntimeConfig();
  const selection = config.catalog.resolve(
    flags.provider ? String(flags.provider) : undefined,
    flags.model ? String(flags.model) : undefined
  );
  const result = await runSafetyPipeline({
    task,
    selection,
    client: createLlmClient(selection, config),
    policy,
    cwd,
    agent: String(flags.agent ?? "cli-pipeline")
  });

  if (flags.json) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    printPipelineResult(result);
  }
}

async function policyFromFlags(cwd: string, flags: Flags): Promise<AgentGuardPolicy> {
  return loadPolicy({
    cwd,
    policyPath: flags.policy ? path.resolve(cwd, String(flags.policy)) : undefined,
    profile: flags.profile ? String(flags.profile) : undefined
  });
}

function printModels(models: ModelDescriptor[]): void {
  console.log("Configured model catalog:");
  for (const model of models) {
    const markers = [
      model.default ? "default" : undefined,
      model.local ? "local" : "hosted",
      model.configured ? "configured" : "unavailable"
    ].filter(Boolean).join(", ");
    console.log(`- ${model.id} (${markers})`);
  }
}

function printPipelineResult(result: PipelineResult): void {
  console.log(`Pipeline: ${result.id}`);
  console.log(`Model: ${result.provider}::${result.model}`);
  console.log(`Overall decision: ${result.decision} (${result.severity})`);
  console.log(`Summary: ${result.summary}`);
  console.log("\nProposed actions:");
  if (result.actions.length === 0) {
    console.log("- none");
  }
  for (const action of result.actions) {
    console.log(
      `- [${action.decision.decision}] ${action.kind}:${action.operation} ${action.target}`
    );
    console.log(`  ${action.decision.reason}`);
  }
  console.log(
    `\nUsage: ${result.usage.inputTokens} input, ${result.usage.outputTokens} output, `
      + `${result.usage.latencyMs} ms`
  );
}

function printScanResult(scannedFiles: string[], findings: ScanFinding[]): void {
  if (scannedFiles.length === 0) {
    console.log("No MCP config files found.");
  } else {
    console.log("Scanned MCP config files:");
    for (const file of scannedFiles) {
      console.log(`- ${file}`);
    }
  }

  if (findings.length === 0) {
    console.log("\nNo risky MCP configuration findings.");
    return;
  }

  console.log("\nFindings:");
  for (const finding of findings) {
    console.log(`- [${finding.severity}] ${finding.code} in ${finding.target}`);
    console.log(`  ${finding.message}`);
    console.log(`  Fix: ${finding.remediation}`);
  }
}

function parseArgs(args: string[]): { flags: Flags; positionals: string[] } {
  const flags: Flags = {};
  const positionals: string[] = [];

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg.startsWith("--")) {
      const [rawKey, inlineValue] = arg.slice(2).split("=", 2);
      if (inlineValue !== undefined) {
        flags[rawKey] = inlineValue;
        continue;
      }
      const next = args[index + 1];
      if (next && !next.startsWith("--")) {
        flags[rawKey] = next;
        index += 1;
      } else {
        flags[rawKey] = true;
      }
      continue;
    }
    positionals.push(arg);
  }

  return { flags, positionals };
}

function printHelp(): void {
  console.log(`AgentGuard MCP

Usage:
  agentguard init [--profile strict] [--policy agentguard.yaml] [--force]
  agentguard scan [--policy agentguard.yaml] [--fail-on high] [--json] [config-file ...]
  agentguard scan-mcp-config [same options as scan]
  agentguard run [--profile strict] [--transport http|stdio] [--host 127.0.0.1] [--port 8765]
  agentguard audit [--policy agentguard.yaml] [--json] [--output .agentguard/report.md]
  agentguard models [--json]
  agentguard pipeline "task" [--provider mock --model mock] [--json]
  agentguard check shell "npm test"
  agentguard check file .env
  agentguard check network github.com
`);
}

void main().catch((error) => {
  console.error((error as Error).message);
  process.exitCode = 1;
});
