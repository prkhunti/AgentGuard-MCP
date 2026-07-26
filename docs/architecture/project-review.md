# Architecture review and improvement roadmap

## Assessment

AgentGuard has a strong portfolio premise and a compact, auditable policy core.
The original repository already demonstrated deterministic shell, filesystem,
network, secret-path, MCP-config, and audit behavior.

The main credibility gap was architectural rather than cosmetic: the documented
runtime ended at a policy check. It had no model client, model catalog,
structured model response, provider test double, real local-model path, or
end-to-end model-to-policy integration test.

The provider-neutral refactor addresses that immediate gap while preserving the
most important invariant: models propose actions, but deterministic policy makes
the decision.

## Addressed in this refactor

- Added a typed provider-neutral LLM package.
- Added OpenAI Responses, Anthropic Messages, local Ollama, trusted
  OpenAI-compatible, and deterministic mock adapters.
- Added a server-owned model allowlist and model discovery.
- Kept credentials and provider base URLs out of request contracts.
- Added schema-constrained output plus application-side validation.
- Added a runtime package that connects model proposals to policy and audit.
- Added CLI, HTTP, and MCP pipeline entrypoints.
- Added provider transport tests and a complete mock API integration test.
- Added a local Qwen Compose profile and smoke commands.
- Added request-body limits and reliable HTTP listen-error handling.
- Reworked public documentation to match the evidence-oriented structure used
  by InferX and RegIntel AI.

## Priority 0: prove enforcement end to end

1. Run `make qwen-smoke` on representative clean machines and retain the
   command, configuration, model digest, and pass/fail evidence.
2. Add an explicit approval service with pending, approved, rejected, expired,
   and consumed states. Bind approvals to an action hash so one approval cannot
   authorize a modified command.
3. Add guarded executor or transparent proxy interfaces for shell, filesystem,
   network, and selected MCP calls. Keep execution isolated from the policy
   engine so dry-run evaluation stays independently testable.
4. Add concurrency and crash tests for audit writes. Use file locking or an
   append service before claiming multi-process audit integrity.
5. Add prompt-injection and malformed-plan evaluation fixtures across every
   provider, including refusal, truncation, extra fields, too many actions, and
   action/operation mismatches.

## Priority 1: security and operational credibility

1. Create a formal threat model covering direct-tool bypass, confused deputy
   risks, approval replay, policy tampering, symlink/path traversal, DNS
   rebinding, provider prompt retention, malicious MCP configs, and audit-log
   deletion.
2. Add signed or hash-chained audit records, rotation, retention, and export.
   Document what tamper evidence does and does not protect.
3. Add authentication and authorization before binding the HTTP API beyond
   loopback. Record actor identity separately from caller-supplied agent labels.
4. Add bounded retries with jitter only for retryable provider statuses. Do not
   retry invalid schemas, refusals, or deterministic configuration errors.
5. Add provider health checks that distinguish configured, reachable, and model
   installed/available states.
6. Replace the subset YAML parser with a mature parser or publish a formal
   AgentGuard policy schema with validation and versioning.

## Priority 2: evaluation and observability

1. Expand dangerous-action regression fixtures across POSIX shells, PowerShell,
   quoting, encoded commands, command substitution, pipes, redirects, and
   multi-command payloads.
2. Version the planner prompt and include its version in audit events.
3. Add metrics for provider latency, provider failures, invalid model output,
   policy decisions, approvals, and audit write failures.
4. Add OpenTelemetry spans across API/MCP request, provider call, plan parsing,
   policy evaluation, and audit persistence.
5. Add capability metadata so provider/model selections can declare structured
   output support, context role, cost tier, and local/hosted status without
   hard-coding vendor behavior in the runtime.

## Priority 3: portfolio presentation

1. Add a short recorded local-Qwen demo after the smoke path is repeatable.
2. Publish one generated evaluation report with the exact command, fixtures,
   configuration, and limitations.
3. Document an incident-style scenario showing the proposed action, approval or
   block, audit evidence, and recovery path.
4. Add release automation and pin the GitHub Action documentation to a published
   immutable tag.
5. Keep claims tied to executable checks; avoid synthetic performance,
   prevention-rate, or provider-quality numbers.
