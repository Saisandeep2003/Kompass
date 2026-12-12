#!/usr/bin/env bash
# Run Kompass work units unattended with Claude Code, one `claude -p` session per unit.
#
#   ./run-claude-code.sh requirements technical-university-of-munich   # every draft programme of one university
#   ./run-claude-code.sh programmes   technical-university-of-munich   # list one university's programmes
#
# Needs: Claude Code installed and logged in (or ANTHROPIC_API_KEY set), npm install done, .env filled in.
# BUDGET (USD per unit, default 5) and MAX_UNITS (default 50) cap the spend of one call to this script.
set -euo pipefail
cd "$(dirname "$0")"

MODE="${1:?mode: requirements | programmes}"
INSTITUTION="${2:?institution slug, e.g. technical-university-of-munich}"
BUDGET="${BUDGET:-5}"
MAX_UNITS="${MAX_UNITS:-50}"
mkdir -p work

run_unit() {
  local unit="$1"
  echo "→ $(echo "$unit" | node -e 'const u=JSON.parse(require("fs").readFileSync(0,"utf8"));console.log(u.mode, u.programme_id ?? u.institution_slug, "run", u.run_id)')"
  # dontAsk: anything not allowed in .claude/settings.json is denied, never prompted.
  claude -p "/kompass-run $unit" \
    --permission-mode dontAsk \
    --max-budget-usd "$BUDGET" \
    --output-format json >> work/claude-runs.jsonl
}

if [ "$MODE" = "programmes" ]; then
  run_unit "$(node tools/work-unit.mjs new programmes --institution "$INSTITUTION" --language en)"
  exit 0
fi

for ((i = 1; i <= MAX_UNITS; i++)); do
  unit="$(node tools/work-unit.mjs next requirements --institution "$INSTITUTION" --language en)"
  if echo "$unit" | grep -q '"done": true'; then echo "No draft programmes left for $INSTITUTION."; break; fi
  run_unit "$unit"
done
