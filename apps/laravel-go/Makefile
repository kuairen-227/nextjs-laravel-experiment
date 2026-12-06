# Laravel Go 構成の評価用入口。アプリ 127.0.0.1:8101 / PostgreSQL 16 127.0.0.1:54101
export GOTOOLCHAIN ?= go1.27.4
export DATABASE_URL ?= postgres://postgres:postgres@127.0.0.1:54101/laravel_go?sslmode=disable
export SERVER_HOST ?= 127.0.0.1
export SERVER_PORT ?= 8101
export APP_URL ?= http://127.0.0.1:8101
export APP_ENV ?= local
export APP_DEBUG ?= false

PHASE ?= 3
PID_FILE := storage/framework/app.pid
LOG_FILE := storage/logs/app.out.log
COMPOSE := docker compose

.PHONY: up down db build migrate reset test migrate-check stop-app

db:
	@docker info >/dev/null 2>&1 || (setsid nohup dockerd >/tmp/dockerd.log 2>&1 & sleep 8)
	$(COMPOSE) up -d --wait db

.env:
	cp .env.example .env
	sed -i 's#^DATABASE_URL=.*#DATABASE_URL=$(DATABASE_URL)#' .env
	go run . key:generate

node_modules/.package-lock.json: package-lock.json
	npm ci

public/build/manifest.json: node_modules/.package-lock.json $(shell find resources -type f)
	npm run build

app: $(shell find . -name '*.go' -not -path './node_modules/*') go.mod go.sum
	go build -o app .

build: .env app public/build/manifest.json

migrate: build db
	./app migrate

stop-app:
	@if [ -f $(PID_FILE) ]; then kill $$(cat $(PID_FILE)) 2>/dev/null || true; fi

up: migrate stop-app
	@mkdir -p storage/logs
	@nohup ./app serve >$(LOG_FILE) 2>&1 & echo $$! >$(PID_FILE)
	@for i in $$(seq 1 60); do curl -fs http://127.0.0.1:$(SERVER_PORT)/up >/dev/null 2>&1 && echo "up: $(APP_URL)" && exit 0; sleep 1; done; echo "app did not start"; tail -n 30 $(LOG_FILE); exit 1

down: stop-app
	$(COMPOSE) down

reset: migrate
	./app fixtures:load --phase=$(PHASE)

test: build db
	go vet ./...
	go test ./... -count=1 -run '$(shell ./scripts/test-pattern.sh $(PHASE))'

migrate-check: build db
	./scripts/migrate-check.sh
