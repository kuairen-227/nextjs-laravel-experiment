#!/usr/bin/env sh
# Stops the background server started by `make start`, if any.
pidfile="$1"

if [ -f "$pidfile" ]; then
    kill "$(cat "$pidfile")" 2>/dev/null || true
    unlink "$pidfile"
fi
