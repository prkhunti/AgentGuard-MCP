# ADR 0001: Provider-neutral, allowlisted model planning

- Status: accepted
- Date: 2026-07-26

## Context

AgentGuard's deterministic policy engine was model-independent, but the
repository could not invoke an LLM or prove a complete model-to-policy path.
Adding provider calls directly to the API or CLI would duplicate logic, couple
policy behavior to vendor response shapes, and risk accepting request-time
credentials or endpoints.

Model output is also an untrusted input. Allowing a model to return a policy
decision would undermine the deterministic firewall boundary.

## Decision

Introduce:

- `packages/llm` for one typed client contract, an allowlisted model catalog,
  server-owned configuration, provider adapters, and normalized errors;
- `packages/runtime` for AgentGuard-specific structured planning, validation,
  deterministic policy evaluation, aggregation, and audit correlation;
- provider adapters for OpenAI, Anthropic, Ollama, one trusted
  OpenAI-compatible endpoint, and a deterministic mock;
- model discovery and pipeline entrypoints across CLI, HTTP, and MCP;
- local Qwen as the real no-paid-API reference path.

Clients may select only an allowlisted `provider::model`. They cannot submit a
credential or endpoint. The model returns proposed actions, never policy
decisions. AgentGuard validates the plan and evaluates every action with the
existing deterministic core. High-risk invariants are evaluated independently
of model-controlled action labels.

OpenAI uses the Responses API and schema-constrained `text.format`. Anthropic
uses the native Messages API and `output_config.format`. Ollama uses its native
chat schema support; unsupported grammar bounds are removed only from the
provider schema and retained in application validation. The OpenAI-compatible
adapter uses the broadly supported Chat Completions shape plus application
validation.

## Consequences

Positive:

- provider choice does not change policy behavior;
- provider secrets and trusted endpoints remain deployment concerns;
- every response and audit event identifies provider and model;
- mock mode supports deterministic CI;
- local Qwen can exercise a real model request without a paid API key;
- CLI, API, and MCP share the same orchestration code.

Trade-offs:

- structured-output capabilities differ by provider and model;
- model availability is initially configuration-based rather than a live health
  guarantee;
- the runtime validates plans but intentionally does not execute actions;
- local-model quality and latency vary with hardware;
- one trusted compatible endpoint is supported instead of arbitrary endpoints.

## Rejected alternatives

### Vendor SDK calls inside each application

Rejected because it duplicates selection, configuration, validation, error, and
audit behavior across CLI, API, and MCP.

### Request-time base URLs and credentials

Rejected because they expose secrets and create server-side request forgery and
audit-provenance risks.

### Let the model decide allow or deny

Rejected because it makes policy nondeterministic and vulnerable to prompt
injection.

### Execute model-proposed actions in the first refactor

Rejected because approval lifecycle, isolation, replay protection, and executor
threat modeling require a separate design and validation phase.
