#!/usr/bin/env bash
# Makes sure a Docker daemon is reachable and the `postgres:16` image is present.
# In the sandboxed evaluation containers dockerd is not started automatically,
# and Docker Hub can answer 429 (rate limit): fall back to the official-image
# mirror at mirror.gcr.io and tag it `postgres:16`.
set -u
LOG_DIR="${LR_RUN_DIR:-$(cd "$(dirname "$0")/.." && pwd)/.run}"
mkdir -p "$LOG_DIR"

if ! docker info >/dev/null 2>&1; then
  if command -v dockerd >/dev/null 2>&1; then
    echo "[ensure-docker] starting dockerd (log: $LOG_DIR/dockerd.log)"
    (nohup dockerd >"$LOG_DIR/dockerd.log" 2>&1 &)
    for _ in $(seq 1 30); do docker info >/dev/null 2>&1 && break; sleep 1; done
  fi
fi
docker info >/dev/null 2>&1 || { echo "[ensure-docker] docker is not available" >&2; exit 1; }

if ! docker image inspect postgres:16 >/dev/null 2>&1; then
  if ! docker pull postgres:16 >/dev/null 2>&1; then
    echo "[ensure-docker] docker.io pull failed; using mirror.gcr.io/library/postgres:16"
    docker pull mirror.gcr.io/library/postgres:16 >/dev/null && docker tag mirror.gcr.io/library/postgres:16 postgres:16
  fi
fi
docker image inspect postgres:16 >/dev/null 2>&1 || { echo "[ensure-docker] postgres:16 unavailable" >&2; exit 1; }
