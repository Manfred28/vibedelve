#!/bin/sh
# Every move of a boss, rendered over its own arena, as one picture for the design review and the rating.
#   scripts/capture-boss-sheet.sh SIEGE_SIPHON NORMAL out.png
set -e
BOSS=${1:-SIEGE_SIPHON}; TIER=${2:-NORMAL}; OUT=${3:-boss-sheet.png}
CHROME=${CHROME:-"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"}
PORT=4187
cd "$(dirname "$0")/.."
./node_modules/.bin/vite --host 127.0.0.1 --port $PORT --strictPort >/dev/null 2>&1 &
SERVER=$!
PROFILE=$(mktemp -d)
trap 'kill $SERVER 2>/dev/null; rm -rf "$PROFILE"' EXIT
until curl -s "http://127.0.0.1:$PORT" >/dev/null; do sleep 0.3; done
"$CHROME" --headless --disable-gpu --hide-scrollbars --user-data-dir="$PROFILE" \
  --window-size=2600,${HEIGHT:-3300} --virtual-time-budget=20000 --screenshot="$OUT" \
  "http://127.0.0.1:$PORT/?bossSheet=$BOSS&tier=$TIER" >/dev/null 2>&1
# Smaller, and in two halves, so that details survive being looked at
if command -v sips >/dev/null; then
  HALF=$(( ${HEIGHT:-3300} / 2 ))
  for i in 0 1; do
    sips -c $HALF 2600 --cropOffset $(( i * HALF + 1 )) 1 -s format jpeg -s formatOptions 70 "$OUT" --out "${OUT%.png}-$((i + 1)).jpg" >/dev/null
  done
fi
echo "$OUT"
