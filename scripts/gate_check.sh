#!/usr/bin/env bash
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$PROJECT_DIR"

CARD_ID="${CARD_ID:-}"
if [[ "${1:-}" == "--card" && -n "${2:-}" ]]; then
  CARD_ID="$2"
fi

run_step() {
  local label="$1"
  shift
  echo "==> ${label}"
  local tmp_out
  tmp_out="$(mktemp)"
  set +e
  "$@" 2>&1 | tee "$tmp_out"
  local rc="${PIPESTATUS[0]}"
  set -e
  if [[ "$rc" -ne 0 ]]; then
    if [[ -n "$CARD_ID" ]]; then
      set +e
      node scripts/circuit_breaker.mjs record --card "$CARD_ID" --step "$label" --log-file "$tmp_out"
      local cb_rc=$?
      set -e
      rm -f "$tmp_out"
      if [[ "$cb_rc" -eq 2 ]]; then
        exit 2
      fi
    else
      rm -f "$tmp_out"
    fi
    exit "$rc"
  fi
  rm -f "$tmp_out"
}

run_step "[1/6] biome lint" npx biome lint .
run_step "[2/6] biome format check" npx biome format .
run_step "[3/6] tsc strict type check" npm run typecheck
run_step "[4/6] 0-Token AST architecture guard" node scripts/arch_lint.mjs
run_step "[5/6] guard existing tests against tampering" node scripts/guard_tests.mjs
run_step "[6/6] vitest run" npm test

if [[ -n "$CARD_ID" ]]; then
  node scripts/circuit_breaker.mjs reset --card "$CARD_ID"
fi

echo "ALL GATES PASSED."
