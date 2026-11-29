#!/usr/bin/env bash
# Stops and removes the local Supabase stack created by scripts/local-supabase/setup.sh.
# Usage: scripts/local-supabase/teardown.sh [WORKDIR]
set -euo pipefail
REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
WORK="${1:-$REPO/.local-supabase}"
cd "$WORK"
npx --yes supabase@latest stop --workdir . --db-only 2>/dev/null || true
npx --yes supabase@latest stop --workdir . || true
echo "[teardown] local stack stopped (workdir kept at $WORK; delete manually if undesired)"
