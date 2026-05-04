import type { AgentGuardPolicy } from "./types.js";

export const STRICT_POLICY: AgentGuardPolicy = {
  profile: "strict",
  filesystem: {
    default: "deny",
    allow: [
      "./apps",
      "./packages",
      "./tests",
      "./docs",
      "./configs",
      "./scripts",
      "./README.md",
      "./agentguard.yaml",
      "./package.json"
    ],
    deny: [
      ".env",
      ".env.*",
      "~/.ssh",
      "~/.aws",
      "~/.azure",
      "~/.config/gcloud",
      "~/.kube",
      "~/.npmrc",
      "~/.docker/config.json",
      "~/Library/Application Support/Google/Chrome",
      "~/Library/Application Support/Firefox",
      "*.pem",
      "*.key",
      "*.p12",
      "*.pfx",
      "*credentials*",
      "*secrets*"
    ],
    max_read_bytes: 262_144
  },
  shell: {
    default: "require_approval",
    allow: [
      "git status",
      "git diff",
      "npm test",
      "npm run test",
      "npm run build",
      "npm run lint",
      "node --test",
      "pytest",
      "ruff check"
    ],
    require_approval: [
      "git push",
      "docker run",
      "docker compose up",
      "docker compose run",
      "npm install",
      "pnpm install",
      "yarn install"
    ],
    deny: [
      "rm -rf",
      "rm -fr",
      "curl * | sh",
      "curl * | bash",
      "wget * | sh",
      "wget * | bash",
      "chmod 777",
      "ssh",
      "scp",
      "rsync",
      "aws",
      "gcloud",
      "az",
      "kubectl",
      "npm publish",
      "pnpm publish",
      "yarn npm publish"
    ]
  },
  network: {
    default: "require_approval",
    allow_domains: ["github.com", "api.github.com", "npmjs.com", "registry.npmjs.org", "pypi.org"],
    deny_domains: ["169.254.169.254", "metadata.google.internal"]
  },
  mcp: {
    deny_unpinned_packages: true,
    flag_browser_automation: true,
    flag_broad_filesystem: true,
    allow_servers: [],
    deny_servers: []
  },
  audit: {
    path: ".agentguard/audit.jsonl",
    redact: true
  }
};

export const BALANCED_POLICY: AgentGuardPolicy = {
  ...STRICT_POLICY,
  profile: "balanced",
  filesystem: {
    ...STRICT_POLICY.filesystem,
    default: "require_approval",
    deny: [
      ".env",
      ".env.*",
      "~/.ssh",
      "~/.aws",
      "~/.azure",
      "~/.config/gcloud",
      "~/.kube",
      "~/.npmrc",
      "~/.docker/config.json",
      "*.pem",
      "*.key"
    ]
  }
};

export function policyForProfile(profile: string): AgentGuardPolicy {
  if (profile === "balanced") {
    return structuredClone(BALANCED_POLICY);
  }
  return structuredClone(STRICT_POLICY);
}
