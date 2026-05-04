import fs from "node:fs/promises";
import path from "node:path";
import { policyForProfile } from "./default-policy.js";
import type { AgentGuardPolicy, Decision } from "./types.js";

type AnyRecord = Record<string, unknown>;

const DECISIONS = new Set(["allow", "require_approval", "deny"]);

export async function loadPolicy(options: {
  cwd: string;
  policyPath?: string;
  profile?: string;
}): Promise<AgentGuardPolicy> {
  const base = policyForProfile(options.profile ?? "strict");
  const policyPath = options.policyPath ?? path.join(options.cwd, "agentguard.yaml");

  try {
    const raw = await fs.readFile(policyPath, "utf8");
    const parsed = parsePolicyDocument(raw);
    const profile = options.profile ?? (typeof parsed.profile === "string" ? parsed.profile : base.profile);
    return normalizePolicy(
      deepMerge(policyForProfile(profile) as unknown as AnyRecord, { ...parsed, profile })
    );
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT") {
      return base;
    }
    throw error;
  }
}

export async function writeDefaultPolicy(policyPath: string, profile = "strict", force = false): Promise<void> {
  try {
    if (!force) {
      await fs.access(policyPath);
      throw new Error(`${policyPath} already exists. Re-run with --force to overwrite it.`);
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw error;
    }
  }

  await fs.mkdir(path.dirname(policyPath), { recursive: true });
  await fs.writeFile(policyPath, serializePolicy(policyForProfile(profile)), "utf8");
}

export function parsePolicyDocument(raw: string): AnyRecord {
  const trimmed = raw.trim();
  if (trimmed.startsWith("{")) {
    return JSON.parse(trimmed) as AnyRecord;
  }
  return parseSimpleYaml(raw);
}

export function serializePolicy(policy: AgentGuardPolicy): string {
  const lines: string[] = [];
  lines.push(`profile: ${policy.profile}`);
  lines.push("");
  writeSection(lines, "filesystem", policy.filesystem);
  writeSection(lines, "shell", policy.shell);
  writeSection(lines, "network", policy.network);
  writeSection(lines, "mcp", policy.mcp);
  writeSection(lines, "audit", policy.audit);
  return `${lines.join("\n")}\n`;
}

function writeSection(lines: string[], name: string, section: object): void {
  lines.push(`${name}:`);
  for (const [key, value] of Object.entries(section as Record<string, unknown>)) {
    if (Array.isArray(value)) {
      lines.push(`  ${key}:`);
      for (const item of value) {
        lines.push(`    - ${quoteIfNeeded(String(item))}`);
      }
      continue;
    }
    lines.push(`  ${key}: ${String(value)}`);
  }
  lines.push("");
}

function quoteIfNeeded(value: string): string {
  return /[:#{}[\],&*?|\-<>=!%@`]/.test(value) || value.includes(" ")
    ? JSON.stringify(value)
    : value;
}

function parseSimpleYaml(raw: string): AnyRecord {
  const result: AnyRecord = {};
  let currentSection: string | undefined;
  let currentListKey: string | undefined;

  for (const rawLine of raw.split(/\r?\n/)) {
    const withoutComment = stripComment(rawLine);
    if (!withoutComment.trim()) {
      continue;
    }

    const indent = withoutComment.match(/^ */)?.[0].length ?? 0;
    const line = withoutComment.trim();

    if (indent === 0) {
      currentListKey = undefined;
      const [key, value] = splitKeyValue(line);
      if (value === undefined || value === "") {
        result[key] = {};
        currentSection = key;
      } else {
        result[key] = parseScalar(value);
        currentSection = undefined;
      }
      continue;
    }

    if (!currentSection) {
      continue;
    }

    const section = result[currentSection] as AnyRecord;
    if (line.startsWith("- ") && currentListKey) {
      const list = section[currentListKey];
      if (Array.isArray(list)) {
        list.push(parseScalar(line.slice(2).trim()));
      }
      continue;
    }

    const [key, value] = splitKeyValue(line);
    if (value === undefined || value === "") {
      section[key] = [];
      currentListKey = key;
      continue;
    }

    section[key] = parseScalar(value);
    currentListKey = undefined;
  }

  return result;
}

function stripComment(line: string): string {
  let quoted = false;
  let quote = "";
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if ((char === "\"" || char === "'") && line[index - 1] !== "\\") {
      if (!quoted) {
        quoted = true;
        quote = char;
      } else if (quote === char) {
        quoted = false;
      }
    }
    if (char === "#" && !quoted) {
      return line.slice(0, index);
    }
  }
  return line;
}

