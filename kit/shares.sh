#!/bin/bash
S=$(cd "$(dirname "$0")" && pwd)
name=$1; tree=$2; shots=${3:-$S/shares.json}
[ -n "$name" ] && [ -d "$tree" ] && [ -f "$shots" ] || { echo "use: shares.sh <name> <worktree> [shots.json]"; exit 2; }
cd "$tree" || exit 2
yml=$S/shares-$name.yml
cat > "$yml" <<YML
name: Shares $name
on:
  push:
    branches: [claude/$name-shares-on-github]
permissions:
  contents: read
jobs:
  build:
    runs-on: ubuntu-latest
    timeout-minutes: 10
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22.23.0, cache: npm }
      - run: npm ci --no-audit --no-fund && node node_modules/vite/bin/vite.js build | tail -3
      - uses: actions/upload-artifact@v4
        with: { name: dist, path: dist, compression-level: 0 }
  shares:
    needs: build
    runs-on: macos-15
    timeout-minutes: 40
    steps:
      - uses: actions/checkout@v4
        with: { sparse-checkout: film }
      - uses: actions/download-artifact@v4
        with: { name: dist, path: dist }
      - run: |
          node film/serve.mjs dist 5199 &
          sleep 2
          echo "NEW"; node film/shares.mjs http://localhost:5199/ film/shares.json "" out/new
          echo "LIVE"; node film/shares.mjs https://rainline.openwebarcade.com/ film/shares.json "bridge,arch,leap" out/live
      - uses: actions/upload-artifact@v4
        if: always()
        with: { name: shares, path: out, compression-level: 0 }
YML
export GIT_INDEX_FILE=$S/shares-$name.index
git read-tree HEAD && git add -A -- . ':!film' ':!out' 2>/dev/null
for f in shares.mjs tape.js serve.mjs inject.js; do git update-index --add --cacheinfo "100644,$(git hash-object -w "$S/film/$f"),film/$f"; done
git update-index --add --cacheinfo "100644,$(git hash-object -w "$shots"),film/shares.json"
git update-index --add --cacheinfo "100644,$(git hash-object -w "$yml"),.github/workflows/shares-$name.yml"
made=$(git commit-tree "$(git write-tree)" -p HEAD -m "Shares $name"); unset GIT_INDEX_FILE
for i in 1 2 3; do git -c http.postBuffer=524288000 -c http.version=HTTP/1.1 push -q -f origin "$made:refs/heads/claude/$name-shares-on-github" && break; sleep 5; done
for i in 1 2 3 4 5 6 7 8; do sleep 4; run=$(gh run list -R marginsystems/rainline -b "claude/$name-shares-on-github" -L 5 --json databaseId,headSha --jq ".[]|select(.headSha==\"$made\")|.databaseId"); [ -n "$run" ] && break; done
echo "run $run"
