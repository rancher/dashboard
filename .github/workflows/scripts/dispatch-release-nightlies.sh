#!/usr/bin/env bash

# Starts the nightly extension workflows test on every supported release branch.
#
# Each release branch runs its own copy of the nightly: the branch cut re-pins that copy's reusable
# workflows to the branch, so it tests the code the branch will publish with. Scheduled workflows
# only run on master, so master's nightly starts the others with a workflow_dispatch on each.
#
# Supported means a release-<line> entry in branches-metadata.json that is not end of life, from
# 2.17 on. 2.17 is a hard floor: the release-line Shell versioning starts there, and the older
# lines predate the publish path the nightly tests.
#
# A branch still on a pre-release of its line's first version (217.0.0-rc.N, master's version when
# it was cut) is waiting on its branch cut pull request, which sets it to 217.0.0 and re-bakes the
# creators package for the branch. Until that merges the creators check cannot pass and nothing
# can be published from the branch, so it isn't started. Later pre-releases (217.1.0-rc.1) are.
#
# Run from the root of a master checkout. Tries every branch before failing, so one bad branch
# doesn't hide the others, and ends by printing dispatched=<branches> to the log.
#
#   NIGHTLY_WORKFLOW   the workflow file to dispatch (default test-extension-workflows.yml)
#   GITHUB_REPOSITORY  the repository to dispatch in (default rancher/dashboard)

set -o pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" &>/dev/null && pwd)"
BASE_DIR="$(cd -- "${SCRIPT_DIR}/../../.." &>/dev/null && pwd)"

FLOOR="2.17"
WORKFLOW=${NIGHTLY_WORKFLOW:-test-extension-workflows.yml}
REPO=${GITHUB_REPOSITORY:-rancher/dashboard}

if ! BRANCHES=$(jq -r '.branches | to_entries[] | select(.key | test("^release-[0-9]+\\.[0-9]+$")) | select(.value.milestone.eol != true) | .key' "${BASE_DIR}/branches-metadata.json"); then
  echo "::error::Could not read the release branches from branches-metadata.json"
  exit 1
fi

DISPATCHED=()
WAITING=()
FAILED=()

for BRANCH in $(sort -V <<< "${BRANCHES}"); do
  LINE=${BRANCH#release-}

  if [ "$(printf '%s\n%s\n' "${FLOOR}" "${LINE}" | sort -V | head -n 1)" != "${FLOOR}" ]; then
    continue
  fi

  if ! SHELL_VERSION=$(gh api -H "Accept: application/vnd.github.raw+json" "repos/${REPO}/contents/shell/package.json?ref=${BRANCH}" --jq '.version') || [ -z "${SHELL_VERSION}" ]; then
    echo "::error::Could not read the Shell version on ${BRANCH}"
    FAILED+=("${BRANCH}")
    continue
  fi

  if [[ "${SHELL_VERSION}" =~ ^[0-9]+\.0\.0- ]]; then
    echo "${BRANCH} is still on Shell ${SHELL_VERSION}, waiting on its branch cut pull request, so it is not started"
    WAITING+=("${BRANCH}")
    continue
  fi

  if gh workflow run "${WORKFLOW}" --repo "${REPO}" --ref "${BRANCH}"; then
    echo "Started ${WORKFLOW} on ${BRANCH}"
    DISPATCHED+=("${BRANCH}")
  else
    echo "::error::Could not start ${WORKFLOW} on ${BRANCH}"
    FAILED+=("${BRANCH}")
  fi
done

if [ ${#DISPATCHED[@]} -eq 0 ] && [ ${#WAITING[@]} -eq 0 ] && [ ${#FAILED[@]} -eq 0 ]; then
  echo "No supported release branch from ${FLOOR} on, so the nightly runs on master only"
fi

echo "dispatched=${DISPATCHED[*]}"

if [ ${#FAILED[@]} -gt 0 ]; then
  exit 1
fi
