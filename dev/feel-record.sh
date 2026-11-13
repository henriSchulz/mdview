#!/bin/bash
# The installed app, as it is, with a recorder in its pages (probe-record.js): use it as always —
# move blocks, type, scroll — and what was slow is written to ~/.cache/mdview-feel/<note>.record.json.
#
#   dev/feel-record.sh [FILE or FOLDER…]      (the app must not be running: close its windows first)
#   dev/feel-record.sh --show                 what was recorded, the worst first
#
# The recorder reads nothing of a note's text. While it runs, the page keeps nothing of its own
# between starts (the place a note was scrolled to); notes are saved as always.
D="$(cd "$(dirname "$0")" && pwd)"; out="$HOME/.cache/mdview-feel"
if [[ ${1:-} == --show ]]; then
  for f in "$out"/*.record.json; do
    [[ -f $f ]] || { echo "nothing recorded yet"; exit 0; }
    echo "== $(basename "$f" .record.json)"
    jq -r '.log[] | select(.kind == "start") | "   window \(.window | join("×")), ×\(.pixels) pixels, \(.nodes) elements"' "$f" | tail -1
    jq -r '.log[] | select(.kind | IN("drag", "press", "typing", "scroll", "hover")) | "   \(.kind)\(if .of then " (" + .of + ")" else "" end): \(.seconds) s, \(.framesPerSecond) frames/s, worst frame \(.worstFrame) ms, \(.lateFrames) late, blocked \(.blocked) ms, \(.eventsPerSecond) events/s"' "$f"
    jq -r '[.log[] | select(.kind == "blocked" or .kind == "late frame" or .kind == "drop")] | sort_by(-(.ms // .toNextFrames)) | .[:12][] | "   \(.kind) \(.ms // .toNextFrames) ms\(if .during then " during " + .during else "" end)\(if .sinceDrop then ", " + (.sinceDrop | tostring) + " ms after a drop" else "" end)  \(.lately // {} | to_entries | map("\(.key)×\(.value)") | join(" "))\(if .kind == "drop" then "" elif (.did // {}) == {} then "  — none of the timed work (so: the browser — styles, layout, painting, a picture)" else "  — " + (.did | to_entries | map("\(.key) \(.value) ms") | join(", ")) end)"' "$f"
  done
  exit 0
fi
pgrep -x mdview >/dev/null && { echo "Markdown Notes is running: close all its windows first (it stays for a moment after the last one)"; exit 1; }
mkdir -p "$out"; rm -f "$out"/*.record.json
app="$(command -v mdview || echo "$D/../bin/mdview")"
MDVIEW_PROBE="$D/probe-record.js" MDVIEW_PROBE_OUT="$out" MDVIEW_PROBE_MODE=1 exec "$app" "$@"
