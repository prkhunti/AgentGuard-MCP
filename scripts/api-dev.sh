#!/usr/bin/env bash
set -euo pipefail

# Run the API service through Docker. Requires docker + docker compose.
# The dev compose overlay rebuilds TypeScript inside the container on start.

cd "$(dirname "$0")/.."
exec docker compose \
  -f infra/docker-compose.yaml \
  -f infra/docker-compose.dev.yaml \
  up --build api
