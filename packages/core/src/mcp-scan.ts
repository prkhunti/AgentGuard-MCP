import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { detectSecretsInText } from "./secrets.js";
import type { AgentGuardPolicy, ScanFinding, ScanResult, Severity } from "./types.js";
import { matchesCommandPattern } from "./wildcard.js";

interface McpServerConfig {
  command?: string;
  args?: unknown[];
  env?: Record<string, unknown>;
  cwd?: string;
  [key: string]: unknown;
}

interface DiscoveredServer {
  name: string;
  config: McpServerConfig;
}

const CONFIG_CANDIDATES = [
  ".mcp.json",
  "mcp.json",
  ".cursor/mcp.json",
  ".cursor/settings.json",
  ".claude/mcp.json",
  ".vscode/mcp.json",
  ".vscode/settings.json",
  ".codex/config.toml",
  ".codex/config.json"
];

const HOME_CONFIG_CANDIDATES = [
  ".claude.json",
  ".claude/mcp.json",
  ".cursor/mcp.json",
  ".codex/config.toml",
  ".codex/config.json",
  "Library/Application Support/Claude/claude_desktop_config.json",
  ".config/Claude/claude_desktop_config.json"
];

export async function scanMcpConfigs(options: {
  cwd: string;
  policy: AgentGuardPolicy;
  includeHome?: boolean;
  explicitFiles?: string[];
}): Promise<ScanResult> {
  const configPaths = options.explicitFiles?.length
    ? options.explicitFiles.map((file) => path.resolve(options.cwd, file))
    : await discoverMcpConfigPaths(options.cwd, options.includeHome ?? true);

  const scannedFiles: string[] = [];
  const findings: ScanFinding[] = [];

  for (const configPath of configPaths) {
    try {
      const raw = await fs.readFile(configPath, "utf8");
      scannedFiles.push(configPath);
      if (configPath.endsWith(".json")) {
        findings.push(...inspectJsonConfig(configPath, raw, options.policy));
      } else {
        findings.push(...inspectTextConfig(configPath, raw, options.policy));
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        findings.push({
          file: configPath,
          target: configPath,
          severity: "medium",
          code: "config.unreadable",
          message: `Could not read MCP config: ${(error as Error).message}`,
          remediation: "Check file permissions and scan again."
        });
      }
    }
  }

  return { scannedFiles, findings: sortFindings(findings) };
}

export async function discoverMcpConfigPaths(cwd: string, includeHome = true): Promise<string[]> {
  const candidates = CONFIG_CANDIDATES.map((candidate) => path.resolve(cwd, candidate));
  if (includeHome) {
    candidates.push(...HOME_CONFIG_CANDIDATES.map((candidate) => path.resolve(os.homedir(), candidate)));
  }

  const unique = [...new Set(candidates)];
  const existing: string[] = [];
  for (const candidate of unique) {
    try {
      const stat = await fs.stat(candidate);
      if (stat.isFile()) {
        existing.push(candidate);
      }
    } catch {
      // Missing configs are normal.
    }
  }
  return existing;
}

function inspectJsonConfig(file: string, raw: string, policy: AgentGuardPolicy): ScanFinding[] {
  let json: unknown;
  try {
    json = JSON.parse(stripJsonComments(raw));
  } catch (error) {
    return [
      {
        file,
        target: file,
        severity: "medium",
        code: "config.invalid_json",
        message: `Could not parse JSON MCP config: ${(error as Error).message}`,
        remediation: "Fix the JSON syntax so AgentGuard can inspect MCP server entries."
      }
    ];
  }

  const servers = extractServers(json);
  return servers.flatMap((server) => inspectServer(file, server, policy));
}

function inspectTextConfig(file: string, raw: string, policy: AgentGuardPolicy): ScanFinding[] {
  const findings: ScanFinding[] = [];
  const lower = raw.toLowerCase();
  const secretHits = detectSecretsInText(raw);

  if (secretHits.length > 0) {
    findings.push(makeFinding(file, file, "critical", "config.secret_literal", [
      `Config appears to contain secret-like material: ${secretHits.join(", ")}.`,
      "Move credentials to a dedicated secret manager or environment variable outside the config."
    ]));
  }

  if (policy.mcp.flag_browser_automation && browserAutomationRisk(lower)) {
    findings.push(makeFinding(file, file, "high", "mcp.browser_automation", [
      "Config references browser automation tooling.",
      "Run browser MCP servers only behind an explicit profile with domain and data-access limits."
    ]));
  }

  if (policy.mcp.deny_unpinned_packages && /\b(?:npx|uvx|pipx|bunx)\b/.test(lower)) {
    findings.push(makeFinding(file, file, "high", "mcp.unpinned_package", [
      "Config launches a package-manager-backed MCP server that AgentGuard could not verify as pinned.",
      "Pin package names to exact versions and avoid @latest."
    ]));
  }

  return findings;
}

function extractServers(json: unknown): DiscoveredServer[] {
  const root = asRecord(json);
  if (!root) {
    return [];
  }

  const candidates = [
    root.mcpServers,
    root.servers,
    asRecord(root.mcp)?.servers,
    asRecord(root.mcp)?.mcpServers
  ];

  const discovered: DiscoveredServer[] = [];
  for (const candidate of candidates) {
    const servers = asRecord(candidate);
    if (!servers) {
      continue;
    }
    for (const [name, config] of Object.entries(servers)) {
      const serverConfig = asRecord(config);
      if (serverConfig) {
        discovered.push({ name, config: serverConfig as McpServerConfig });
      }
    }
  }
  return discovered;
}

