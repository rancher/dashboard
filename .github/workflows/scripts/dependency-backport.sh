#!/usr/bin/env bash
set -eo pipefail

# Backports a merged master dependency bump (a PR with the area/dependencies label) to every
# release branch from FIRST_BACKPORT_BRANCH onwards, so release branches keep the same
# dependency versions as master. Opens one PR per branch and comments the outcome on the
# original PR.
#
# Run from a checkout of master with full history (fetch-depth 0). The commit is
# cherry-picked onto each target branch in a separate worktree, so the master checkout and
# its branches-metadata.json stay as they are. A branch in code freeze is skipped. A branch that
# already has the change, or already has a backport branch for this PR, is skipped too, so
# the script can be re-run safely.
#
# Environment:
#   GH_TOKEN               - token that can push branches and open PRs (required, used by gh)
#   PR_NUMBER              - the merged master PR to backport (required)
#   FIRST_BACKPORT_BRANCH  - first release branch to receive backports, e.g. release-2.16 (required)
#   GITHUB_REPOSITORY      - 'owner/repo' (provided by the Actions runner)
#   DEPENDENCIES_LABEL     - label that marks a dependency bump (default area/dependencies)

GITHUB_REPOSITORY=${GITHUB_REPOSITORY:-rancher/dashboard}
DEPENDENCIES_LABEL=${DEPENDENCIES_LABEL:-area/dependencies}
SCRIPT_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)

if [ -z "$PR_NUMBER" ] || [ -z "$FIRST_BACKPORT_BRANCH" ]; then
  echo "❌ PR_NUMBER and FIRST_BACKPORT_BRANCH must be set" >&2
  exit 1
fi

PR_JSON=$(gh pr view "$PR_NUMBER" --repo "$GITHUB_REPOSITORY" --json title,state,baseRefName,mergeCommit,labels,url)
STATE=$(echo "$PR_JSON" | jq -r .state)
BASE=$(echo "$PR_JSON" | jq -r .baseRefName)
TITLE=$(echo "$PR_JSON" | jq -r .title)
MERGE_SHA=$(echo "$PR_JSON" | jq -r '.mergeCommit.oid // ""')
LABELS=$(echo "$PR_JSON" | jq -r '[.labels[].name] | join(",")')

if [ "$STATE" != "MERGED" ] || [ "$BASE" != "master" ] || [ -z "$MERGE_SHA" ]; then
  echo "PR #${PR_NUMBER} is not merged into master (state '${STATE}', base '${BASE}'), nothing to backport"
  exit 0
fi

if ! echo "$PR_JSON" | jq -e --arg label "$DEPENDENCIES_LABEL" '.labels[] | select(.name == $label)' > /dev/null; then
  echo "PR #${PR_NUMBER} does not have the '${DEPENDENCIES_LABEL}' label, nothing to backport"
  exit 0
fi

# A merge commit is cherry-picked against its first (master) parent
PARENT_COUNT=$(($(git rev-list --parents -n 1 "$MERGE_SHA" | wc -w) - 1))
CHERRY_PICK_ARGS=(-x)
if [ "$PARENT_COUNT" -gt 1 ]; then
  CHERRY_PICK_ARGS+=(-m 1)
fi

git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
git config user.name "github-actions[bot]"

PICK_LOG=$(mktemp)
WORKTREE=$(mktemp -d)
git worktree add -q --detach "$WORKTREE" "$MERGE_SHA"
trap 'git worktree remove --force "$WORKTREE"' EXIT

CREATED=()
SKIPPED=()
FAILED=()

TARGETS=$(node "$SCRIPT_DIR/dependency-backport-targets.js" branches-metadata.json "$FIRST_BACKPORT_BRANCH")

while IFS=$'\t' read -r TARGET MILESTONE CODE_FREEZE; do
  [ -z "$TARGET" ] && continue
  echo "Backporting #${PR_NUMBER} to ${TARGET} (milestone ${MILESTONE})"

  if [ "$CODE_FREEZE" = "true" ]; then
    SKIPPED+=("\`${TARGET}\`: in code freeze, comment \`/backport ${MILESTONE}\` once it lifts")
    continue
  fi

  BRANCH="gha-depport-${PR_NUMBER}-${TARGET}"

  if git ls-remote --exit-code --heads origin "$BRANCH" > /dev/null; then
    SKIPPED+=("\`${TARGET}\`: branch \`${BRANCH}\` already exists")
    continue
  fi

  git -C "$WORKTREE" checkout -q -B "$BRANCH" "origin/${TARGET}"

  if ! git -C "$WORKTREE" cherry-pick "${CHERRY_PICK_ARGS[@]}" "$MERGE_SHA" > "$PICK_LOG" 2>&1; then
    CONFLICTS=$(git -C "$WORKTREE" diff --name-only --diff-filter=U | sed 's/^/`/; s/$/`/' | paste -sd ',' - | sed 's/,/, /g')

    if [ -z "$CONFLICTS" ] && git -C "$WORKTREE" diff --cached --quiet; then
      git -C "$WORKTREE" cherry-pick --skip
      SKIPPED+=("\`${TARGET}\`: already has this change")
    else
      git -C "$WORKTREE" cherry-pick --abort
      FAILED+=("\`${TARGET}\`: conflicts in ${CONFLICTS:-the cherry-pick, see the workflow log}")
      cat "$PICK_LOG"
    fi
    continue
  fi

  git -C "$WORKTREE" push -q origin "$BRANCH"

  BODY=$(mktemp)
  cat > "$BODY" << EOF
Automated backport of #${PR_NUMBER} to \`${TARGET}\`, so the branch keeps the same dependency versions as \`master\`.

Created by the [Dependency Backport workflow](${GITHUB_SERVER_URL:-https://github.com}/${GITHUB_REPOSITORY}/actions/runs/${GITHUB_RUN_ID}).
EOF

  NEW_PR=$(gh pr create --repo "$GITHUB_REPOSITORY" --base "$TARGET" --head "$BRANCH" \
    --title "[backport ${MILESTONE}] ${TITLE}" --body-file "$BODY" \
    --milestone "$MILESTONE" --label "$LABELS")
  CREATED+=("\`${TARGET}\`: ${NEW_PR}")
done <<< "$TARGETS"

if [ ${#CREATED[@]} -eq 0 ] && [ ${#SKIPPED[@]} -eq 0 ] && [ ${#FAILED[@]} -eq 0 ]; then
  echo "No release branches to backport to"
  exit 0
fi

SUMMARY=$(mktemp)
{
  echo "Dependency backport of this PR:"
  echo
  for LINE in "${CREATED[@]}"; do echo "- ✅ ${LINE}"; done
  for LINE in "${SKIPPED[@]}"; do echo "- ⏭️ ${LINE}"; done
  for LINE in "${FAILED[@]}"; do echo "- ❌ ${LINE}"; done
  if [ ${#FAILED[@]} -gt 0 ]; then
    echo
    echo "Branches marked ❌ need a manual backport: open a PR against that branch with the same bump."
  fi
} > "$SUMMARY"

cat "$SUMMARY"
cat "$SUMMARY" >> "${GITHUB_STEP_SUMMARY:-/dev/null}"
gh pr comment "$PR_NUMBER" --repo "$GITHUB_REPOSITORY" --body-file "$SUMMARY"

if [ ${#FAILED[@]} -gt 0 ]; then
  exit 1
fi
