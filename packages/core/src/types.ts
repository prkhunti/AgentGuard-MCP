export type Decision = "allow" | "require_approval" | "deny";
export type Severity = "info" | "low" | "medium" | "high" | "critical";

export interface FilesystemPolicy {
  default: Decision;
  allow: string[];
  deny: string[];
  max_read_bytes?: number;
}

export interface ShellPolicy {
  default: Decision;
  allow: string[];
  require_approval: string[];
  deny: string[];
}

export interface NetworkPolicy {
  default: Decision;
  allow_domains: string[];
  deny_domains: string[];
}

export interface McpPolicy {
  deny_unpinned_packages: boolean;
  flag_browser_automation: boolean;
  flag_broad_filesystem: boolean;
  allow_servers: string[];
  deny_servers: string[];
}

export interface AuditPolicy {
  path: string;
  redact: boolean;
}

export interface AgentGuardPolicy {
  profile: string;
  filesystem: FilesystemPolicy;
  shell: ShellPolicy;
  network: NetworkPolicy;
  mcp: McpPolicy;
  audit: AuditPolicy;
}

export interface PolicyDecision {
  decision: Decision;
  severity: Severity;
  reason: string;
  matched?: string;
  findings?: string[];
}

export interface AuditEvent {
  timestamp: string;
  kind: "shell" | "file" | "network" | "mcp_scan" | "policy";
  subject: string;
  decision: Decision;
  severity: Severity;
  reason: string;
  agent?: string;
  metadata?: Record<string, unknown>;
}

export interface AuditSummary {
  filesTouched: number;
  shellCommands: number;
  externalDomains: number;
  secrets: number;
  blockedRiskyActions: number;
  events: number;
  blocked: AuditEvent[];
}

export interface ScanFinding {
  file: string;
  target: string;
  severity: Severity;
  code: string;
  message: string;
  remediation: string;
}

export interface ScanResult {
  scannedFiles: string[];
  findings: ScanFinding[];
}
