#!/usr/bin/env bash
# Waits for another job of this workflow run to finish, for a job that starts before it instead of needing it.
# Exits 0 once that job succeeds and 1 when it fails or does not finish within the timeout.
#
# Usage: wait-for-job.sh <job name> [timeout seconds]
# Needs GH_TOKEN with actions: read.

JOB_NAME="$1"
TIMEOUT="${2:-1200}"
POLL_SECONDS=10
ERROR_BACKOFF_SECONDS=30

if [ -z "$JOB_NAME" ]; then
  echo "Usage: wait-for-job.sh <job name> [timeout seconds]"
  exit 1
fi

START=$(date +%s)
ERRORS=0

while [ $(($(date +%s) - START)) -lt "$TIMEOUT" ]; do
  if JOB=$(gh api "repos/$GITHUB_REPOSITORY/actions/runs/$GITHUB_RUN_ID/attempts/$GITHUB_RUN_ATTEMPT/jobs?per_page=100" --paginate \
    --jq ".jobs[] | select(.name == \"$JOB_NAME\") | \"\(.status) \(.conclusion)\"" 2>&1); then
    case "$(echo "$JOB" | head -n 1)" in
      "completed success")
        echo "$JOB_NAME succeeded (waited $(($(date +%s) - START))s, $ERRORS failed status requests)"
        exit 0
        ;;
      completed*)
        echo "$JOB_NAME finished without succeeding: ${JOB#completed }"
        exit 1
        ;;
    esac

    sleep "$POLL_SECONDS"
  else
    ERRORS=$((ERRORS + 1))
    echo "Could not read the status of $JOB_NAME (attempt $ERRORS, retrying in ${ERROR_BACKOFF_SECONDS}s): $(echo "$JOB" | head -n 3)"
    sleep "$ERROR_BACKOFF_SECONDS"
  fi
done

echo "$JOB_NAME did not finish within ${TIMEOUT}s ($ERRORS failed status requests)"
exit 1
