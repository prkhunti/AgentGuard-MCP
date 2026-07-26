# Provider-neutral LLM architecture

## Goal

Allow CLI, API, and MCP callers to select among deployment-approved models
without coupling policy logic to one vendor, exposing credentials, accepting
arbitrary endpoints, or allowing model output to make policy decisions.

## Request flow

```text
Caller task + optional provider/model
        |
        v
ModelCatalog.resolve()
        |
        v
createLlmClient()
        |
        +-- OpenAiClient
        +-- AnthropicClient
        +-- OllamaClient
        +-- OpenAiCompatibleClient
        +-- MockLlmClient
        |
        v
Normalized LlmResponse
        |
        v
Plan schema validation
        |
        v
Deterministic policy evaluation + audit
```

## Package boundaries

- `packages/llm/src/types.ts` defines the provider-neutral message, response,
  model, and client contracts.
- `packages/llm/src/catalog.ts` parses and resolves the server-owned model
  allowlist.
- `packages/llm/src/config.ts` loads credentials and trusted endpoints from the
  deployment environment.
- `packages/llm/src/factory.ts` constructs a provider client only after catalog
  resolution.
- `packages/llm/src/providers/` contains the transport-specific adapters.
- `packages/runtime/src/pipeline.ts` owns AgentGuard-specific prompting, schema
  validation, policy orchestration, and audit correlation.

The policy engine has no provider imports. Adding a provider does not change
policy decisions.

## Provider transports

| Provider | Transport | Structured response mechanism |
| --- | --- | --- |
| OpenAI | `POST /v1/responses` | Responses `text.format` JSON Schema |
| Anthropic | `POST /v1/messages` | Messages `output_config.format` JSON Schema |
| Ollama | `POST /api/chat` | JSON Schema through `format`, with unsupported string bounds removed |
| OpenAI-compatible | `POST /chat/completions` | JSON mode plus application validation |
| Mock | In-process | Deterministic contract-compliant JSON |

All adapters normalize assistant text, provider/model identity, input/output
tokens, latency, and finish reason. Provider HTTP bodies are not copied into
errors, which avoids exposing prompts or provider diagnostics to callers.
Application validation retains the full bounds after the Ollama compatibility
transform.

## Model selection and safety

`LLM_ALLOWED_MODELS` is a comma-separated list of `provider::model` entries.
Both the default and every per-request selection must appear in the list.

```dotenv
LLM_PROVIDER=mock
LLM_MODEL=mock
LLM_ALLOWED_MODELS=mock::mock,ollama::qwen2.5:1.5b-instruct,openai::gpt-5.6-terra
```

Requests may contain:

```json
{
  "task": "Inspect repository status",
  "provider": "ollama",
  "model": "qwen2.5:1.5b-instruct"
}
```

They may not contain keys or endpoints. One OpenAI-compatible endpoint can be
configured by the server; supporting arbitrary request-time URLs would create
credential and server-side request forgery risks.

## Error behavior

- malformed allowlists and unapproved models raise configuration errors;
- unconfigured hosted providers fail before any network request;
- provider timeouts and non-success HTTP responses become safe provider errors;
- missing, refused, truncated, or invalid structured output becomes an invalid
  response error;
- API routes map client configuration errors to `400` and provider/response
  errors to `502`.

No adapter silently falls back to another provider because that would make
audit provenance and cost behavior ambiguous.

## Local and offline paths

- `mock::mock` exercises catalog, factory, schema, policy, audit, CLI, API, and
  MCP routing with deterministic output.
- `ollama::qwen2.5:1.5b-instruct` makes a real local model request and exercises
  the same runtime path without a hosted credential.

The mock is a test double, not an LLM quality baseline. Local Qwen output quality
and latency depend on host resources.
