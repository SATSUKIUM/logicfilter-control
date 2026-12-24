#!/bin/sh
set -eu
export LF_TEST_SOCKET="$(mktemp -d /tmp/lf-test-XXXXXX)/redis.sock"
redis-server --port 0 --unixsocket "$LF_TEST_SOCKET" --save "" --appendonly no --dir "$(dirname "$LF_TEST_SOCKET")" > /dev/null &
pid=$!
trap 'kill "$pid" || true' EXIT
sleep 0.4
redis-cli -s "$LF_TEST_SOCKET" -n 2 HSET parameters:LogicFilter trigger-signals '(0 0xc0a80101 0 0)' trigger-expression 0
cargo test --manifest-path src-tauri/Cargo.toml
