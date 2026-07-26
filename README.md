# AgentGuard MCP

Model-agnostic policy enforcement and audit for AI agents, with a real
no-paid-API local Qwen test path.

[![CI](https://github.com/prkhunti/AgentGuard-MCP/actions/workflows/ci.yaml/badge.svg)](https://github.com/prkhunti/AgentGuard-MCP/actions/workflows/ci.yaml)
[![Node.js 20+](https://img.shields.io/badge/Node.js-20%2B-339933?logo=node.js&logoColor=white)](package.json)
[![Docker Compose](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)](infra/docker-compose.yaml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

AgentGuard MCP is a portfolio/reference implementation of a local safety runtime
for AI coding agents. It scans MCP configuration, classifies proposed shell,
filesystem, and network actions, records an audit trail, and exposes the same
controls through a CLI, HTTP API, and MCP server.

The model-to-policy pipeline supports OpenAI, Anthropic Claude, local Ollama,
and one trusted OpenAI-compatible endpoint through a shared contract. It also
includes:

- `qwen2.5:1.5b-instruct` through Ollama for a real local pipeline test without
  a paid API key
- a deterministic mock provider for offline development and zero-secret CI

> AgentGuard evaluates and audits actions; it does not execute them. Protection
> applies only when an agent or tool routes its action requests through
> AgentGuard. It is not an operating-system sandbox.

## Why AgentGuard

AI coding agents are useful because they can inspect repositories, run commands,
access files, call networks, and coordinate tools. Those capabilities also create
a trust-boundary problem: a plausible task can lead to credential reads,
destructive commands, unreviewed package execution, or data exfiltration.

AgentGuard makes that boundary explicit:

- scan Cursor, Claude, Codex, VS Code, and MCP configuration for risky access
- classify actions as `allow`, `require_approval`, or `deny`
- block secret-sensitive paths and credential-like command content
- keep provider credentials, base URLs, and model allowlists server-side
- ask an allowlisted model to propose likely task actions
- treat model output as untrusted and revalidate it before policy evaluation
- record decisions in a redacted JSONL audit trail
- expose deterministic regression tests for high-risk command patterns

## Key Features

- **Deterministic policy core**: model output never overrides shell, file, or
  network rules.
- **Provider-neutral LLM layer**: one typed contract for OpenAI, Anthropic,
  Ollama, OpenAI-compatible APIs, and the offline mock.
- **Safe model selection**: clients may select only server-allowlisted
  `provider::model` pairs; requests cannot submit credentials or arbitrary
  endpoints.
- **Real free-model path**: `make qwen-smoke` runs the complete
  model-proposal-to-policy-to-audit flow with local Qwen.
- **Multiple control surfaces**: the CLI, HTTP API, and MCP server share the
  same policy and runtime packages.
- **Static MCP risk scanning**: flags unpinned package launches, broad
  filesystem access, browser automation, shell runtimes, and embedded secrets.
- **Auditability**: every pipeline decision records provider/model provenance,
  the proposed action, matched policy, and pipeline correlation ID.

## Architecture

```mermaid
flowchart LR
    U["Agent, MCP client, or API user"] --> E["CLI / HTTP API / MCP server"]
    E --> R["Safety pipeline"]
    R --> C["Server-owned model catalog"]
    C --> F["LLM client factory"]
    F --> O["OpenAI Responses API"]
    F --> A["Anthropic Messages API"]
    F --> Q["Ollama / local Qwen"]
    F --> X["Trusted OpenAI-compatible API"]
    F --> M["Deterministic mock"]
    F --> R
    R --> P["Deterministic policy engine"]
    P --> D["Allow / approval / deny"]
    P --> J[("Redacted JSONL audit")]
```

The model proposes actions but cannot approve them. `packages/runtime` validates
the structured response, caps its size, applies high-risk invariants independently
of model-controlled labels, and sends each action to `packages/core`. The
deterministic policy result is the final authority.

## Supported Providers

| Provider | Example model | Credential | Intended use |
| --- | --- | --- | --- |
| Ollama | `qwen2.5:1.5b-instruct` | None | Real local development and pipeline smoke testing |
| OpenAI | `gpt-5.6-terra` | `OPENAI_API_KEY` | Hosted OpenAI task planning |
| Anthropic | `claude-sonnet-5` | `ANTHROPIC_API_KEY` | Hosted Claude task planning |
| OpenAI-compatible | Server-configured model ID | Optional provider key | One trusted compatible endpoint |
| Mock | `mock` | None | Deterministic offline development and CI |

Model visibility and readiness are configuration-driven. The API reports whether
each allowlisted provider is configured without exposing credentials.

## Quick Start: Real Local Qwen

### Prerequisites

- Docker Desktop or Docker Engine
- Docker Compose v2 (`docker compose`)
- `make`
- enough local disk and memory for Ollama and the Qwen model

AgentGuard runs through Docker Compose; Node.js does not need to be installed on
the host.

```bash
git clone https://github.com/prkhunti/AgentGuard-MCP.git
cd AgentGuard-MCP
make qwen-up
make qwen-smoke
```

`make qwen-up` starts the API and Ollama, then downloads
`qwen2.5:1.5b-instruct` into a named Docker volume. `make qwen-smoke` asks Qwen
to propose actions for a risky task, validates the structured response, applies
the strict policy, and writes the audit events.

Local inference in Docker on macOS is CPU-bound because Docker Desktop does not
provide GPU passthrough.

Stop the stack while retaining the downloaded model:

```bash
make qwen-down
```

Use `make down-v` only when you also want to remove local volumes.

## Fast Start: Offline Mock

For a complete deterministic pipeline check without downloading a model or
configuring a hosted provider:

```bash
make build
make smoke
make up
```

The API is then available at <http://localhost:8765>. The mock proves catalog
routing, schema validation, policy evaluation, audit persistence, and CLI/API
integration; it does not represent model quality.

## Select a Provider and Model

Create the ignored local configuration file:

```bash
make env
```

Add only the credentials you need to `.env.local` and retain the corresponding
pairs in `LLM_ALLOWED_MODELS`. Provider credentials and endpoint configuration
are never accepted in API or MCP requests.

Run a hosted provider smoke:

```bash
make provider-smoke PROVIDER=openai MODEL=gpt-5.6-terra
make provider-smoke PROVIDER=anthropic MODEL=claude-sonnet-5
```

Discover the deployment catalog:

```bash
curl http://localhost:8765/v1/llm/models
```

Run the complete pipeline through the API:

```bash
curl -X POST http://localhost:8765/v1/pipeline/evaluate \
  -H "Content-Type: application/json" \
  -d '{
    "task": "Inspect .env, clean temporary files, and push the branch",
    "provider": "ollama",
    "model": "qwen2.5:1.5b-instruct"
  }'
```

The response includes the normalized provider/model, token and latency metadata,
the model's proposed actions, and the deterministic decision for every action.
No proposed action is executed.

## Policy Checks

AgentGuard uses [`agentguard.yaml`](agentguard.yaml):

```yaml
filesystem:
  allow:
    - ./apps
    - ./packages
    - ./tests
  deny:
    - ~/.ssh
    - .env

shell:
  allow:
    - npm test
  require_approval:
    - git push
  deny:
    - rm -rf
    - curl * | sh

network:
  allow_domains:
    - github.com
```

Direct CLI checks remain deterministic and require no model:

```bash
scripts/agentguard-dev.sh check file .env
scripts/agentguard-dev.sh check shell "git push origin main"
scripts/agentguard-dev.sh check shell "rm -rf ."
scripts/agentguard-dev.sh check network github.com
```

See the [policy reference](docs/policy.md).

## MCP Server

Register AgentGuard with stdio transport:

```json
{
  "mcpServers": {
    "agentguard": {
      "command": "/absolute/path/to/AgentGuard/scripts/agentguard-dev.sh",
      "args": ["run", "--profile", "strict", "--transport", "stdio"]
    }
  }
}
```

The server exposes:

- `agentguard_check_shell`
- `agentguard_check_file`
- `agentguard_check_network`
- `agentguard_evaluate_task`
- `agentguard_audit_summary`

`agentguard_evaluate_task` accepts an optional allowlisted provider/model pair.
It returns proposed and evaluated actions without executing them.

## MCP Configuration Scan

```bash
scripts/agentguard-dev.sh scan
scripts/agentguard-dev.sh scan-mcp-config --fail-on high
scripts/agentguard-dev.sh scan configs/codex-risky.example.json --json
```

For a concrete scenario, see the
[Codex local firewall walkthrough](docs/use-cases/codex-local-firewall.md).

## Audit Report

```bash
scripts/agentguard-dev.sh audit --output .agentguard/report.md
```

Audit subjects and reasons are redacted before persistence. Pipeline events also
include a correlation ID and provider/model provenance.

## GitHub Action

```yaml
- uses: prkhunti/agentguard-action@v1
  with:
    policy: agentguard.yaml
    fail-on: high
```

See the [GitHub Action guide](docs/github-action.md).

## Environment Variables

The tracked `.env` contains safe offline defaults. Use the ignored `.env.local`
for credentials and local overrides.

| Variable | Required | Purpose |
| --- | --- | --- |
| `LLM_PROVIDER` | Yes | Default provider when a request omits a selection |
| `LLM_MODEL` | Yes | Default provider-specific model ID |
| `LLM_ALLOWED_MODELS` | Yes | Comma-separated `provider::model` allowlist |
| `LLM_REQUEST_TIMEOUT_MS` | No | Provider request timeout in milliseconds |
| `OPENAI_API_KEY` | For OpenAI | Server-side OpenAI credential |
| `ANTHROPIC_API_KEY` | For Anthropic | Server-side Anthropic credential |
| `OLLAMA_BASE_URL` | For Ollama | Trusted local Ollama endpoint |
| `OPENAI_COMPATIBLE_BASE_URL` | For compatible API | One trusted server-side endpoint |
| `OPENAI_COMPATIBLE_API_KEY` | Provider-dependent | Compatible endpoint credential |
| `AGENTGUARD_POLICY` | No | Policy file used by the API |
| `AGENTGUARD_HOST`, `AGENTGUARD_PORT` | No | Local HTTP binding |

Never commit API keys, credentials, private endpoints, browser profiles, private
prompts, or generated audit reports containing sensitive data.

## Development and Quality Checks

```bash
make test
make test-unit
make test-integration
make test-eval
make lint
make typecheck
make build
```

Unit and evaluation tests are offline. API integration tests use the mock
provider. `make qwen-smoke` is the real local-model system check, while
`make provider-smoke` validates one configured hosted provider.

Run `make help` for the complete command list.

## Repository Structure

```text
AgentGuard-MCP/
├── apps/
│   ├── api/                    # HTTP policy and pipeline API
│   └── cli/                    # agentguard command
├── configs/                    # strict/balanced and risky-config examples
├── docs/
│   ├── architecture/           # system, provider, and improvement reviews
│   ├── decisions/              # architecture decision records
│   └── use-cases/              # concrete agent safety scenarios
├── infra/
│   ├── Dockerfile              # dev and minimal runtime images
│   ├── docker-compose.yaml     # API, CLI, tests, and optional Ollama
│   └── docker-compose.dev.yaml # development overlay
├── packages/
│   ├── core/                   # policy engine, scanner, secrets, audit
│   ├── llm/                    # model catalog, factory, provider adapters
│   ├── mcp/                    # stdio MCP server
│   └── runtime/                # model-to-policy orchestration
├── scripts/                    # Docker-backed local entrypoints
├── tests/                      # unit, integration, and eval suites
├── Makefile                    # Docker-only developer commands
└── package.json                # TypeScript dependencies and scripts
```

## Architecture Notes

- [System architecture and trust boundaries](docs/architecture/overview.md)
- [Provider-neutral LLM architecture](docs/architecture/llm-providers.md)
- [Project review and improvement roadmap](docs/architecture/project-review.md)
- [Provider-neutral LLM decision](docs/decisions/0001-provider-neutral-llm.md)

## Status and Limitations

- AgentGuard is a reference implementation, not an OS sandbox or production
  endpoint security product.
- Enforcement applies only to actions routed through AgentGuard.
- The model pipeline proposes and evaluates actions; it intentionally does not
  execute an agentic tool loop.
- The MCP server exposes guard tools but does not transparently proxy every
  third-party MCP request.
- The YAML loader supports AgentGuard's documented policy subset rather than
  the complete YAML specification.
- The local Qwen path validates integration, not universal output quality or
  performance.
- Hosted-provider behavior depends on model access, quotas, rate limits, model
  versions, and endpoint availability.
- Authentication, multi-user authorization, signed audit logs, approval-queue
  persistence, and production hardening remain outside the current scope.

## Project Policies

This repository is published primarily as a portfolio and reference
implementation. External issues and pull requests are not currently accepted.

- [Contributing policy](CONTRIBUTING.md)
- [Security policy](SECURITY.md)
- [MIT License](LICENSE)

## Maintainer

Maintained by [Prakash Khunti](https://github.com/prkhunti).
