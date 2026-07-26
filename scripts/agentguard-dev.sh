#!/usr/bin/env bash
set -euo pipefail

# Run the agentguard CLI through Docker. Mounts the caller's working directory
# at /workspace and the user's home directory read-only at /host-home so the
# scanner can still see ~/.cursor, ~/.claude, etc.
#
# Usage:
#   scripts/agentguard-dev.sh scan
#   scripts/agentguard-dev.sh check shell "rm -rf ."

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ENV_ARGS=(--env-file "$REPO_ROOT/.env")
if [[ -f "$REPO_ROOT/.env.local" ]]; then
  ENV_ARGS+=(--env-file "$REPO_ROOT/.env.local")
fi

AGENTGUARD_WORKSPACE="${AGENTGUARD_WORKSPACE:-$PWD}" \
exec docker compose \
  "${ENV_ARGS[@]}" \
  -f "$REPO_ROOT/infra/docker-compose.yaml" \
  --profile cli \
  run --rm cli "$@"
