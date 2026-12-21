#!/usr/bin/env bash

# Says whether master is between a release line being cut and master's own version bump merging.
#
# In that window master still carries the cut line's versions (217.0.0-rc.N) while its milestone
# has already moved on (v2.18.0), so check-package-tag-version.sh correctly refuses the nightly
# publish dry runs and the creators check fails its diff. Both are expected until the bump merges,
# and the nightly reports them as such rather than as a failure.
#
# Both halves are needed: a version/milestone mismatch alone could be a plain mistake, but the
# mismatch plus origin/release-<line> existing is only ever the gap between the cut and the bump.
#
# Run from the root of a master checkout with full history and origin's branches. Prints
# key=value lines, and appends them to $GITHUB_OUTPUT when set. Never fails on the state it
# finds: anything it cannot read reports mid_cut=false, so the nightly behaves as it did before.
#
#   MID_CUT_ESCALATE_DAYS  days in the window before it is reported as overdue (default 5)
#   GH_TOKEN               when set, look up the open master bump pull request for a link
#   NOW                    epoch seconds to measure the window against (tests)

set -o pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" &>/dev/null && pwd)"
BASE_DIR="$(cd -- "${SCRIPT_DIR}/../../.." &>/dev/null && pwd)"

# shellcheck source=../../../shell/scripts/release-line.sh
source "${BASE_DIR}/shell/scripts/release-line.sh"

ESCALATE_DAYS=${MID_CUT_ESCALATE_DAYS:-5}
NOW=${NOW:-$(date +%s)}

report() {
  echo "$1=$2"

  if [ -n "$GITHUB_OUTPUT" ]; then
    echo "$1=$2" >> "$GITHUB_OUTPUT"
  fi
}

SHELL_VERSION=$(jq -r '.version // empty' "${BASE_DIR}/shell/package.json" 2>/dev/null)
MASTER_MILESTONE=$(jq -r '.branches.master.milestone.version // empty' "${BASE_DIR}/branches-metadata.json" 2>/dev/null)

if [ -z "$SHELL_VERSION" ] || [ -z "$MASTER_MILESTONE" ]; then
  echo "::warning::Could not read the Shell version or master's milestone, so a branch cut in progress cannot be detected"
  report mid_cut false
  exit 0
fi

LINE=$(release_line_from_version "$SHELL_VERSION")
MASTER_LINE=$(sed -E 's/^v?([0-9]+\.[0-9]+).*/\1/' <<< "${MASTER_MILESTONE}")
RELEASE_BRANCH="release-${LINE}"

report shell_version "$SHELL_VERSION"
report line "$LINE"
report master_line "$MASTER_LINE"

if [ -z "$LINE" ] || [ "$LINE" == "$MASTER_LINE" ]; then
  report mid_cut false
  exit 0
fi

if ! git show-ref --verify --quiet "refs/remotes/origin/${RELEASE_BRANCH}"; then
  echo "Shell ${SHELL_VERSION} belongs to ${LINE} while master is building ${MASTER_LINE}, but ${RELEASE_BRANCH} does not exist, so this is not a branch cut"
  report mid_cut false
  exit 0
fi

echo "Mid branch cut: ${RELEASE_BRANCH} exists and master is still on ${SHELL_VERSION} while building ${MASTER_LINE}"

report mid_cut true
report release_branch "$RELEASE_BRANCH"

# The window opens when master first moves past the release branch, which is the metadata change
# that rolled its milestone. Measured from there rather than by counting nightly runs, so it needs
# no state kept between runs.
MASTER_REF="origin/master"

if ! git show-ref --verify --quiet "refs/remotes/${MASTER_REF}"; then
  MASTER_REF="HEAD"
fi

DAYS=0
MERGE_BASE=$(git merge-base "${MASTER_REF}" "origin/${RELEASE_BRANCH}" 2>/dev/null)

if [ -n "$MERGE_BASE" ]; then
  SINCE_CUT=$(git rev-list --first-parent --reverse "${MERGE_BASE}..${MASTER_REF}")
  FIRST_AFTER_CUT=${SINCE_CUT%%$'\n'*}

  if [ -n "$FIRST_AFTER_CUT" ]; then
    OPENED=$(git show -s --format=%ct "${FIRST_AFTER_CUT}")
    DAYS=$(( (NOW - OPENED) / 86400 ))

    if [ "$DAYS" -lt 0 ]; then
      DAYS=0
    fi
  fi
else
  echo "::warning::No merge base between ${MASTER_REF} and origin/${RELEASE_BRANCH}, so the branch cut's age cannot be measured and it will not be reported as overdue"
fi

report days "$DAYS"

if [ "$DAYS" -ge "$ESCALATE_DAYS" ]; then
  report escalate true
else
  report escalate false
fi

# The branch-cut automation opens master's bump from this branch. A link is a nicety: without a
# token, or with nothing found, the message names the branch instead.
PR_URL=""
PR_BRANCH="release-line/${LINE}-master"

if [ -n "$GH_TOKEN" ]; then
  if ! PR_URL=$(gh pr list --repo "${GITHUB_REPOSITORY:-rancher/dashboard}" --head "${PR_BRANCH}" --state open --json url --jq '.[0].url // empty'); then
    echo "Could not look up the open ${PR_BRANCH} pull request"
    PR_URL=""
  elif [ -z "$PR_URL" ]; then
    echo "No open ${PR_BRANCH} pull request found"
  fi
fi

report pr_url "$PR_URL"