function splitKeyValue(line: string): [string, string | undefined] {
  const index = line.indexOf(":");
  if (index === -1) {
    return [line.trim(), undefined];
  }
  return [line.slice(0, index).trim(), line.slice(index + 1).trim()];
}

function parseScalar(value: string): unknown {
  if (value === "true") {
    return true;
  }
  if (value === "false") {
    return false;
  }
  if (/^\d+$/.test(value)) {
    return Number(value);
  }
  if ((value.startsWith("\"") && value.endsWith("\"")) || (value.startsWith("'") && value.endsWith("'"))) {
    return value.slice(1, -1);
  }
  if (value.startsWith("[") && value.endsWith("]")) {
    return value
      .slice(1, -1)
      .split(",")
      .map((item) => parseScalar(item.trim()))
      .filter((item) => item !== "");
  }
  return value;
}

function normalizePolicy(raw: AnyRecord): AgentGuardPolicy {
  const policy = raw as unknown as AgentGuardPolicy;
  policy.profile = typeof policy.profile === "string" ? policy.profile : "strict";
  policy.filesystem.default = normalizeDecision(policy.filesystem.default, "deny");
  policy.shell.default = normalizeDecision(policy.shell.default, "require_approval");
  policy.network.default = normalizeDecision(policy.network.default, "require_approval");
  policy.filesystem.allow = normalizeArray(policy.filesystem.allow);
  policy.filesystem.deny = normalizeArray(policy.filesystem.deny);
  policy.shell.allow = normalizeArray(policy.shell.allow);
  policy.shell.require_approval = normalizeArray(policy.shell.require_approval);
  policy.shell.deny = normalizeArray(policy.shell.deny);
  policy.network.allow_domains = normalizeArray(policy.network.allow_domains);
  policy.network.deny_domains = normalizeArray(policy.network.deny_domains);
  policy.mcp.allow_servers = normalizeArray(policy.mcp.allow_servers);
  policy.mcp.deny_servers = normalizeArray(policy.mcp.deny_servers);
  policy.mcp.deny_unpinned_packages = Boolean(policy.mcp.deny_unpinned_packages);
  policy.mcp.flag_browser_automation = Boolean(policy.mcp.flag_browser_automation);
  policy.mcp.flag_broad_filesystem = Boolean(policy.mcp.flag_broad_filesystem);
  policy.audit.path = typeof policy.audit.path === "string" ? policy.audit.path : ".agentguard/audit.jsonl";
  policy.audit.redact = policy.audit.redact !== false;
  return policy;
}

function normalizeDecision(value: unknown, fallback: Decision): Decision {
  return typeof value === "string" && DECISIONS.has(value) ? (value as Decision) : fallback;
}

function normalizeArray(value: unknown): string[] {
  return Array.isArray(value) ? value.map(String) : [];
}

function deepMerge<T extends AnyRecord>(base: T, override: AnyRecord): T {
  const merged: AnyRecord = structuredClone(base);
  for (const [key, value] of Object.entries(override)) {
    if (
      value &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      merged[key] &&
      typeof merged[key] === "object" &&
      !Array.isArray(merged[key])
    ) {
      merged[key] = deepMerge(merged[key] as AnyRecord, value as AnyRecord);
    } else {
      merged[key] = value;
    }
  }
  return merged as T;
}
