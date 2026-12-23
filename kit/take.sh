#!/bin/bash
run=$1; to=$2
[ -n "$run" ] && [ -n "$to" ] || { echo "use: take.sh <run id> <folder>"; exit 2; }
gh run watch "$run" -R marginsystems/rainline --exit-status --interval 20 > /dev/null 2>&1; code=$?
mkdir -p "$to"
gh run view "$run" -R marginsystems/rainline --log 2>/dev/null | grep -aE "	Make	" | cut -f3- | cut -c30- | tail -60
gh run download "$run" -R marginsystems/rainline -n out -D "$to" 2>&1 | tail -1
echo "exit $code"; ls -la "$to"
