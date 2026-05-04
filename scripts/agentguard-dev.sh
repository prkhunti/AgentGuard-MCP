#!/usr/bin/env bash
set -euo pipefail

npm run build
node dist/apps/cli/src/index.js "$@"
