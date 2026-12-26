#!/bin/bash
S=$(cd "$(dirname "$0")" && pwd); N=$S
tree_dir="$1"; shots="$2"; names="$3"
[ -d "$tree_dir" ] && [ -f "$shots" ] && [ -n "$names" ] || { echo "use: push-film.sh <worktree> <absolute shots.json> '\"a\", \"b\"'"; exit 2; }
cd "$tree_dir" || exit 1
[ -z "$(git status --porcelain)" ] || { echo "the worktree has uncommitted changes"; exit 2; }
sed "s|SHOTS|$names|" $S/film/film-branch.yml > $N/film.ready.yml
export GIT_INDEX_FILE=$N/film-branch.index
git read-tree HEAD
git update-index --add --cacheinfo "100644,$(git hash-object -w $N/film.ready.yml),.github/workflows/film.yml"
git update-index --add --cacheinfo "100644,$(git hash-object -w $S/film/film.mjs),film/film.mjs"
git update-index --add --cacheinfo "100644,$(git hash-object -w $S/film/inject.js),film/inject.js"
git update-index --add --cacheinfo "100644,$(git hash-object -w $S/film/serve.mjs),film/serve.mjs"
git update-index --add --cacheinfo "100644,$(git hash-object -w "$shots"),film/shots.json"
tree=$(git write-tree); commit=$(git commit-tree "$tree" -p HEAD -m "Film on GitHub"); unset GIT_INDEX_FILE
for try in 1 2 3; do git -c http.postBuffer=524288000 -c http.version=HTTP/1.1 push -f origin "${commit}:refs/heads/claude/film-on-github" > $N/film.push 2>&1 && break; sleep 5; done
tail -1 $N/film.push
sleep 8
gh run list -R marginsystems/rainline --branch claude/film-on-github --limit 1 --json databaseId,headSha --jq '.[0]|"run \(.databaseId) \(.headSha[0:7])"'; echo "commit ${commit:0:7}"
