#!/bin/bash
job=$(gh run view -R marginsystems/rainline "$1" --json jobs --jq ".jobs[]|select(.name==\"$2\")|.databaseId")
gh api "repos/marginsystems/rainline/actions/jobs/$job/logs" | cut -c30-
