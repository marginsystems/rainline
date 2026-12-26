#!/bin/bash
S=$(cd "$(dirname "$0")" && pwd); N=$S
[ -n "$1" ] || { echo "use: push-cut.sh <film run id> [more run ids]"; exit 2; }
cd "${RAINLINE:?set RAINLINE to a clone of the game}" || exit 1
printf '%s\n' "$@" > $N/cut/run.txt
export GIT_INDEX_FILE=$N/cut.index
git read-tree origin/main
git update-index --add --cacheinfo "100644,$(git hash-object -w $N/cut/cut.yml),.github/workflows/cut.yml"
for f in cut.py plan.json run.txt cards/cards.html cards/render.mjs; do git update-index --add --cacheinfo "100644,$(git hash-object -w $N/cut/$f),film/$f"; done
git update-index --add --cacheinfo "100644,$(git hash-object -w $N/cut/shots.json),film/shots.json"
tree=$(git write-tree); commit=$(git commit-tree "$tree" -p origin/main -m "Cut on GitHub"); unset GIT_INDEX_FILE
for try in 1 2 3; do git -c http.postBuffer=524288000 -c http.version=HTTP/1.1 push -q -f origin "${commit}:refs/heads/claude/cut-on-github" > $N/cut.push 2>&1 && break; sleep 5; done
[ -n "$NOID" ] && { echo "pushed $commit"; exit 0; }
for i in 1 2 3 4 5 6 7 8; do sleep 4; run=$(gh run list -R marginsystems/rainline -b claude/cut-on-github -L 5 --json databaseId,headSha --jq ".[]|select(.headSha==\"$commit\")|.databaseId"); [ -n "$run" ] && break; done
echo "run $run"
