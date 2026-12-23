#!/bin/bash
S=$(cd "$(dirname "$0")" && pwd)
name=$1; tree=$2; command=$3
[ -n "$name" ] && [ -d "$tree" ] && [ -n "$command" ] || { echo "use: make.sh <name> <worktree> '<command>'"; exit 2; }
cd "$tree" || exit 2
yml=$S/make-$name.yml
{
cat <<YML
name: Make $name
on:
  push:
    branches: [claude/$name-make-on-github]
permissions:
  contents: read
jobs:
  make:
    runs-on: ubuntu-24.04
    timeout-minutes: 45
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22.23.0, cache: npm }
      - uses: actions/setup-python@v5
        with: { python-version: '3.12' }
      - uses: actions/cache@v4
        with: { path: ~/blender.tar.xz, key: blender-4.4.3-linux-tar }
      - name: Tools
        run: |
          (sudo apt-get update -qq && sudo apt-get install -y -qq libxi6 libxxf86vm1 libxfixes3 libxrender1 libgl1 libegl1 libxkbcommon0 libsm6 webp > /dev/null) &
          (pip install -q build123d trimesh numpy pillow) &
          (npm ci --ignore-scripts --no-audit --no-fund > /dev/null) &
          (curl -sSfL --retry 3 -o /tmp/sky.hdr https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/4k/evening_road_01_puresky_4k.hdr) &
          sum=8d3be07d2bc412b502c6bfe3cfe3e22195a4164076867da987ce148d73c27946
          for from in https://download.blender.org/release https://mirror.clarkson.edu/blender/release https://download.blender.org/release https://ftp.nluug.nl/pub/graphics/blender/release https://mirror.clarkson.edu/blender/release; do
            echo "\$sum  \$HOME/blender.tar.xz" | sha256sum -c --status && break
            curl -sSfL -C - --speed-limit 3000000 --speed-time 20 -A "texture-browser/1.0" -o ~/blender.tar.xz \$from/Blender4.4/blender-4.4.3-linux-x64.tar.xz || true
          done
          echo "\$sum  \$HOME/blender.tar.xz" | sha256sum -c
          mkdir -p ~/blender && tar -xf ~/blender.tar.xz -C ~/blender --strip-components=1
          wait
          ~/blender/blender --version | head -1
      - name: Make
        shell: bash
        run: |
          set -eo pipefail
          mkdir -p out
YML
printf '%s\n' "$command" | sed 's/^/          /'
cat <<YML
      - uses: actions/upload-artifact@v4
        if: always()
        with: { name: out, path: out, compression-level: 0 }
YML
} > "$yml"
export GIT_INDEX_FILE=$S/make-$name.index
git read-tree HEAD && git add -A -- . ':!film' ':!out' 2>/dev/null
git update-index --add --cacheinfo "100644,$(git hash-object -w "$yml"),.github/workflows/make-$name.yml"
made=$(git commit-tree "$(git write-tree)" -p HEAD -m "Make $name"); unset GIT_INDEX_FILE
for i in 1 2 3; do git -c http.postBuffer=524288000 -c http.version=HTTP/1.1 push -q -f origin "$made:refs/heads/claude/$name-make-on-github" && break; sleep 5; done
for i in 1 2 3 4 5 6 7 8; do sleep 4; run=$(gh run list -R marginsystems/rainline -b "claude/$name-make-on-github" -L 5 --json databaseId,headSha --jq ".[]|select(.headSha==\"$made\")|.databaseId"); [ -n "$run" ] && break; done
echo "run $run"
