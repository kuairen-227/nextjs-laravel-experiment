# Next.js Go（App Router route.go）構成の評価入口
# アプリ: http://127.0.0.1:8103 / PostgreSQL 16: 127.0.0.1:54103 (DB nextjs_go) / Compose: exp-nextjs-go
SHELL := /bin/bash
export GOTOOLCHAIN ?= go1.27.4
export DATABASE_URL ?= postgres://postgres:postgres@127.0.0.1:54103/nextjs_go?sslmode=disable
export APP_PORT ?= 8103
# Next.js(Turbopack)は内部で GOTOOLCHAIN=local を使うため、PATH先頭に Go 1.27.4 を置く
GO_ROOT := $(shell GOTOOLCHAIN=$(GOTOOLCHAIN) go env GOROOT)
export PATH := $(GO_ROOT)/bin:$(PATH)
export TURBOPACK_GO := $(GO_ROOT)/bin/go
PHASE ?= 3
DC := docker compose -f compose.yaml

.PHONY: up down reset test migrate-check db-up migrate build start stop docker-ensure

up: docker-ensure db-up migrate build start

down: stop
	$(DC) down

docker-ensure:
	@docker info >/dev/null 2>&1 || { echo "starting dockerd..."; (setsid nohup dockerd >/tmp/dockerd.log 2>&1 &); for i in $$(seq 1 30); do docker info >/dev/null 2>&1 && break; sleep 1; done; }
	@docker info >/dev/null 2>&1

db-up: docker-ensure
	$(DC) up -d --wait db

migrate:
	./scripts/migrate.sh

build:
	@[ -d node_modules ] || npm ci
	npm run build

start:
	./scripts/start.sh

stop:
	./scripts/stop.sh

# DBを初期化し、該当Phaseの共通fixtureを投入（アプリは起動したままでよい）
reset: db-up
	./scripts/reset.sh $(PHASE)

# 当該Phaseまでの受け入れ確認（実装者側の参考値）
test: up
	./scripts/test.sh $(PHASE)

# Phase 2のDBへPhase 3スキーマを適用する移行確認（Phase 3 fixtureへのリセットは行わない）
migrate-check: up
	./scripts/migrate-check.sh
