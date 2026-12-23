#!/bin/bash
cd ~/Dev/rainline-worktrees/day-coast/dist || exit 1
same=0; bad=0
for f in index.html $(ls assets/index-*.js assets/index-*.css) models/strada.glb models/rival.bin mirage/light.bin mirage/roadside/front-colour.webp mirage/coast/probes.bin mirage/land/normal.webp "$@"; do
  [ -f "$f" ] || { echo "not in dist: $f"; continue; }
  want=$(shasum < "$f" | cut -c1-40); url="https://rainline.openwebarcade.com/$f"; [ "$f" = index.html ] && url="https://rainline.openwebarcade.com/"
  got=$(curl -sS --compressed --max-time 60 "$url" | shasum | cut -c1-40)
  if [ "$want" = "$got" ]; then same=$((same+1)); else bad=$((bad+1)); echo "DIFFERENT $f"; fi
done
echo "same $same different $bad"
