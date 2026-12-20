#!/usr/bin/env bash

# Builds the Slack message for the nightly extension workflows test.
#
#   extension-workflows-slack-message.sh <job>=<result> [<job>=<result> ...]
#
# Prints the message with literal \n separators, which is what the Slack webhook payload expects.
# It must not contain double quotes: the payload is built around it by string interpolation.
#
# While a branch cut waits on master's version bump (see detect-mid-cut.sh), the jobs named in
# MID_CUT_EXPECTED cannot pass, so their failures are marked 🔶 rather than counted as a failure,
# and a closing line says why. Any other job failing still reports the run as failed.
#
#   MID_CUT           true while a branch cut waits on master's version bump
#   MID_CUT_EXPECTED  comma-separated jobs expected to fail while it does
#   LINE              the line that was cut, e.g. 2.17
#   SHELL_VERSION     the Shell version master is still on
#   DAYS              how long the cut has been waiting
#   ESCALATE          true once that has gone on too long
#   PR_URL            master's version bump pull request, if it was found

JOB_NAMES=()
JOB_RESULTS=()

for ARG in "$@"; do
  JOB_NAMES+=("${ARG%%=*}")
  JOB_RESULTS+=("${ARG#*=}")
done

is_expected() {
  [ "$MID_CUT" == "true" ] && [[ ",${MID_CUT_EXPECTED}," == *",$1,"* ]]
}

HAS_FAILURE="false"
HAS_EMPTY="false"

for INDEX in "${!JOB_NAMES[@]}"; do
  RESULT=${JOB_RESULTS[$INDEX]}

  if [ "$RESULT" == "failure" ] && ! is_expected "${JOB_NAMES[$INDEX]}"; then
    HAS_FAILURE="true"
  elif [ -z "$RESULT" ]; then
    HAS_EMPTY="true"
  fi
done

if [ "$HAS_FAILURE" == "true" ]; then
  MSG="\nWorkflows testing for extensions failed! ❌"
elif [ "$HAS_EMPTY" == "true" ]; then
  MSG="\nSomething went wrong during the workflows testing! ⭕"
elif [ "$MID_CUT" == "true" ] && [ "$ESCALATE" == "true" ]; then
  MSG="\nWorkflows testing for extensions: mid branch cut overdue, ${DAYS} days 🚨"
elif [ "$MID_CUT" == "true" ]; then
  MSG="\nWorkflows testing for extensions: mid branch cut 🔶"
else
  MSG="\nWorkflows testing for extensions succeeded! ✅"
fi

for INDEX in "${!JOB_NAMES[@]}"; do
  NAME=${JOB_NAMES[$INDEX]}
  RESULT=${JOB_RESULTS[$INDEX]}

  if [ "$RESULT" == "failure" ] && is_expected "$NAME"; then
    EMOJI="🔶"
  elif [ "$RESULT" == "failure" ]; then
    EMOJI="❌"
  elif [ -z "$RESULT" ]; then
    EMOJI="NO JOB STATUS! ⭕"
  else
    EMOJI="✅"
  fi

  MSG="$MSG \n::: Status for ${NAME} job => ${RESULT} ${EMOJI}"
done

if [ "$MID_CUT" == "true" ]; then
  PR=${PR_URL:-the release-line/${LINE}-master pull request}

  MSG="$MSG \n::: 🔶 release-${LINE} is cut, master is still on ${SHELL_VERSION}. Expected until the master bump merges: ${PR}"
fi

printf '%s' "$MSG"
