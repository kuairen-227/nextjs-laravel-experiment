# Laravel Rust (Loco + axum-inertia + React) — evaluation entry points.
#   make up | down | reset PHASE=1|2|3 | test PHASE=1|2|3
SHELL := /bin/bash
APP_DIR := $(abspath $(dir $(lastword $(MAKEFILE_LIST))))
RUN_DIR := $(APP_DIR)/.run
PORT ?= 8201
PHASE ?= 3
BIN := $(APP_DIR)/target/debug/issue_tracker-cli
NODE_GLOBAL := $(shell npm root -g 2>/dev/null)
DB_USER := lr
export PORT
export LR_RUN_DIR := $(RUN_DIR)

.PHONY: up down reset test db frontend build server-start server-stop

db:
	@cd $(APP_DIR) && ./scripts/ensure-docker.sh
	@cd $(APP_DIR) && docker compose up -d --wait db
	@# the test database is created by docker/initdb on first start; make sure it exists anyway
	@docker exec lr-db psql -U $(DB_USER) -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname='lr_test'" | grep -q 1 \
	  || docker exec lr-db psql -U $(DB_USER) -d postgres -c "CREATE DATABASE lr_test OWNER $(DB_USER)"

frontend:
	@cd $(APP_DIR)/frontend && { [ -d node_modules ] || npm ci --no-audit --no-fund; } && npm run build

build: frontend
	@cd $(APP_DIR) && cargo build

server-stop:
	@if [ -s $(RUN_DIR)/server.pid ]; then kill $$(cat $(RUN_DIR)/server.pid) 2>/dev/null || true; : > $(RUN_DIR)/server.pid; fi
	@pkill -f "[i]ssue_tracker-cli start" 2>/dev/null || true

server-start: server-stop
	@mkdir -p $(RUN_DIR)
	@cd $(APP_DIR) && $(BIN) db migrate >/dev/null 2>&1
	@cd $(APP_DIR) && (nohup $(BIN) start > $(RUN_DIR)/server.log 2>&1 & echo $$! > $(RUN_DIR)/server.pid)
	@$(APP_DIR)/scripts/wait-http.sh http://localhost:$(PORT)/_ping 90
	@echo "app: http://localhost:$(PORT)"

up: db build server-start

down: server-stop
	@cd $(APP_DIR) && docker compose down

# Initialise the database (schema + common fixture of PHASE). The server may keep running.
reset: db build
	@cd $(APP_DIR) && $(BIN) db migrate >/dev/null 2>&1
	@cd $(APP_DIR) && $(BIN) task reset_fixture phase:$(PHASE)
	@echo "fixture phase $(PHASE) loaded"

test: db build
	@set -u; status=0; \
	files=""; tests=""; \
	for n in $$(seq 1 $(PHASE)); do files="$$files,phase$$n.spec.js"; tests="$$tests --test phase$$n"; done; \
	files=$${files#,}; \
	echo "== server-side tests (cargo test, phases 1..$(PHASE)) =="; \
	( cd $(APP_DIR) && cargo test $$tests ) || status=1; \
	echo "== browser tests (Playwright + Chromium, phases 1..$(PHASE)) =="; \
	$(MAKE) --no-print-directory server-start || exit 1; \
	( cd $(APP_DIR) && NODE_PATH=$(NODE_GLOBAL) BASE_URL=http://localhost:$(PORT) E2E_FILES=$$files \
	    playwright test -c e2e/playwright.config.js --trace off ) || status=1; \
	$(MAKE) --no-print-directory server-stop; \
	if [ $$status -eq 0 ]; then echo "ALL TESTS PASSED (phase $(PHASE))"; else echo "TESTS FAILED (phase $(PHASE))"; fi; \
	exit $$status
