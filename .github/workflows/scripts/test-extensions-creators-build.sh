#!/usr/bin/env bash

set -eo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" &>/dev/null && pwd)"
BASE_DIR="$(cd -- "${SCRIPT_DIR}/../../.." &>/dev/null && pwd)"
CREATORS_DIR="${BASE_DIR}/creators/extension"
SKELETON_APP_NAME="test-pkg"

assert_contains() {
  local HAYSTACK="$1"
  local NEEDLE="$2"
  local DESCRIPTION="$3"

  if [[ "$HAYSTACK" != *"$NEEDLE"* ]]; then
    echo "::error::${DESCRIPTION}: expected to find '${NEEDLE}' in:"
    echo "$HAYSTACK"
    exit 1
  fi

  echo "  ok - ${DESCRIPTION}"
}

use_node() {
  # these two commands will allow for NVM to work in bash, since it's included in ubuntu-latest
  export NVM_DIR=~/.nvm
  source ~/.nvm/nvm.sh

  nvm install "$1"
  nvm use "$1"
}

validate_tagged_extension_creator() {
  TAG=$1
  NODE_VERSION=$2

  DIR=$(mktemp -d)
  cd $DIR

  echo "*** ***************************************** ***"
  echo "*** Verifying extension creator for tag ::: ${TAG} ***"
  echo "*** ***************************************** ***"
  echo "Using temporary directory ${DIR}"

  echo "=> Setting up node version required for this env: ${NODE_VERSION}"

  # setting up correct version of node
  use_node ${NODE_VERSION}

  # generate skeleton app
  npm init @rancher/extension@${TAG} ${SKELETON_APP_NAME} --app-name test-app | cat
  cd ${SKELETON_APP_NAME}

  # install dependencies
  yarn install --frozen-lockfile

  # test build of pkg inside skeleton app
  yarn build-pkg ${SKELETON_APP_NAME} | cat

  echo "Removing folder ${DIR}"
  cd ${DIR}
  rm -rf ${DIR}
}

# Exercise the update path as it exists in this checkout.
#
# Drives the creators in the working tree rather than a published tag, so the update path is
# tested as it stands in the branch. It skips `creators/extension/init`, and so the npm dist-tag
# resolution, by calling app/init, pkg/init and update/init with the Shell version directly:
# what is under test is what the update writes, not how that version was resolved.
validate_update_path() {
  echo "*** ***************************************** ***"
  echo "*** Verifying the update path in this checkout ***"
  echo "*** ***************************************** ***"

  use_node v24

  # Move onto the newest release line the repo knows about. It has to be a branch that exists on
  # rancher/dashboard, because the workflow pins are rewritten to that branch's head commit.
  local TARGET_LINE
  local TARGET_MAJOR
  local SHELL_VERSION
  local DIR

  # Only line branches. The repo also carries patch branches (release-2.7.11, release-2.8.0, ...)
  # and an entry for one would win the sort, leaving a target like 2.17.1 that update/init then
  # refuses as not a Rancher line.
  TARGET_LINE=$(jq -r '.branches | keys[] | select(test("^release-2\\.[0-9]+$"))' "${BASE_DIR}/branches-metadata.json" \
    | sed 's/^release-//' | sort -V | tail -1)
  TARGET_MAJOR="2${TARGET_LINE#2.}"

  if [ -z "$TARGET_LINE" ]; then
    echo "::error::branches-metadata.json lists no release branch to move onto"
    exit 1
  fi

  # A version that really exists, so the yarn install at the end of the update resolves
  SHELL_VERSION=$(npm view @rancher/shell dist-tags.latest)

  echo "=> Moving a scaffolded extension onto ${TARGET_LINE} (expecting Shell ${TARGET_MAJOR}.x ranges)"

  DIR=$(mktemp -d)
  cd $DIR

  # Scaffold with the creators from this checkout
  node "${CREATORS_DIR}/app/init" test-app "${SHELL_VERSION}" | cat
  cd test-app
  node "${CREATORS_DIR}/pkg/init" "${SKELETON_APP_NAME}" "${SHELL_VERSION}" | cat

  # The update refuses to touch a dirty tree, which is the only thing protecting the author
  git init -q -b main .
  git add -A
  git -c user.email=ci@rancher.test -c user.name=CI commit -qm "scaffolded extension"

  node "${CREATORS_DIR}/update/init" "${SHELL_VERSION}" "rancher-${TARGET_LINE}" --update "${TARGET_LINE}" | cat

  echo "=> Checking what the update wrote"

  assert_contains "$(jq -r '.dependencies["@rancher/shell"]' package.json)" \
    "${SHELL_VERSION}" "@rancher/shell is pinned to the resolved version"

  local ANNOTATIONS
  ANNOTATIONS=$(jq -r '.rancher.annotations' "pkg/${SKELETON_APP_NAME}/package.json")

  assert_contains "$ANNOTATIONS" ">= ${TARGET_MAJOR}.0.0" "ui-shell-version moved to the target line"
  assert_contains "$ANNOTATIONS" ">= ${TARGET_LINE}." "rancher-version moved to the target line"

  # Extensions carry different subsets of the reusable workflows, so only assert on one we know
  # the scaffolding ships
  local CHARTS_WORKFLOW
  CHARTS_WORKFLOW=$(cat .github/workflows/build-extension-charts.yml)

  assert_contains "$CHARTS_WORKFLOW" "# release-${TARGET_LINE}" "the charts workflow records the branch it was pinned to"

  if ! grep -Eq "build-extension-charts\.yml@[0-9a-f]{40} # release-${TARGET_LINE}" .github/workflows/build-extension-charts.yml; then
    echo "::error::the charts workflow was not repinned to a commit SHA on release-${TARGET_LINE}"
    grep "uses: rancher/dashboard" .github/workflows/build-extension-charts.yml
    exit 1
  fi

  echo "  ok - the charts workflow is pinned to a commit SHA"

  # Nothing the author owns should have been touched
  if [ ! -s "pkg/${SKELETON_APP_NAME}/index.ts" ]; then
    echo "::error::the extension entry point is missing after the update"
    exit 1
  fi

  echo "  ok - the extension entry point survived the update"

  echo "Removing folder ${DIR}"
  cd ${DIR}
  rm -rf ${DIR}
}

# test creating an extension with latest shell releases + build
# validate_tagged_extension_creator "legacy-v1" "v16" -- this tag is too old and needs extra resolution "js-cookie": "2.2.1", but since we are EOL on this branch, we can skip it
# validate_tagged_extension_creator "legacy-v2" "v16" -- this tag is too old and needs extra resolution "js-cookie": "2.2.1", but since we are EOL on this branch, we can skip it
validate_tagged_extension_creator "latest" "v24"

# test the update path against the code in this checkout
validate_update_path
