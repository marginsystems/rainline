#!/bin/bash
run="$1"
for id in $(gh run view "$run" -R marginsystems/rainline --json jobs --jq '.jobs[] | select(.name|startswith("look") or startswith("film") or startswith("take")) | .databaseId'); do
  name=$(gh run view "$run" -R marginsystems/rainline --json jobs --jq ".jobs[] | select(.databaseId==$id) | .name")
  bad=$(gh api "repos/marginsystems/rainline/actions/jobs/$id/logs" 2>/dev/null | grep -c -E "Shader Error|VALIDATE_STATUS false|Assertion failed")
  echo "$name: $bad shader or graphics errors"
done
