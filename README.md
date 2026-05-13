# AgentGuard MCP

AgentGuard MCP is a local policy firewall for AI coding agents. It helps developers use Claude Code, Codex, Cursor, Copilot, and MCP tools without exposing secrets, private files, shell access, or unsafe browser automation.

> Run Claude Code, Codex, Cursor, Copilot agents, and MCP tools without giving them unchecked access to your laptop, repo, secrets, browser, and shell.

```text
Claude / Codex / Cursor / Copilot
        |
        v
   AgentGuard MCP
        |
        v
Filesystem | Shell | Browser | GitHub | Network
```

## What It Does

- Scans MCP configuration files for risky servers, unpinned package launches, browser automation, broad filesystem access, and embedded secrets.
- Classifies shell commands against an allow, require-approval, and deny policy.
- Blocks secret-sensitive file access patterns such as `.env`, SSH keys, cloud credentials, package tokens, private certificates, and browser profile data.
- Records an audit trail of checked file, shell, and network actions.
- Exposes both a local HTTP policy API and a minimal stdio MCP server with guardrail tools.
- Provides a GitHub Action entrypoint for PR checks that fail on unsafe MCP configuration.

## Quick Start

```sh
npm install
npm run build
node dist/apps/cli/src/index.js init --profile strict --force
node dist/apps/cli/src/index.js scan
node dist/apps/cli/src/index.js check shell "rm -rf ."
node dist/apps/cli/src/index.js audit
```

For local development, link the package once so the `agentguard` command points
at this checkout:

```sh
npm link
agentguard --help
```

After linking locally, or after installing a published package globally, use:

```sh
agentguard init
agentguard scan
agentguard run --profile strict
agentguard audit
```

## Policy

AgentGuard uses `agentguard.yaml`:

```yaml
filesystem:
  allow:
    - ./apps
    - ./packages
    - ./tests
  deny:
    - ~/.ssh
    - .env
    - ~/Downloads

shell:
  allow:
    - npm test
    - pytest
    - ruff check
  require_approval:
    - git push
    - docker run
  deny:
    - rm -rf
    - curl * | sh

network:
  allow_domains:
    - github.com
    - pypi.org
    - npmjs.com
```

See [docs/policy.md](docs/policy.md) for the supported policy fields.

## MCP Config Scan

```sh
agentguard scan
agentguard scan-mcp-config --fail-on high
agentguard scan .cursor/mcp.json --json
```

The scanner checks common Cursor, Claude, Codex, VS Code, and MCP config paths in the repository and home directory. Findings are sorted by severity.

For a concrete Codex-centered demo, see
[docs/use-cases/codex-local-firewall.md](docs/use-cases/codex-local-firewall.md).

## Runtime Modes

Start the local HTTP policy API:

```sh
agentguard run --profile strict --transport http --port 8765
```

Register AgentGuard as an MCP server by using stdio transport:

```json
{
  "mcpServers": {
    "agentguard": {
      "command": "agentguard",
      "args": ["run", "--profile", "strict", "--transport", "stdio"]
    }
  }
}
```

The MCP server exposes guard tools for shell, file, network, and audit checks. It does not execute shell commands or read private files itself.

## Audit Report

```sh
agentguard audit --output .agentguard/report.md
```

Example output:

```text
Agent touched:
- 12 files
- 3 shell commands
- 2 external domains
- 0 secrets
- 1 blocked risky actions
```

## GitHub Action

```yaml
- uses: prkhunti/agentguard-action@v1
  with:
    policy: agentguard.yaml
    fail-on: high
```

See [docs/github-action.md](docs/github-action.md).

## Repository Layout

```text
apps/
  api/      Local HTTP policy API
  cli/      agentguard command
packages/
  core/     Policy engine, scanner, audit logger
  mcp/      Minimal stdio MCP server
infra/      Docker files and Compose definitions
configs/    Example policies
tests/      Unit, integration, and eval smoke tests
```

## Limitations

- This MVP enforces decisions only for calls routed through AgentGuard. It is not an OS sandbox.
- The stdio MCP server exposes guard tools and audit summaries; it does not transparently proxy every third-party MCP protocol message yet.
- Browser automation findings are static config findings in this version, not live DOM or network inspection.
- The YAML loader intentionally supports the small policy shape used by this project, not the full YAML specification.

## Roadmap TODO

- Desktop system tray control plane with an on/off toggle, strict/balanced/custom profile selector, approval prompts, blocked-action notifications, and audit viewer.
- Background `agentguardd` daemon that owns the local HTTP API, MCP stdio server, policy engine, and audit logger.
- One-click MCP config snippets for Codex, Claude Code, Cursor, Copilot-style tools, and browser automation servers.
- Live approval queue for actions such as `git push`, package installs, Docker runs, and external network access.
- Clear boundary in the UI: the tray app controls AgentGuard, but tools must still route through AgentGuard for protection to apply.

## GitHub Readiness

Before publishing this repository, use the checklist in
[docs/github-readiness.md](docs/github-readiness.md).

## Portfolio Note

This repository is a portfolio and reference implementation focused on agent runtime safety, policy enforcement, and developer trust. It is not currently accepting external contributions.
