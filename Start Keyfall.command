#!/bin/zsh
set -e
cd "$(dirname "$0")"
if ! curl -fsS http://127.0.0.1:8765/ 2>/dev/null | grep -q '<title>Keyfall'; then
  .venv/bin/python server.py &
  server=$!
  trap 'kill "$server" 2>/dev/null || true' EXIT
  until curl -fsS http://127.0.0.1:8765/ >/dev/null 2>&1; do
    kill -0 "$server"
    sleep .3
  done
fi
open http://127.0.0.1:8765/
if [[ -n "$server" ]]; then wait "$server"; fi
