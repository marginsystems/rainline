#!/bin/bash
S=$(cd "$(dirname "$0")" && pwd)
name=$1; tree=$2; shots=$3; parts=$4
[ -n "$name" ] && [ -d "$tree" ] && [ -f "$shots" ] && [ -n "$parts" ] || { echo "use: live.sh <name> <worktree> <absolute shots.json> <a,b,c>  (pictures of the live site, one job)"; exit 2; }
cd "$tree" || exit 2
yml=$S/live-$name.yml
cat > "$yml" <<YML
name: Live $name
on:
  push:
    branches: [claude/$name-live-on-github]
permissions:
  contents: read
jobs:
  look:
    runs-on: macos-15
    timeout-minutes: 25
    steps:
      - uses: actions/checkout@v4
        with: { sparse-checkout: film }
      - run: W=1920 H=1080 node film/stills.mjs https://rainline.openwebarcade.com/ film/shots.json "$parts"
      - uses: actions/upload-artifact@v4
        if: always()
        with: { name: live, path: out, compression-level: 0 }
YML
export GIT_INDEX_FILE=$S/live-$name.index
git read-tree HEAD
for f in stills.mjs inject.js; do git update-index --add --cacheinfo "100644,$(git hash-object -w "$S/film/$f"),film/$f"; done
git update-index --add --cacheinfo "100644,$(git hash-object -w "$shots"),film/shots.json"
git update-index --add --cacheinfo "100644,$(git hash-object -w "$yml"),.github/workflows/live-$name.yml"
made=$(git commit-tree "$(git write-tree)" -p HEAD -m "Live $name"); unset GIT_INDEX_FILE
for i in 1 2 3; do git -c http.postBuffer=524288000 -c http.version=HTTP/1.1 push -q -f origin "$made:refs/heads/claude/$name-live-on-github" && break; sleep 5; done
for i in 1 2 3 4 5 6 7 8; do sleep 4; run=$(gh run list -R marginsystems/rainline -b "claude/$name-live-on-github" -L 5 --json databaseId,headSha --jq ".[]|select(.headSha==\"$made\")|.databaseId"); [ -n "$run" ] && break; done
echo "run $run"
