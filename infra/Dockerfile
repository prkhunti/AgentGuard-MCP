# syntax=docker/dockerfile:1.6

# ── Deps ──────────────────────────────────────────────────────────────────────
# Install all dependencies (including dev) inside the image so nothing leaks in
# from the host. Used as a base for build, test, lint, and dev targets.
FROM node:20-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm ci

# ── Build ─────────────────────────────────────────────────────────────────────
# Compile the TypeScript sources. The resulting `dist/` is reused by every
# downstream stage that needs to run JavaScript.
FROM deps AS build
COPY tsconfig.json ./
COPY apps ./apps
COPY packages ./packages
COPY tests ./tests
RUN npm run build

# ── Dev ───────────────────────────────────────────────────────────────────────
# Full toolchain image: dev deps + built sources + project files. Used for
# `make dev`, `make test`, `make lint`, and `make shell-api`. Bind mounts in
# docker-compose.dev.yaml overlay sources for hot iteration.
FROM build AS dev
COPY agentguard.yaml ./agentguard.yaml
COPY configs ./configs
RUN mkdir -p .agentguard
ENV NODE_ENV=development \
    AGENTGUARD_HOST=0.0.0.0 \
    AGENTGUARD_PORT=8765
EXPOSE 8765
CMD ["node", "dist/apps/api/src/server.js"]

# ── Runtime ───────────────────────────────────────────────────────────────────
# Production image: prod-only npm install + compiled JS. No source files, no
# dev tooling. This is what `make up` runs and what the GitHub Action invokes.
FROM node:20-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production \
    AGENTGUARD_HOST=0.0.0.0 \
    AGENTGUARD_PORT=8765
COPY package.json package-lock.json* ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
COPY agentguard.yaml ./agentguard.yaml
COPY configs ./configs
RUN mkdir -p .agentguard
EXPOSE 8765
CMD ["node", "dist/apps/api/src/server.js"]
