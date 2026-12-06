# Issue Tracker 比較実験: Next.js + Go 構成
# 評価入口: make up / down / reset PHASE=n / test PHASE=n   （make -C apps/nextjs-go <target> でも可）
SHELL := /bin/bash
PHASE ?= 1
export GOTOOLCHAIN := local
export NODE_PATH ?= $(shell npm root -g 2>/dev/null)

.PHONY: up down reset test test-server test-e2e build

build:
	./scripts/dev.sh build

up:
	./scripts/dev.sh up

down:
	./scripts/dev.sh down

reset:
	./scripts/dev.sh reset $(PHASE)

# サーバー側テスト（認証・認可・プロジェクト境界・業務ルール）。専用DB ng_test を使用。
test-server:
	./scripts/dev.sh up
	cd backend && go test -count=1 ./...

# 画面操作テスト（Playwright + Chromium）。Phase 1..PHASE の共通受け入れ条件を実行。
test-e2e:
	./scripts/dev.sh up
	./scripts/dev.sh reset $(PHASE)
	node --test --test-concurrency=1 --test-reporter=spec $$(for p in $$(seq 1 $(PHASE)); do echo e2e/phase$$p.test.cjs; done)

test:
	$(MAKE) test-server PHASE=$(PHASE)
	$(MAKE) test-e2e PHASE=$(PHASE)
