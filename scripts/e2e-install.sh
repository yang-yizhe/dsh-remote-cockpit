#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TMP="$(mktemp -d "${TMPDIR:-/tmp}/cockpit-e2e.XXXXXX")"
cleanup() {
  rm -rf "$TMP"
}
trap cleanup EXIT

PROFILE="cockpit-e2e-$$"
export DSH_HOME="$TMP/home"
mkdir -p "$DSH_HOME"

if command -v pnpm >/dev/null 2>&1; then
  :
elif [[ -n "${PNPM_NODE:-}" && -n "${PNPM_JS:-}" ]]; then
  mkdir -p "$TMP/bin"
  {
    printf '#!/bin/sh\nexec %q %q "$@"\n' "$PNPM_NODE" "$PNPM_JS"
  } > "$TMP/bin/pnpm"
  chmod +x "$TMP/bin/pnpm"
  PATH="$TMP/bin:$PATH"
else
  echo "pnpm is required (or set PNPM_NODE and PNPM_JS)" >&2
  exit 1
fi
export PATH

if [[ -n "${DSH_BIN:-}" ]]; then
  DSH=("$DSH_BIN")
elif command -v dsh >/dev/null 2>&1; then
  DSH=(dsh)
else
  : "${DSH_NODE_EXECUTABLE:?set DSH_NODE_EXECUTABLE or put dsh on PATH}"
  : "${DSH_INSTALL_DIR:?set DSH_INSTALL_DIR or put dsh on PATH}"
  DSH=(env ELECTRON_RUN_AS_NODE=1 "$DSH_NODE_EXECUTABLE" "$DSH_INSTALL_DIR/lib/bin.js")
fi

"${DSH[@]}" plugin --profile "$PROFILE" add "file:$ROOT"
"${DSH[@]}" --profile "$PROFILE" --dump-config | grep -q "dsh-remote-cockpit"

"${DSH[@]}" plugin --profile "$PROFILE" remove dsh-remote-cockpit
if "${DSH[@]}" --profile "$PROFILE" --dump-config | grep -q "name: dsh-remote-cockpit"; then
  echo "FAIL: plugin row remained after removal" >&2
  exit 1
fi

echo "PASS: clean profile install and removal"