function inspectServer(
  file: string,
  server: DiscoveredServer,
  policy: AgentGuardPolicy
): ScanFinding[] {
  const findings: ScanFinding[] = [];
  const command = String(server.config.command ?? "");
  const args = Array.isArray(server.config.args) ? server.config.args.map(String) : [];
  const joined = [server.name, command, ...args].join(" ");
  const lower = joined.toLowerCase();

  const deniedServer = policy.mcp.deny_servers.find((pattern) => matchesCommandPattern(joined, pattern));
  if (deniedServer) {
    findings.push(makeFinding(file, server.name, "critical", "mcp.denied_server", [
      `Server matches denied MCP policy pattern: ${deniedServer}.`,
      "Remove this server or move it behind a separately reviewed policy profile."
    ]));
  }

  if (policy.mcp.allow_servers.length > 0) {
    const allowed = policy.mcp.allow_servers.some((pattern) => matchesCommandPattern(joined, pattern));
    if (!allowed) {
      findings.push(makeFinding(file, server.name, "medium", "mcp.not_allowlisted", [
        "Server is not in the MCP allow list for this policy.",
        "Add the server to allow_servers only after reviewing its command, arguments, and access scope."
      ]));
    }
  }

  if (shellMcpRisk(command, args)) {
    findings.push(makeFinding(file, server.name, "critical", "mcp.shell_runtime", [
      "Server launches a general-purpose shell or inline runtime.",
      "Replace shell-backed server entries with a pinned package or a reviewed local executable."
    ]));
  }

  if (policy.mcp.deny_unpinned_packages && launchesUnpinnedPackage(command, args)) {
    findings.push(makeFinding(file, server.name, "high", "mcp.unpinned_package", [
      "Server is launched through a package manager without an exact package version.",
      "Pin the MCP server package to an exact version and avoid @latest."
    ]));
  }

  if (policy.mcp.flag_browser_automation && browserAutomationRisk(lower)) {
    findings.push(makeFinding(file, server.name, "high", "mcp.browser_automation", [
      "Server appears to expose browser automation.",
      "Restrict browser profile access, local-network access, and domains before enabling this server."
    ]));
  }

  if (policy.mcp.flag_broad_filesystem && broadFilesystemRisk(lower, args)) {
    findings.push(makeFinding(file, server.name, "high", "mcp.broad_filesystem", [
      "Server appears to expose broad filesystem access.",
      "Limit filesystem MCP servers to explicit project subdirectories and deny home, root, browser, and secret paths."
    ]));
  }

  const env = asRecord(server.config.env);
  if (env) {
    for (const [key, value] of Object.entries(env)) {
      if (/(token|secret|password|key|credential)/i.test(key) || detectSecretsInText(String(value)).length > 0) {
        findings.push(makeFinding(file, `${server.name}.env.${key}`, "high", "mcp.secret_env", [
          "Server configuration embeds a credential-like environment value.",
          "Move the value to a local secret manager or require explicit approval before exposing it to an MCP server."
        ]));
      }
    }
  }

  return findings;
}

function launchesUnpinnedPackage(command: string, args: string[]): boolean {
  const executable = path.basename(command).toLowerCase();
  if (!["npx", "uvx", "pipx", "bunx"].includes(executable)) {
    return false;
  }

  const packageArg = args.find((arg) => !arg.startsWith("-") && arg !== "run");
  if (!packageArg) {
    return true;
  }

  if (packageArg.endsWith("@latest")) {
    return true;
  }

  if (packageArg.startsWith("@")) {
    return packageArg.indexOf("@", 1) === -1;
  }

  return !packageArg.includes("@");
}

function shellMcpRisk(command: string, args: string[]): boolean {
  const executable = path.basename(command).toLowerCase();
  if (["sh", "bash", "zsh", "fish", "pwsh", "powershell"].includes(executable)) {
    return true;
  }
  return args.some((arg) => arg === "-c" || arg === "--eval" || arg === "-e");
}

function browserAutomationRisk(value: string): boolean {
  return /(playwright|puppeteer|selenium|browser|chrome|chromium|firefox)/i.test(value);
}

function broadFilesystemRisk(value: string, args: string[]): boolean {
  if (!/(filesystem|file-system|fs-server|server-filesystem)/i.test(value)) {
    return false;
  }
  return args.some((arg) => ["/", "~", os.homedir(), ".", ".."].includes(arg) || arg.startsWith("~/"));
}

function makeFinding(
  file: string,
  target: string,
  severity: Severity,
  code: string,
  parts: [string, string]
): ScanFinding {
  return {
    file,
    target,
    severity,
    code,
    message: parts[0],
    remediation: parts[1]
  };
}

function sortFindings(findings: ScanFinding[]): ScanFinding[] {
  const order: Record<Severity, number> = {
    critical: 0,
    high: 1,
    medium: 2,
    low: 3,
    info: 4
  };
  return findings.sort((left, right) => order[left.severity] - order[right.severity]);
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return undefined;
}

function stripJsonComments(raw: string): string {
  return raw.replace(/^\s*\/\/.*$/gm, "");
}
