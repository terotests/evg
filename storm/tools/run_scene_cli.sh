#!/usr/bin/env bash
# ==============================================================================
# run_scene_cli.sh — build evg-scene (Semantic Stroke Reconstruction) and run it
# ==============================================================================
#
#   npm run storm:scene -- in.png hypothesis.scene outdir [--name dog]
#                           [--scale 4] [--rounds 6] [--reach 4]
#
# Besides the CLI outputs it writes <name>.html, an animation page that draws
# the fitted scene with the scene model compiled from Ranger.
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
build() {
  local LOG; LOG="$(mktemp)"
  node "$RR/dist/rgrc.js" -es6 "$@" >"$LOG" 2>&1 || true
  if grep -q 'FAIL' "$LOG"; then cat "$LOG"; rm -f "$LOG"; exit 1; fi
  rm -f "$LOG"
}
build storm/tools/evg_scene_cli.rgr "-d=$OUT" -o=evg_scene_cli.js -nodecli
build storm/EvgSceneModel.rgr "-d=$OUT" -o=evg_scene_model.js
[ -s "$OUT/evg_scene_cli.js" ] && [ -s "$OUT/evg_scene_model.js" ] || { echo "build failed"; exit 1; }
if [ "$#" -lt 3 ]; then node "$OUT/evg_scene_cli.js" "$@"; exit 0; fi
mkdir -p "$3"
node "$OUT/evg_scene_cli.js" "$@"
NAME=scene
ARGS=("$@")
for ((i = 0; i < ${#ARGS[@]}; i++)); do
  if [ "${ARGS[$i]}" = "--name" ]; then NAME="${ARGS[$((i + 1))]}"; fi
done
if [ -f "$3/$NAME.scene" ]; then
  node storm/tools/scene_demo.mjs "$OUT/evg_scene_model.js" "$3/$NAME.scene" "$3/$NAME.html" "$NAME"
fi
