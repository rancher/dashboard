#!/bin/bash
set -eo pipefail

# Validates the creators package shipped on a branch: the chart annotations a scaffolded
# extension is born with, and the branch its reusable workflows point at.
#
# It runs the branch's own generator in --check mode rather than keeping copies to diff, so the
# branch validates itself against its own branches-metadata.json and there is nothing to keep in
# step by hand.

WORKFLOW_BRANCH="$1"
GENERATOR=".github/workflows/scripts/generate-creators-annotations.js"
# Overridable so a fork, or a local clone, can validate itself
DASHBOARD_REPO=${DASHBOARD_REPO:-https://github.com/rancher/dashboard.git}

if [ -z "$WORKFLOW_BRANCH" ]; then
  echo "Usage: $0 <branch>"
  exit 1
fi

TMP_DIR=$(mktemp -d)
trap 'rm -rf "${TMP_DIR}"' EXIT

echo "Validating the creators package shipped on ${WORKFLOW_BRANCH}"

git clone --quiet --depth 1 --branch "$WORKFLOW_BRANCH" "$DASHBOARD_REPO" "${TMP_DIR}/dashboard"

if [ ! -f "${TMP_DIR}/dashboard/${GENERATOR}" ]; then
  echo "${WORKFLOW_BRANCH} predates the creators generator, so there is nothing to validate"
  exit 0
fi

cd "${TMP_DIR}/dashboard"

if ! node "${GENERATOR}" --check; then
  echo "::error::creators package validation failed for branch ${WORKFLOW_BRANCH}"
  exit 1
fi

echo "creators package validated successfully for ${WORKFLOW_BRANCH}"
