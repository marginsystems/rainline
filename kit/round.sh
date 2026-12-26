#!/bin/bash
S=$(cd "$(dirname "$0")" && pwd)
name=$1; tree=$2; shots=$3; parts=$4; jumps=$5
[ -n "$name" ] && [ -d "$tree" ] && [ -f "$shots" ] && [ -n "$parts" ] || { echo "use: round.sh <name> <worktree> <shots.json> '\"a,b\",\"c,d\"'"; exit 2; }
python3 -c "
import json, sys
silent = [shot['name'] for shot in json.load(open('$shots')) if 'sound=1' not in shot['query']]
if silent: sys.exit('no sound=1 in the query, these would never load: ' + ', '.join(silent))" || exit 2
cd "$tree" || exit 2
yml=$S/round-$name.yml
cat > "$yml" <<YML
name: Look $name
on:
  push:
    branches: [claude/$name-look-on-github]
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
  look:
    needs: build
    strategy:
      fail-fast: false
      matrix:
        shots: [$parts]
    runs-on: macos-15
    timeout-minutes: 30
    steps:
      - uses: actions/checkout@v4
        with: { sparse-checkout: film }
      - uses: actions/download-artifact@v4
        with: { name: dist, path: dist }
      - run: |
          node film/serve.mjs dist 5199 &
          sleep 2
          W=1920 H=1080 SCALE=${SCALE:-1} node film/stills.mjs http://localhost:5199/ film/shots.json "\${{ matrix.shots }}"
      - run: echo "id=\$(echo '\${{ matrix.shots }}' | cut -d, -f1)" >> "\$GITHUB_OUTPUT"
        id: part
        if: always()
      - uses: actions/upload-artifact@v4
        if: always()
        with: { name: "look-\${{ steps.part.outputs.id }}", path: out, compression-level: 0 }
YML
[ -n "$MEM" ] && cat >> "$yml" <<YML
  memory:
    needs: build
    runs-on: ubuntu-latest
    timeout-minutes: 30
    steps:
      - uses: actions/checkout@v4
        with: { sparse-checkout: film }
      - uses: actions/download-artifact@v4
        with: { name: dist, path: dist }
      - run: |
          mkdir -p out
          node film/serve.mjs dist 5201 &
          sleep 2
          CHROME=/usr/bin/google-chrome ANGLE=swiftshader PHONE=1 timeout 1200 node film/mem.mjs "http://localhost:5201/?mute=1" phone 2>&1 | tee out/memory.txt
      - uses: actions/upload-artifact@v4
        if: always()
        with: { name: memory, path: out, compression-level: 0 }
YML
[ -n "$SPEED" ] && cat >> "$yml" <<YML
  speed:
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
          NET=50 node film/speed.mjs 3 live=https://rainline.openwebarcade.com/?mute=1 new=http://localhost:5199/?mute=1 2>&1 | tee out-speed.txt
          mkdir -p out && mv out-speed.txt out/speed.txt
      - uses: actions/upload-artifact@v4
        if: always()
        with: { name: speed, path: out, compression-level: 0 }
YML
[ -n "$COST" ] && cat >> "$yml" <<YML
  cost:
    needs: build
    runs-on: macos-15
    timeout-minutes: 30
    steps:
      - uses: actions/checkout@v4
        with: { sparse-checkout: film }
      - uses: actions/download-artifact@v4
        with: { name: dist, path: dist }
      - run: |
          node film/serve.mjs dist 5199 &
          sleep 2
          for turn in 1 2; do
            echo "live \$turn"; W=1920 H=1080 node film/stills.mjs https://rainline.openwebarcade.com/ film/cost.json "" out/live
            echo "new \$turn"; W=1920 H=1080 node film/stills.mjs http://localhost:5199/ film/cost.json "" out/new
          done
      - uses: actions/upload-artifact@v4
        if: always()
        with: { name: cost, path: out, compression-level: 0 }
YML
[ -n "$CLIPS" ] && cat >> "$yml" <<YML
  clips:
    needs: build
    strategy:
      fail-fast: false
      matrix:
        shot: [$CLIPS]
    runs-on: macos-15
    timeout-minutes: 45
    steps:
      - uses: actions/checkout@v4
        with: { sparse-checkout: film }
      - uses: actions/download-artifact@v4
        with: { name: dist, path: dist }
      - run: |
          curl -sSfL -o /tmp/ffmpeg https://github.com/eugeneware/ffmpeg-static/releases/download/b6.1.1/ffmpeg-darwin-arm64 && chmod +x /tmp/ffmpeg && sudo mv /tmp/ffmpeg /usr/local/bin/ffmpeg
          mkdir -p out
          node film/serve.mjs dist 5199 &
          sleep 2
          for turn in 1 2 3; do echo "take \$turn"; node film/film.mjs http://localhost:5199/ film/clips.json "\${{ matrix.shot }}" 1 out && break; done
          [ "\$(stat -f %z "out/\${{ matrix.shot }}.wav")" -gt 44 ]
          ffmpeg -nostdin -v error -y -i "out/\${{ matrix.shot }}.mkv" -i "out/\${{ matrix.shot }}.wav" -c:v libx264 -preset slow -crf 19 -pix_fmt yuv420p -c:a aac -b:a 192k -movflags +faststart -shortest "out/\${{ matrix.shot }}.mp4"
          rm "out/\${{ matrix.shot }}.mkv"
          ls -la out
      - uses: actions/upload-artifact@v4
        if: always()
        with: { name: "clip-\${{ matrix.shot }}", path: out, compression-level: 0 }
