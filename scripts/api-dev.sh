#!/usr/bin/env bash
set -euo pipefail

npm run build
node dist/apps/api/src/server.js
