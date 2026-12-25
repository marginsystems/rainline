#!/bin/bash
run=$1; folder=$2
[ -n "$run" ] && [ -n "$folder" ] || { echo "use: wait-run.sh <run id> <folder>"; exit 2; }
seen=""
while true; do
  now=$(gh run view "$run" -R marginsystems/rainline --json status,conclusion,jobs --jq '.status+" "+(.conclusion // "")+" | "+([.jobs[]|.name+":"+(if .status=="completed" then .conclusion else .status end)]|join(", "))' 2>/dev/null)
  [ -n "$now" ] && [ "$now" != "$seen" ] && { echo "$(date +%H:%M:%S) $now"; seen=$now; }
  case "$now" in completed*) break;; esac
  sleep 20
done
mkdir -p "$folder" && gh run download "$run" -R marginsystems/rainline -p "look*" -D "$folder" 2>&1 | tail -2
ls -R "$folder" | head -60
