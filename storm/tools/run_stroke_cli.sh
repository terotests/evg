#!/usr/bin/env bash
# ==============================================================================
# run_stroke_cli.sh — build evg-stroke (StrokeTrace) and run it on an image
# ==============================================================================
#
#   npm run storm:stroke -- in.png outdir [--name dog] [--sections "..."]
#                            [--focus eyes] [--strokeCost 300] ...
#
# Uses a Ranger checkout in RANGER_ROOT, else node_modules/ranger-compiler.
set -eu
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"
RR="${RANGER_ROOT:-$ROOT/node_modules/ranger-compiler}"
if [ -f "$RR/compiler/Lang.rgr" ]; then
  export RANGER_LIB="$RR/compiler/Lang.rgr:$RR/lib/stdops.rgr"
else
  export RANGER_LIB="$RR/dist/Lang.rgr:$RR/dist/stdops.rgr"
fi
OUT="$ROOT/storm/bin"
mkdir -p "$OUT"
LOG="$(mktemp)"
node "$RR/dist/rgrc.js" -es6 storm/tools/evg_stroke_cli.rgr "-d=$OUT" -o=evg_stroke_cli.js -nodecli >"$LOG" 2>&1 || true
if grep -q 'FAIL' "$LOG" || [ ! -s "$OUT/evg_stroke_cli.js" ]; then
  cat "$LOG"; rm -f "$LOG"; exit 1
fi
rm -f "$LOG"
if [ "$#" -ge 2 ]; then mkdir -p "$2"; fi
node "$OUT/evg_stroke_cli.js" "$@"
