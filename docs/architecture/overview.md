# System architecture and trust boundaries

## Runtime layers

```mermaid
flowchart TD
    U["Agent, developer, or MCP client"] --> E["apps/cli, apps/api, or packages/mcp"]
    E --> R["packages/runtime"]
    R --> C["packages/llm model catalog"]
    C --> F["Provider client factory"]
    F --> O["OpenAI"]
    F --> A["Anthropic"]
    F --> Q["Ollama"]
    F --> X["OpenAI-compatible"]
    F --> M["Mock"]
    F --> R
    R --> P["packages/core policy engine"]
    P --> D["Policy decision"]
    P --> J[("Redacted audit JSONL")]
```

## Components

- `apps/cli` provides initialization, scanning, direct policy checks, model
  discovery, pipeline evaluation, audit reports, and server startup.
- `apps/api` exposes model discovery, model-to-policy evaluation, direct policy
  checks, health, and audit summaries.
- `packages/mcp` exposes the same guard operations through stdio JSON-RPC.
- `packages/runtime` validates untrusted model plans, evaluates each proposed
  action, aggregates decisions, and records correlated audit events.
- `packages/llm` owns the allowlisted model catalog, normalized client contract,
  provider transports, configuration validation, and safe errors.
- `packages/core` owns deterministic policy decisions, MCP configuration
  scanning, secret detection, redaction, and audit reporting.

## Trust boundaries

### Client to deployment

Clients may submit a task and an allowlisted `provider::model` pair. They cannot
submit an API key or base URL. Credentials and trusted endpoints stay in server
configuration.

### Model to policy

Model output is untrusted. `packages/runtime`:

1. requires schema-constrained JSON where the provider supports it;
2. parses and validates the response again in application code;
3. limits task, field, and action counts;
4. rejects incompatible action/operation combinations;
5. applies secret-path, denied-command, and denied-network invariants without
   trusting the model's action label;
6. sends each valid action to the deterministic policy engine.

The model cannot return an allow/deny result. It can only propose actions.

### Policy to execution

AgentGuard returns policy decisions and writes audit records. It does not execute
shell commands, read requested files, or open network connections on behalf of
the model. The caller remains responsible for honoring `allow`,
`require_approval`, and `deny`.

### Local process boundary

AgentGuard is most useful when an agent is configured to use guarded tools
instead of direct shell, filesystem, browser, or network capabilities. A process
with separate direct access can bypass it.
