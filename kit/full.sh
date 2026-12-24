#!/bin/bash
S=$(cd "$(dirname "$0")" && pwd)
name=$1; tree=$2; only=${3:-"'sim/**/*.test.ts' 'src/**/*.test.ts' 'test/**/*.test.ts' 'tools/**/*.test.ts'"}
[ -n "$name" ] && [ -d "$tree" ] || { echo "use: full.sh <name> <worktree>  [test files]  (the committed head: types, build and all tests, or only the named tests, in one job)"; exit 2; }
cd "$tree" || exit 2
yml=$S/full-$name.yml
cat > "$yml" <<YML
name: Full $name
on:
  push:
    branches: [claude/$name-full-on-github]
permissions:
  contents: read
jobs:
  full:
    runs-on: ubuntu-latest
    timeout-minutes: 25
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22.23.0, cache: npm }
      - run: npm ci --no-audit --no-fund | tail -1
      - run: |
          set +e
          npx tsc -p tsconfig.json; types=\$?; echo "types exit \$types"
          node node_modules/vite/bin/vite.js build | tail -2; build=\${PIPESTATUS[0]}; echo "build exit \$build"
          node --test $only > /tmp/test.log 2>&1; tests=\$?; echo "tests exit \$tests"
          grep -E "^(#|ℹ) (tests|pass|fail)" /tmp/test.log
          grep -E "^ *(not ok|✖)" /tmp/test.log | head -40
          grep -A24 -E "^ *(not ok|✖)" /tmp/test.log | head -160
          exit \$((types + build + tests))
YML
export GIT_INDEX_FILE=$S/full-$name.index
git read-tree HEAD
git update-index --add --cacheinfo "100644,$(git hash-object -w "$yml"),.github/workflows/full-$name.yml"
made=$(git commit-tree "$(git write-tree)" -p HEAD -m "Full $name"); unset GIT_INDEX_FILE
for i in 1 2 3; do git -c http.postBuffer=524288000 -c http.version=HTTP/1.1 push -q -f origin "$made:refs/heads/claude/$name-full-on-github" && break; sleep 5; done
for i in 1 2 3 4 5 6 7 8; do sleep 4; run=$(gh run list -R marginsystems/rainline -b "claude/$name-full-on-github" -L 5 --json databaseId,headSha --jq ".[]|select(.headSha==\"$made\")|.databaseId"); [ -n "$run" ] && break; done
echo "run $run"
