#!/bin/bash
S=$(cd "$(dirname "$0")" && pwd)
name=$1; tree=$2; shots=$3; parts=$4
[ -n "$name" ] && [ -d "$tree" ] && [ -f "$shots" ] && [ -n "$parts" ] || { echo "use: bake.sh <name> <worktree> <shots.json> '\"a,b\",\"c,d\"'"; exit 2; }
cd "$tree" || exit 2
yml=$S/bake-$name.yml
cat > "$yml" <<YML
name: Bake and look $name
on:
  push:
    branches: [claude/$name-bake-on-github]
permissions:
  contents: read
jobs:
  bake:
    runs-on: ubuntu-24.04
    timeout-minutes: 45
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22.23.0, cache: npm }
      - uses: actions/cache@v4
        with: { path: ~/blender.tar.xz, key: blender-4.4.3-linux-tar }
      - name: Tools
        run: |
          (sudo apt-get update -qq && sudo apt-get install -y -qq libxi6 libxxf86vm1 libxfixes3 libxrender1 libgl1 libegl1 libxkbcommon0 libsm6 > /dev/null) &
          (npm ci --no-audit --no-fund > /dev/null) &
          (curl -sSfL --retry 3 -o /tmp/sky.hdr https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/4k/evening_road_01_puresky_4k.hdr) &
          sum=8d3be07d2bc412b502c6bfe3cfe3e22195a4164076867da987ce148d73c27946
          for from in https://download.blender.org/release https://mirror.clarkson.edu/blender/release https://download.blender.org/release https://ftp.nluug.nl/pub/graphics/blender/release https://mirror.clarkson.edu/blender/release; do
            echo "\$sum  \$HOME/blender.tar.xz" | sha256sum -c --status && break
            curl -sSfL -C - --speed-limit 3000000 --speed-time 20 -A "texture-browser/1.0" -o ~/blender.tar.xz \$from/Blender4.4/blender-4.4.3-linux-x64.tar.xz || true
          done
          echo "\$sum  \$HOME/blender.tar.xz" | sha256sum -c
          mkdir -p ~/blender && tar -xf ~/blender.tar.xz -C ~/blender --strip-components=1
          wait
          echo "3461499a68e8fe03ec42592f4bc2d5ef  /tmp/sky.hdr" | md5sum -c
      - run: node --max-old-space-size=9000 tools/mirage.ts /tmp/light | cut -c1-300
      - run: ~/blender/blender -b --factory-startup --python-exit-code 1 -P blender/mirage.py -- /tmp/light /tmp/sky.hdr public/mirage/light.bin | grep --line-buffered -vE "^Fra:"
      - run: node --test test/mirage-light.test.ts test/mirage-browsers.test.ts test/mirage-assets.test.ts 2>&1 | grep -E "^(not )?ok|error:|# (pass|fail)"
        continue-on-error: true
      - uses: actions/upload-artifact@v4
        with:
          name: light
          path: |
            public/mirage/light.bin
            public/mirage/coast/probes.bin
      - run: node node_modules/vite/bin/vite.js build | tail -3
      - uses: actions/upload-artifact@v4
        with: { name: dist, path: dist, compression-level: 0 }
  look:
    needs: bake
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
          W=1920 H=1080 node film/stills.mjs http://localhost:5199/ film/shots.json "\${{ matrix.shots }}"
      - run: echo "id=\$(echo '\${{ matrix.shots }}' | cut -d, -f1)" >> "\$GITHUB_OUTPUT"
        id: part
        if: always()
      - uses: actions/upload-artifact@v4
        if: always()
        with: { name: "look-\${{ steps.part.outputs.id }}", path: out, compression-level: 0 }
  opening:
    needs: bake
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
      - uses: actions/upload-artifact@v4
        if: always()
        with: { name: opening, path: out, compression-level: 0 }
  jumps-before:
    runs-on: macos-15
    timeout-minutes: 30
    steps:
      - uses: actions/checkout@v4
        with: { sparse-checkout: film }
      - run: W=960 H=540 node film/pops.mjs https://rainline.openwebarcade.com/ film/pops.json coast,start
      - uses: actions/upload-artifact@v4
        if: always()
        with: { name: jumps-before, path: out, compression-level: 0 }
  jumps-after:
    needs: bake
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
          W=960 H=540 node film/pops.mjs http://localhost:5199/ film/pops.json coast,start
      - uses: actions/upload-artifact@v4
        if: always()
        with: { name: jumps-after, path: out, compression-level: 0 }
YML
export GIT_INDEX_FILE=$S/bake-$name.index
git read-tree HEAD && git add -A -- . ':!film' ':!out' 2>/dev/null
git update-index --add --cacheinfo "100644,$(git hash-object -w "$S/pops.json"),film/pops.json"
for f in stills.mjs serve.mjs inject.js pops.mjs still.mjs; do git update-index --add --cacheinfo "100644,$(git hash-object -w "$S/film/$f"),film/$f"; done
git update-index --add --cacheinfo "100644,$(git hash-object -w "$shots"),film/shots.json"
git update-index --add --cacheinfo "100644,$(git hash-object -w "$yml"),.github/workflows/bake-$name.yml"
made=$(git commit-tree "$(git write-tree)" -p HEAD -m "Bake $name"); unset GIT_INDEX_FILE
for i in 1 2 3; do git -c http.postBuffer=524288000 -c http.version=HTTP/1.1 push -q -f origin "$made:refs/heads/claude/$name-bake-on-github" && break; sleep 5; done
for i in 1 2 3 4 5 6 7 8; do sleep 4; run=$(gh run list -R marginsystems/rainline -b "claude/$name-bake-on-github" -L 5 --json databaseId,headSha --jq ".[]|select(.headSha==\"$made\")|.databaseId"); [ -n "$run" ] && break; done
echo "run $run"