YML
[ -n "$OPENING" ] && cat >> "$yml" <<YML
  opening:
    needs: build
    runs-on: macos-15
    timeout-minutes: 20
    steps:
      - uses: actions/checkout@v4
        with: { sparse-checkout: film }
      - uses: actions/download-artifact@v4
        with: { name: dist, path: dist }
      - run: |
          node film/serve.mjs dist 5199 &
          sleep 2
          node film/still.mjs "http://localhost:5199/?mute=1" wide 2560 1080 12 20
          node film/still.mjs "http://localhost:5199/?mute=1" upright 1200 1600 12 20
          node film/still.mjs "http://localhost:5199/?mute=1" og 1280 720 20
          node film/still.mjs "http://localhost:5199/?mute=1" menu 1720 1000 20
          node film/still.mjs "http://localhost:5199/?mute=1" phone 390 844 20
      - uses: actions/upload-artifact@v4
        if: always()
        with: { name: opening, path: out, compression-level: 0 }
YML
[ -n "$jumps" ] && cat >> "$yml" <<YML
  jumps-before:
    runs-on: macos-15
    timeout-minutes: 30
    steps:
      - uses: actions/checkout@v4
        with: { sparse-checkout: film }
      - run: W=960 H=540 node film/pops.mjs https://rainline.openwebarcade.com/ film/pops.json $jumps
      - uses: actions/upload-artifact@v4
        if: always()
        with: { name: jumps-before, path: out, compression-level: 0 }
  jumps-after:
    needs: build
    runs-on: macos-15
    timeout-minutes: 30
    steps:
      - uses: actions/checkout@v4
        with: { sparse-checkout: film }
      - uses: actions/download-artifact@v4
        with: { name: dist, path: dist }
      - run: |
          node film/serve.mjs dist 5199 &
          sleep 2
          W=960 H=540 node film/pops.mjs http://localhost:5199/ film/pops.json $jumps
      - uses: actions/upload-artifact@v4
        if: always()
        with: { name: jumps-after, path: out, compression-level: 0 }
YML
[ -n "$TRACE" ] && cat >> "$yml" <<YML
  trace:
    needs: build
    runs-on: macos-15
    timeout-minutes: 30
    steps:
      - uses: actions/checkout@v4
        with: { sparse-checkout: film }
      - uses: actions/download-artifact@v4
        with: { name: dist, path: dist }
      - run: |
          node film/serve.mjs dist 5199 &
          sleep 2
          FROM=${FROM:-205} W=960 H=540 node film/gltrace.mjs http://localhost:5199/ film/pops.json $TRACE
      - uses: actions/upload-artifact@v4
        if: always()
        with: { name: trace, path: out, compression-level: 0 }
YML
export GIT_INDEX_FILE=$S/round-$name.index
git read-tree HEAD && git add -A -- . ':!film' ':!out' 2>/dev/null
[ -n "$TUNE" ] && for f in $(cd "$TUNE" && find src sim -type f 2>/dev/null); do git update-index --add --cacheinfo "100644,$(git hash-object -w "$TUNE/$f"),$f"; done
git update-index --add --cacheinfo "100644,$(git hash-object -w "${POPSFILE:-$S/pops.json}"),film/pops.json"
git update-index --add --cacheinfo "100644,$(git hash-object -w "${COSTFILE:-$S/cost.json}"),film/cost.json"
git update-index --add --cacheinfo "100644,$(git hash-object -w "${CLIPSFILE:-$S/clips.json}"),film/clips.json"
for f in stills.mjs serve.mjs inject.js pops.mjs still.mjs film.mjs mem.mjs speed.mjs gltrace.mjs; do git update-index --add --cacheinfo "100644,$(git hash-object -w "$S/film/$f"),film/$f"; done
git update-index --add --cacheinfo "100644,$(git hash-object -w "$shots"),film/shots.json"
git update-index --add --cacheinfo "100644,$(git hash-object -w "$yml"),.github/workflows/look-$name.yml"
made=$(git commit-tree "$(git write-tree)" -p HEAD -m "Look $name"); unset GIT_INDEX_FILE
for i in 1 2 3; do git -c http.postBuffer=524288000 -c http.version=HTTP/1.1 push -q -f origin "$made:refs/heads/claude/$name-look-on-github" && break; sleep 5; done
[ -n "$NOID" ] && { echo "pushed $made"; exit 0; }
for i in 1 2 3 4 5 6 7 8; do sleep 4; run=$(gh run list -R marginsystems/rainline -b "claude/$name-look-on-github" -L 5 --json databaseId,headSha --jq ".[]|select(.headSha==\"$made\")|.databaseId"); [ -n "$run" ] && break; done
echo "run $run"
