#!/usr/bin/env bash
# =============================================================================
# OopsieEats — bootstrap a LOCAL Supabase stack for Storage RLS verification.
#
# Non-production ONLY. Creates/uses a local Docker stack, enables Firebase
# third-party auth (project nutriview-943cd) and applies the proposed policy
# migration (scripts/local-supabase/migrations/*.sql) to the LOCAL database.
#
# Usage:
#   scripts/local-supabase/setup.sh [WORKDIR]     # default: <repo>/.local-supabase
# Afterwards:
#   MODE=synthetic node scripts/verify_supabase_rls_local.mjs   # no tokens needed
#   MODE=real       node scripts/verify_supabase_rls_local.mjs   # real Firebase ID tokens
#   scripts/local-supabase/teardown.sh [WORKDIR]                 # stop + remove stack
# =============================================================================
set -euo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
WORK="${1:-$REPO/.local-supabase}"
MIG="$REPO/scripts/local-supabase/migrations"

echo "[setup] workdir: $WORK"
mkdir -p "$WORK"
cd "$WORK"

if [ ! -d supabase ]; then
  echo "[setup] supabase init"
  npx --yes supabase@latest init --workdir . >/dev/null
fi

echo "[setup] enabling third-party Firebase auth (project nutriview-943cd) in config.jsonc"
node -e '
const fs = require("fs");
const p = process.argv[1];
let s = fs.readFileSync(p, "utf8");
const before = s;
s = s.replace(
  /("firebase":\s*\{\s*)"enabled": false,/,
  "$1\"enabled\": true,\n        \"project_id\": \"nutriview-943cd\","
);
if (s === before && !s.includes("\"project_id\": \"nutriview-943cd\"")) {
  console.error("[setup] ERROR: could not patch auth.third_party.firebase in config.jsonc");
  process.exit(1);
}
fs.writeFileSync(p, s);
console.log("[setup] config patched");
' "$WORK/supabase/config.jsonc"

echo "[setup] copying local RLS migration (NON-PRODUCTION)"
mkdir -p supabase/migrations
cp "$MIG"/*.sql supabase/migrations/

echo "[setup] starting local stack (docker)"
npx --yes supabase@latest start --workdir . | tail -1 || {
  echo "[setup] start failed — retrying once (transient openid-discovery timeouts happen)"
  npx --yes supabase@latest stop --workdir . >/dev/null 2>&1 || true
  npx --yes supabase@latest start --workdir . | tail -1
}

echo "[setup] applying migrations (db reset)"
npx --yes supabase@latest db reset --workdir . | grep -E "Applying|Finished|error|Error" || true

echo "[setup] done. Verify with:"
echo "  MODE=synthetic node $REPO/scripts/verify_supabase_rls_local.mjs"
