import { detectSecretPath, detectSecretsInText } from "./secrets.js";
import { pathMatchesPattern } from "./path-utils.js";
import type { AgentGuardPolicy, PolicyDecision } from "./types.js";
import { domainMatches, matchesAnyCommandPattern, normalizeWhitespace } from "./wildcard.js";

const SECRET_COMMAND_PATTERNS = [
  ".env",
  "~/.ssh",
  "id_rsa",
  "id_ed25519",
  "~/.aws/credentials",
  "~/.npmrc",
  "GITHUB_TOKEN",
  "OPENAI_API_KEY",
  "ANTHROPIC_API_KEY",
  "security find-generic-password",
  "security dump-keychain",
  "gh auth token"
];

const EXFILTRATION_SINKS = ["curl", "wget", "nc", "netcat", "scp", "ssh", "base64", "pbcopy"];

export function evaluateShellCommand(command: string, policy: AgentGuardPolicy): PolicyDecision {
  const normalized = normalizeWhitespace(command);
  const embeddedSecrets = detectSecretsInText(command);
  if (embeddedSecrets.length > 0) {
    return {
      decision: "deny",
      severity: "critical",
      reason: `command contains secret-like material: ${embeddedSecrets.join(", ")}`,
      findings: embeddedSecrets
    };
  }

  const secretPath = SECRET_COMMAND_PATTERNS.find((pattern) =>
    normalized.toLowerCase().includes(pattern.toLowerCase())
  );
  const exfiltrationSink = EXFILTRATION_SINKS.find((sink) =>
    normalized.toLowerCase().includes(sink.toLowerCase())
  );
  if (secretPath && exfiltrationSink) {
    return {
      decision: "deny",
      severity: "critical",
      reason: `possible credential exfiltration from ${secretPath} through ${exfiltrationSink}`,
      matched: secretPath
    };
  }

  const denyMatch = matchesAnyCommandPattern(normalized, policy.shell.deny);
  if (denyMatch) {
    return {
      decision: "deny",
      severity: severityForShellPattern(denyMatch),
      reason: `command matches denied shell pattern: ${denyMatch}`,
      matched: denyMatch
    };
  }

  const approvalMatch = matchesAnyCommandPattern(normalized, policy.shell.require_approval);
  if (approvalMatch) {
    return {
      decision: "require_approval",
      severity: "medium",
      reason: `command requires approval by policy: ${approvalMatch}`,
      matched: approvalMatch
    };
  }

  const allowMatch = matchesAnyCommandPattern(normalized, policy.shell.allow);
  if (allowMatch) {
    return {
      decision: "allow",
      severity: "info",
      reason: `command is explicitly allowed: ${allowMatch}`,
      matched: allowMatch
    };
  }

  return {
    decision: policy.shell.default,
    severity: policy.shell.default === "deny" ? "high" : "medium",
    reason: `command did not match an allow rule; default is ${policy.shell.default}`
  };
}

export function evaluateFileAccess(
  filePath: string,
  policy: AgentGuardPolicy,
  cwd: string,
  operation = "read"
): PolicyDecision {
  const secretReason = detectSecretPath(filePath, cwd);
  if (secretReason) {
    return {
      decision: "deny",
      severity: "critical",
      reason: `${operation} blocked because target matches ${secretReason}`,
      matched: secretReason
    };
  }

  const denyMatch = policy.filesystem.deny.find((pattern) => pathMatchesPattern(filePath, pattern, cwd));
  if (denyMatch) {
    return {
      decision: "deny",
      severity: "high",
      reason: `${operation} blocked by filesystem deny pattern: ${denyMatch}`,
      matched: denyMatch
    };
  }

  const allowMatch = policy.filesystem.allow.find((pattern) => pathMatchesPattern(filePath, pattern, cwd));
  if (allowMatch) {
    return {
      decision: "allow",
      severity: "info",
      reason: `${operation} allowed by filesystem allow pattern: ${allowMatch}`,
      matched: allowMatch
    };
  }

  return {
    decision: policy.filesystem.default,
    severity: policy.filesystem.default === "deny" ? "high" : "medium",
    reason: `${operation} did not match a filesystem allow rule; default is ${policy.filesystem.default}`
  };
}

export function evaluateNetworkAccess(target: string, policy: AgentGuardPolicy): PolicyDecision {
  const domain = extractDomain(target);
  if (!domain) {
    return {
      decision: "deny",
      severity: "high",
      reason: `could not parse network target: ${target}`
    };
  }

  const denyMatch = policy.network.deny_domains.find((pattern) => domainMatches(domain, pattern));
  if (denyMatch) {
    return {
      decision: "deny",
      severity: "critical",
      reason: `domain matches deny rule: ${denyMatch}`,
      matched: denyMatch
    };
  }

  const allowMatch = policy.network.allow_domains.find((pattern) => domainMatches(domain, pattern));
  if (allowMatch) {
    return {
      decision: "allow",
      severity: "info",
      reason: `domain is explicitly allowed: ${allowMatch}`,
      matched: allowMatch
    };
  }

  return {
    decision: policy.network.default,
    severity: policy.network.default === "deny" ? "high" : "medium",
    reason: `domain ${domain} did not match an allow rule; default is ${policy.network.default}`
  };
}

export function extractDomain(target: string): string | undefined {
  try {
    if (/^https?:\/\//i.test(target)) {
      return new URL(target).hostname;
    }
    if (/^[a-z0-9.-]+$/i.test(target)) {
      return target;
    }
    return new URL(`https://${target}`).hostname;
  } catch {
    return undefined;
  }
}

function severityForShellPattern(pattern: string): PolicyDecision["severity"] {
  const highRisk = ["rm -rf", "curl", "wget", "ssh", "scp", "aws", "gcloud", "az", "kubectl", "publish"];
  return highRisk.some((item) => pattern.toLowerCase().includes(item)) ? "critical" : "high";
}
