# Architecture

AgentGuard has three layers:

```text
Agent / MCP client
        |
        v
apps/cli or packages/mcp
        |
        v
packages/core
        |
        v
Policy decisions + audit JSONL
```

## Components

- `apps/cli` provides `agentguard init`, `scan`, `run`, `check`, and `audit`.
- `apps/api` exposes a local HTTP API for policy decisions and audit summaries.
- `packages/mcp` exposes guardrail tools over stdio MCP transport.
- `packages/core` owns deterministic policy decisions, MCP config scanning, secret-path detection, and audit reporting.

## Trust Boundary

AgentGuard is designed to sit between an AI agent and sensitive local tools. It is most useful when the agent is configured to call guarded tools instead of direct shell, filesystem, browser, or network capabilities.

The MVP does not claim kernel-level sandboxing. A process with separate direct access to the filesystem or shell can bypass it.
