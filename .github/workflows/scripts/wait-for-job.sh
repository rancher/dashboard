#!/usr/bin/env bash
# Waits for another job of this workflow run to finish, for a job that starts before it instead of needing it.
# Exits 0 once that job succeeds and 1 when it fails or does not finish within the timeout.
#
# Usage: wait-for-job.sh <job name> [timeout seconds]
# Needs GH_TOKEN with actions: read.

JOB_NAME="$1"
TIMEOUT="${2:-1200}"
POLL_SECONDS=5

if [ -z "$JOB_NAME" ]; then
  echo "Usage: wait-for-job.sh <job name> [timeout seconds]"
  exit 1
fi

waited=0
while [ "$waited" -lt "$TIMEOUT" ]; do
  JOB=$(gh api "repos/$GITHUB_REPOSITORY/actions/runs/$GITHUB_RUN_ID/attempts/$GITHUB_RUN_ATTEMPT/jobs?per_page=100" --paginate \
    --jq ".jobs[] | select(.name == \"$JOB_NAME\") | \"\(.status) \(.conclusion)\"" 2>/dev/null | head -n 1)

  case "$JOB" in
    "completed success")
      echo "$JOB_NAME succeeded (waited ${waited}s)"
      exit 0
      ;;
    completed*)
      echo "$JOB_NAME finished without succeeding: ${JOB#completed }"
      exit 1
      ;;
  esac

  sleep "$POLL_SECONDS"
  waited=$((waited + POLL_SECONDS))
done

echo "$JOB_NAME did not finish within ${TIMEOUT}s"
exit 1
