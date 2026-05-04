SHELL := /bin/bash

COMPOSE     := docker compose -f infra/docker-compose.yaml
COMPOSE_DEV := docker compose -f infra/docker-compose.yaml \
                              -f infra/docker-compose.dev.yaml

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
build: ## Build TypeScript
	npm run build

.PHONY: logs
logs: ## Tail all service logs
	$(COMPOSE) logs -f

.PHONY: logs-api
logs-api: ## Tail API logs
	$(COMPOSE) logs -f api

.PHONY: dev
dev: ## Start dev stack (bind mounts + hot reload)
	$(COMPOSE_DEV) up

.PHONY: dev-build
dev-build: ## Rebuild dev images
	$(COMPOSE_DEV) up --build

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

.PHONY: test
test: ## Run all tests
	npm test
	npm run test:integration
	npm run test:eval

.PHONY: test-unit
test-unit: ## Run tests/unit/ only
	npm test

.PHONY: test-integration
test-integration: ## Run tests/integration/ only
	npm run test:integration

.PHONY: test-eval
test-eval: ## Run tests/eval/ only
	npm run test:eval

.PHONY: lint
lint: ## Run TypeScript static checks
	npm run lint

.PHONY: format
format: ## Run formatting checks
	npm run format

.PHONY: typecheck
typecheck: ## Run TypeScript typecheck
	npm run lint

.PHONY: clean
clean: ## Remove __pycache__, *.pyc, and build artifacts
	npm run clean
