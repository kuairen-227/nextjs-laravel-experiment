# Evaluation entry points for the Laravel Rust comparison app.
#   make up | down | reset PHASE=n | test PHASE=n | migrate-check

APP_PORT ?= 8102
DB_PORT ?= 54102
PHASE ?= 3
RUST_TOOLCHAIN ?= 1.100.1

export RUSTUP_TOOLCHAIN := $(RUST_TOOLCHAIN)
export APP_PORT
export DB_PORT

BIN := target/debug/laravel-rust-skeleton
RUN := .run
COMPOSE := docker compose

.PHONY: up down reset test db toolchain build start stop migrate migrate-check

toolchain:
	@rustup toolchain list | grep -q '^$(RUST_TOOLCHAIN)' || rustup toolchain install $(RUST_TOOLCHAIN) --profile minimal

db:
	$(COMPOSE) up -d --wait

build: toolchain
	@./scripts/setup-env.sh
	@[ -d node_modules ] || npm ci
	npm run build
	@# The migrations! macro reads database/migrations at expansion time, which cargo does not track.
	@touch src/app.rs
	cargo build

start: stop
	@mkdir -p $(RUN)
	@nohup $(BIN) > $(RUN)/server.log 2>&1 & echo $$! > $(RUN)/server.pid
	@for i in $$(seq 1 60); do curl -fs http://127.0.0.1:$(APP_PORT)/up >/dev/null && exit 0; sleep 1; done; \
		echo "server did not become healthy"; cat $(RUN)/server.log; exit 1

stop:
	@./scripts/stop-server.sh $(RUN)/server.pid

migrate:
	cargo run --quiet -- migrate --force

up: db build migrate start

down: stop
	$(COMPOSE) down

reset: db build
	cargo run --quiet -- migrate:fresh --force
	cargo run --quiet -- fixture:load $(PHASE)

test: db build
	cargo test $(foreach n,$(shell seq 1 $(PHASE)),--test phase$(n))

migrate-check: db build
	./scripts/migrate-check.sh
