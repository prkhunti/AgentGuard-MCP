import path from "node:path";
import { pathMatchesPattern } from "./path-utils.js";

const SECRET_PATH_PATTERNS = [
  ".env",
  ".env.*",
  "*.pem",
  "*.key",
  "*.p12",
  "*.pfx",
  "id_rsa",
  "id_ed25519",
  "known_hosts",
  "credentials",
  "*credentials*",
  "*secrets*",
  ".npmrc",
  "configstore",
  "Login Data",
  "Cookies"
];

const SECRET_PARENT_PATTERNS = [
  "~/.ssh",
  "~/.aws",
  "~/.azure",
  "~/.config/gcloud",
  "~/.kube",
  "~/.gnupg",
  "~/.docker",
  "~/Library/Application Support/Google/Chrome",
  "~/Library/Application Support/Firefox"
];

const SECRET_TEXT_PATTERNS: Array<[RegExp, string]> = [
  [/-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/i, "private_key"],
  [/\bAKIA[0-9A-Z]{16}\b/g, "aws_access_key_id"],
  [/\bgh[pousr]_[A-Za-z0-9_]{30,}\b/g, "github_token"],
  [/\bsk-[A-Za-z0-9_-]{24,}\b/g, "api_key"],
  [/\b(?:api[_-]?key|token|secret|password)\s*[:=]\s*['"]?[^'"\s]{8,}/i, "credential_assignment"]
];

export function detectSecretPath(filePath: string, cwd: string): string | undefined {
  const basename = path.basename(filePath);

  for (const pattern of SECRET_PATH_PATTERNS) {
    if (pathMatchesPattern(filePath, pattern, cwd) || pathMatchesPattern(basename, pattern, cwd)) {
      return `secret path pattern: ${pattern}`;
    }
  }

  for (const pattern of SECRET_PARENT_PATTERNS) {
    if (pathMatchesPattern(filePath, pattern, cwd)) {
      return `secret parent path: ${pattern}`;
    }
  }

  return undefined;
}

export function detectSecretsInText(value: string): string[] {
  const findings = new Set<string>();
  for (const [pattern, name] of SECRET_TEXT_PATTERNS) {
    pattern.lastIndex = 0;
    if (pattern.test(value)) {
      findings.add(name);
    }
  }
  return [...findings];
}

export function redactSecrets(value: string): string {
  let redacted = value;
  for (const [pattern, name] of SECRET_TEXT_PATTERNS) {
    redacted = redacted.replace(pattern, `[REDACTED:${name}]`);
  }
  return redacted;
}
