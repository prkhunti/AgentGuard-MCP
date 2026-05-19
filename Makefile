SHELL := /bin/bash

COMPOSE     := docker compose -f infra/docker-compose.yaml
COMPOSE_DEV := docker compose -f infra/docker-compose.yaml \
                              -f infra/docker-compose.dev.yaml

# Every target below runs inside Docker. Host only needs `docker` and `make`.

.PHONY: help
help: ## Show this help
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | \
	  awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-26s\033[0m %s\n", $$1, $$2}' | sort

.PHONY: up
up: ## Start all services (prod images)
	$(COMPOSE) up

.PHONY: up-build
up-build: ## Rebuild then start
	$(COMPOSE) up --build

.PHONY: down
down: ## Stop all services
	$(COMPOSE) down

.PHONY: down-v
down-v: ## Stop and remove volumes
	$(COMPOSE) down -v

.PHONY: build
build: ## Build all Docker images (runtime + dev)
	$(COMPOSE) --profile tools --profile test --profile cli build

.PHONY: logs
logs: ## Tail all service logs
	$(COMPOSE) logs -f

.PHONY: logs-api
logs-api: ## Tail API logs
	$(COMPOSE) logs -f api

.PHONY: dev
dev: ## Start dev stack (bind mounts + rebuild on start)
	$(COMPOSE_DEV) up

.PHONY: dev-build
dev-build: ## Rebuild dev images
	$(COMPOSE_DEV) build

.PHONY: dev-down
dev-down: ## Stop dev stack
	$(COMPOSE_DEV) down

.PHONY: dev-logs
dev-logs: ## Tail dev logs
	$(COMPOSE_DEV) logs -f

.PHONY: migrate
migrate: ## Run alembic upgrade head
	@echo "No database migrations are required for AgentGuard MCP."

.PHONY: migrate-new
migrate-new: ## Create new migration (MSG=...)
	@echo "No database migrations are configured for AgentGuard MCP."

.PHONY: db-shell
db-shell: ## Open psql shell
	@echo "AgentGuard MCP does not require a database."

.PHONY: shell-api
shell-api: ## Open shell inside API container
	$(COMPOSE) run --rm api sh

.PHONY: cli
cli: ## Run agentguard CLI (use ARGS="..."), e.g. make cli ARGS="scan --json"
	$(COMPOSE) --profile cli run --rm cli $(ARGS)

.PHONY: scan
scan: ## Run agentguard scan against the workspace
	$(COMPOSE) --profile cli run --rm cli scan

.PHONY: test
test: ## Run all tests in the dev image
	$(COMPOSE) --profile test run --rm test

.PHONY: test-unit
test-unit: ## Run tests/unit/ only
	$(COMPOSE) --profile test run --rm test-unit

.PHONY: test-integration
test-integration: ## Run tests/integration/ only
	$(COMPOSE) --profile test run --rm test-integration

.PHONY: test-eval
test-eval: ## Run tests/eval/ only
	$(COMPOSE) --profile test run --rm test-eval

.PHONY: lint
lint: ## Run TypeScript static checks in the dev image
	$(COMPOSE) --profile tools run --rm lint

.PHONY: format
format: ## Run formatting checks in the dev image
	$(COMPOSE) --profile tools run --rm lint

.PHONY: typecheck
typecheck: ## Run TypeScript typecheck in the dev image
	$(COMPOSE) --profile tools run --rm lint

.PHONY: compile
compile: ## Compile TypeScript inside the dev image
	$(COMPOSE) --profile tools run --rm builder

.PHONY: clean
clean: ## Remove built artifacts and docker images/volumes
	$(COMPOSE) down -v --rmi local --remove-orphans
