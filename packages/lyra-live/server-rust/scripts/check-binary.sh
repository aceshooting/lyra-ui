#!/usr/bin/env bash
# Checks the release binary with `lyra-live check-server`, as a deployment would: first open with
# the fake provider (read-only checks, then one chat turn), then behind a throwaway password,
# where an anonymous check must fail with 401 on /config and a second sign-in must see the turn of
# the first. Needs `cargo build --release` and a built lyra-live
# (`pnpm --filter @aceshooting/lyra-live build`).
#
#   packages/lyra-live/server-rust/scripts/check-binary.sh
set -euo pipefail

crate=$(cd "$(dirname "$0")/.." && pwd)
binary="$crate/target/release/lyra-live-server"
cli="$crate/../bin/lyra-live.mjs"
port=${LYRA_LIVE_CHECK_PORT:-18787}
base="http://127.0.0.1:$port/api/live"
pid=""

stop() {
  if [[ -n "$pid" ]]; then
    kill "$pid" 2>/dev/null || true
    wait "$pid" 2>/dev/null || true
    pid=""
  fi
}
trap stop EXIT

start() {
  env LYRA_LIVE_FAKE_REPLY=ok LYRA_LIVE_HISTORY=memory LYRA_LIVE_SHARED_HISTORY=1 LYRA_LIVE_PORT="$port" LYRA_LIVE_BASE_PATH=/api/live "$@" "$binary" &
  pid=$!
  for _ in $(seq 1 50); do
    if curl -s -o /dev/null "$base/config"; then return 0; fi
    sleep 0.1
  done
  echo "the server did not start" >&2
  return 1
}

if refusal=$(env LYRA_LIVE_FAKE_REPLY=ok LYRA_LIVE_HISTORY=memory LYRA_LIVE_PORT="$port" timeout 10 "$binary" 2>&1); then
  echo "the server stored conversations without LYRA_LIVE_SHARED_HISTORY=1" >&2
  exit 1
fi
if [[ "$refusal" != *LYRA_LIVE_SHARED_HISTORY=1* ]]; then
  echo "the refused start does not name LYRA_LIVE_SHARED_HISTORY=1: $refusal" >&2
  exit 1
fi

start
node "$cli" check-server "$base"
node "$cli" check-server "$base" --chat
stop

password=$(head -c 18 /dev/urandom | base64)
secret=$(head -c 36 /dev/urandom | base64)
start LYRA_LIVE_PASSWORD="$password" LYRA_LIVE_SESSION_SECRET="$secret" LYRA_LIVE_INSECURE_COOKIES=1
status=$(curl -s -o /dev/null -w '%{http_code}' "$base/config")
if [[ "$status" != 401 ]]; then
  echo "anonymous /config answered $status, expected 401" >&2
  exit 1
fi
append_status=$(curl -s -o /dev/null -w '%{http_code}' -H 'content-type: application/json' \
  -d '{"id":"rec-0001-check","conversationId":"conv-0001-check","createdAt":"2026-12-18T10:00:00.000Z","mode":"byok","provider":"fake","model":"fake-model","prompt":"hi","reply":"ok","dashboards":[],"toolCalls":[],"usage":{"input":1,"output":1},"usageSource":"browser","outcome":"ok"}' \
  "$base/history")
if [[ "$append_status" != 401 ]]; then
  echo "anonymous POST /history answered $append_status, expected 401" >&2
  exit 1
fi
if node "$cli" check-server "$base" >/dev/null; then
  echo "an anonymous check-server passed behind a password" >&2
  exit 1
fi

# Prints the cookie of a new session.
sign_in() {
  curl -s -D - -o /dev/null -H 'content-type: application/json' -d "{\"password\":\"$password\"}" "$base/login" |
    sed -n 's/^set-cookie: \([^;]*\).*/\1/p'
}
curl -s -o /dev/null -H "cookie: $(sign_in)" -H 'content-type: application/json' -d '{"model":"fake-model","prompt":"hi"}' "$base/chat"
history=$(curl -s -H "cookie: $(sign_in)" "$base/history") || history=
if [[ "$history" != *'"firstPrompt":"hi"'* ]]; then
  echo "a second sign-in does not see the conversation of the first" >&2
  exit 1
fi
echo "ok: open checks pass, the password-protected server refuses anonymous checks and keeps one history"
