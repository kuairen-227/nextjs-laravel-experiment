# Evaluation entry points for the Laravel Go configuration (Goravel + Inertia + React + PostgreSQL 16).
# Ports: app 8101, PostgreSQL (host) 15101. Compose project name: lg.
SHELL := /bin/bash
.SHELLFLAGS := -eo pipefail -c
PHASE ?= 3
APP_PORT ?= 8101
BIN := tmp/server
PIDFILE := tmp/server.pid
COMPOSE := docker compose

.PHONY: up down reset test build env db-up stop-app

env:
	@test -f .env || cp .env.example .env
	@grep -q '^APP_KEY=base64' .env || ./$(BIN) artisan key:generate >/dev/null

db-up:
	@$(COMPOSE) up -d --wait db

build:
	@mkdir -p tmp
	@test -d node_modules || pnpm install --frozen-lockfile
	@pnpm exec vite build >/dev/null
	@go build -o $(BIN) .

stop-app:
	@if [ -f $(PIDFILE) ]; then kill $$(cat $(PIDFILE)) 2>/dev/null || true; : > $(PIDFILE); fi

up: db-up build env stop-app
	@./$(BIN) artisan migrate >/dev/null
	@nohup ./$(BIN) > tmp/server.log 2>&1 & echo $$! > $(PIDFILE)
	@for i in $$(seq 1 60); do curl -fs -o /dev/null http://127.0.0.1:$(APP_PORT)/login && echo "app: http://127.0.0.1:$(APP_PORT)" && exit 0; sleep 0.5; done; echo "app failed to start"; tail -20 tmp/server.log; exit 1

down: stop-app
	@$(COMPOSE) down

# make reset PHASE=n : drop everything, migrate, load the common fixture for phase n.
reset: db-up build env
	@./$(BIN) artisan migrate:fresh >/dev/null
	@./$(BIN) artisan app:seed --phase=$(PHASE)

# make test PHASE=n : server-side tests, then Playwright acceptance tests up to phase n.
test: db-up build env
	@$(COMPOSE) exec -T db psql -U lg -d postgres -tc "SELECT 1 FROM pg_database WHERE datname='lg_test'" | grep -q 1 || $(COMPOSE) exec -T db psql -U lg -d postgres -c 'CREATE DATABASE lg_test' >/dev/null
	@PHASE=$(PHASE) go test -p 1 ./... > tmp/gotest.log 2>&1; rc=$$?; grep -v 'no test files' tmp/gotest.log || true; exit $$rc
	@$(MAKE) --no-print-directory up
	@PHASE=$(PHASE) BASE_URL=http://127.0.0.1:$(APP_PORT) node --test --test-concurrency=1 tests/e2e/*.test.cjs
