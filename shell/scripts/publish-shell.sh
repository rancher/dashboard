#!/usr/bin/env bash

set -eo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" &>/dev/null && pwd)"
BASE_DIR="$(cd $SCRIPT_DIR && cd ../.. && pwd)"
SHELL_DIR=$BASE_DIR/shell/
CREATORS_DIR=$BASE_DIR/creators/extension
FORCE_PUBLISH_TO_NPM="false"
DEFAULT_NPM_REGISTRY="https://registry.npmjs.org"
DUMMY_VERSION="99.99.99"

# if TAG doesn't exist, we can exit as it's needed for any type of publish.
if [ -z "$TAG" ]; then
  echo "You need to set the TAG variable first!"
  exit 1
fi

if [ ! -d "${BASE_DIR}/node_modules" ]; then
  echo "You need to run 'yarn install' first"
  exit 1
fi

echo "Publishing Shell Packages"

if [ "$1" == "--npm" ]; then
  FORCE_PUBLISH_TO_NPM="true"
fi

if [ "$FORCE_PUBLISH_TO_NPM" == "true" ]; then
  export NPM_REGISTRY=$DEFAULT_NPM_REGISTRY
fi

PUBLISH_ARGS="--no-git-tag-version --access public --registry $NPM_REGISTRY"

source "${SCRIPT_DIR}/release-line.sh"

# Whether a line is the one currently GA: the topmost non-eol release-2.x in
# branches-metadata.json. That file is only authoritative on master — a release branch may carry
# a stale inherited copy — so master's is the one read.
#
# docusaurus/plugins/release-lines/release-lines.js applies the same rule to the release line
# table in the extension docs. Keep the two in step, or the docs show `latest` on another line.
function is_ga_line() {
  local line="$1"
  local metadata
  local topmost

  # Returns 2, not 1, when the question could not be answered at all. A failed fetch is not the
  # same as "this is not the GA line", and the caller has to tell them apart.
  metadata=$(curl -sfL https://raw.githubusercontent.com/rancher/dashboard/master/branches-metadata.json) || return 2

  # Highest line rather than first in the file. Entries are added to branches-metadata.json by
  # hand at a branch cut, and `latest` must not depend on where in the file someone put one.
  #
  # Only line branches count. The repo also carries patch branches (release-2.7.11,
  # release-2.6.3-patch1, ...), and an entry for one would either outrank the real line or break
  # the sort outright, after the package is already on npm.
  topmost=$(jq -r '.branches | to_entries
    | map(select(.key | test("^release-2\\.[0-9]+$")))
    | map(select(.value.milestone.eol != true))
    | sort_by(.key | ltrimstr("release-2.") | tonumber)
    | reverse
    | .[0].key // ""' <<< "$metadata") || return 2

  [ "$topmost" == "release-${line}" ]
}

pushd ${SHELL_DIR} >/dev/null

function publish() {
  NAME=$1
  FOLDER=$2

  # if we pass a third arg, that is the version number
  # that we want to actually publish on NPM
  # they should match with the package.json version stated 
  # because of the check in the "Check Tags Version Matching" step in the workflow
  if [ -n "$3" ]; then
    PKG_VERSION=$3
  fi

  RELEASE_LINE=$(release_line_from_version "$PKG_VERSION")

  # Which side a pre-release came from. Once the line's branch exists the gate only lets that
  # branch publish for the line, so the branch existing means this is a release-branch
  # pre-release and it gets a tag of its own rather than sharing master's.
  LINE_IS_CUT="false"

  if [ -n "$RELEASE_LINE" ] && git show-ref --verify --quiet "refs/remotes/origin/release-${RELEASE_LINE}" 2>/dev/null; then
    LINE_IS_CUT="true"
  fi

  # A clone with no remote-tracking branches cannot answer the question above, and the answer
  # decides which pre-release tag this lands on. In the workflow this is unreachable, because
  # check-package-tag-version.sh runs first in the same checkout and needs the same refs — but
  # run by hand from a shallow clone it would quietly put a release-branch candidate on
  # master's tag, which is the collision this scheme exists to remove.
  if [ "$FORCE_PUBLISH_TO_NPM" == "true" ] && [ -n "$RELEASE_LINE" ] && [[ $PKG_VERSION == *"-"* ]] \
     && [ -z "$(git branch -r --format='%(refname:short)' 2>/dev/null)" ]; then
    echo "Refusing to publish the pre-release ${PKG_VERSION}: this clone has no remote-tracking branches, so there is no way to tell whether release-${RELEASE_LINE} has been cut, and that decides whether it belongs on 'latest-pre-release' or 'rancher-${RELEASE_LINE}-pre-release'. Fetch the remote refs (git fetch origin) and re-run."
    exit 1
  fi

  # Always pass --tag explicitly so a publish can never fall through to npm's implicit `latest`
  DIST_TAG=$(npm_dist_tag "$PKG_VERSION" "$LINE_IS_CUT")

  # Everything published to the public registry belongs to a release line, and its tag comes from
  # that line. A version naming no line lands on a global tag — `latest` for a stable one,
  # `pre-release` for a pre-scheme pre-release like 3.0.17-rc.1 — by accident rather than because
  # it is GA. check-package-tag-version.sh refuses these too, but this script can be run by hand
  # with --npm, so it does not rely on that.
  if [ "$FORCE_PUBLISH_TO_NPM" == "true" ] && [ -z "$RELEASE_LINE" ]; then
    echo "Refusing to publish ${PKG_VERSION} to ${NPM_REGISTRY} under '${DIST_TAG}': it names no release line. Shell and creators are versioned 2NN.x.y from Rancher 2.17 onwards and publish to their own line (rancher-2.NN); 'latest' is pointed at the GA line after the publish."
    exit 1
  fi

  PUBLISH_ARGS="$PUBLISH_ARGS --tag ${DIST_TAG}"

  # when testing the workflow, we don't want to actually do an npm publish but only a dry run
  if [ "${DRY_RUN}" == "true" ]; then
    PUBLISH_ARGS="$PUBLISH_ARGS --dry-run"
  fi

  echo "Publish to NPM - arguments ::: ${PUBLISH_ARGS}"

  echo "Publishing ${NAME} from ${FOLDER}"
  pushd ${FOLDER} >/dev/null

  # For now, copy the rancher components into the shell and ship them with it
  if [ "$NAME" == "Shell" ]; then
    echo "Adding Rancher Components"
    rm -rf ./rancher-components
    cp -R ${BASE_DIR}/pkg/rancher-components/src/components ./rancher-components/
  fi

  # Make a note of dependency versions, if required
  node ${SCRIPT_DIR}/record-deps.js

  echo "Publishing to registry: $NPM_REGISTRY"

  npm publish ${PUBLISH_ARGS}
  RET=$?

  popd >/dev/null

  if [ $RET -ne 0 ]; then
    echo "Error publishing package ${NAME}"
    exit $RET
  fi

  # The GA line additionally owns `latest`. This is what replaces a separate promotion step:
  # cutting a release branch makes it the topmost line, so its first publish takes `latest` on
  # its own. The line tag is written every time, so a line that stops being GA keeps a line tag
  # that is current rather than one frozen at its first release.
  #
  # Pre-releases are excluded. A release branch is allowed to publish one — the line tag check
  # only stops that on master — and it belongs on `latest-pre-release`, not on the tag every
  # plain `yarn add @rancher/shell` resolves to.
  if [ "$FORCE_PUBLISH_TO_NPM" == "true" ] && [ "${DRY_RUN}" != "true" ] && [[ $PKG_VERSION != *"-"* ]]; then
    NPM_PKG_NAME=$(jq -r .name "${FOLDER}/package.json")
    GA_CHECK=0

    is_ga_line "$RELEASE_LINE" || GA_CHECK=$?

    # Fail rather than finish green having skipped the promotion. The package is already on the
    # registry under its line tag, so the only thing missing is the one command printed below —
    # but nobody would go and run it if the job went green.
    if [ $GA_CHECK -eq 2 ]; then
      echo "Could not read master's branches-metadata.json, so whether ${RELEASE_LINE} is the GA line is unknown. ${NPM_PKG_NAME}@${PKG_VERSION} published fine under '${DIST_TAG}', but 'latest' was left alone. If ${RELEASE_LINE} is the GA line, run: npm dist-tag add ${NPM_PKG_NAME}@${PKG_VERSION} latest"
      exit 1
    fi

    if [ $GA_CHECK -eq 0 ]; then
      echo "${RELEASE_LINE} is the GA line, pointing 'latest' at ${NPM_PKG_NAME}@${PKG_VERSION}"
      npm dist-tag add "${NPM_PKG_NAME}@${PKG_VERSION}" latest --registry "$NPM_REGISTRY"
    fi
  fi
}

update_version_in_package_json() {
  local package_json_path="$1"
  local version="$2"

  sed -i.bak -e "s/\"version\": \"[0-9]*.[0-9]*.[0-9]*\(-alpha\.[0-9]*\|-release[0-9]*.[0-9]*.[0-9]*\|-rc\.[0-9]*\)\{0,1\}\",/\"version\": \"${version}\",/g" "$package_json_path"
  rm "${package_json_path}.bak"
}

echo "TAG ${TAG}"
  
  # let's get the package name and version from the tag
PKG_NAME=$(sed 's/-pkg-v.*//' <<< "$TAG")
PKG_V=$(sed 's/.*-pkg-v//'<<< "$TAG")

echo "PKG_NAME ${PKG_NAME}"
echo "PKG_V ${PKG_V}"

# Generate the type definitions for the shell
if [ ${PKG_NAME} == "shell" ]; then
  ${SCRIPT_DIR}/typegen.sh
fi

# version comparison checks
case $PKG_NAME in
  "shell")
    echo "Publishing only Shell pkg via tagged release"

    # with the changes in https://github.com/rancher/dashboard/pull/16166/files#diff-d954ab41ef46f7fdbaaf6d8c2bc715ad2cc823a829317b6ff93a3c94a92811f1
    #  with NPM 11.3 --dry--run now does additional checks, one of them is the version number
    #  so for dry runs we need to provide a valid version number here (not something published before)
    if [ "${DRY_RUN}" == "true" ]; then
      update_version_in_package_json "${SHELL_DIR}/package.json" "${DUMMY_VERSION}"
    fi

    publish "Shell" ${SHELL_DIR} ${PKG_V}
    ;;
  "creators")
    echo "Publishing only Creators pkg via tagged release"

    # Bake this release line's chart annotations into the scaffolding template, so that an
    # extension created from this creators build declares the line it was built for without
    # needing to reach for branches-metadata.json at scaffold time. Runs before the dry-run
    # version rewrite below, which would otherwise hide which line this is.
    node "${BASE_DIR}/.github/workflows/scripts/generate-creators-annotations.js"

    # with the changes in https://github.com/rancher/dashboard/pull/16166/files#diff-d954ab41ef46f7fdbaaf6d8c2bc715ad2cc823a829317b6ff93a3c94a92811f1
    #  with NPM 11.3 --dry--run now does additional checks, one of them is the version number
    #  so for dry runs we need to provide a valid version number here (not something published before)
    if [ "${DRY_RUN}" == "true" ]; then
      update_version_in_package_json "${CREATORS_DIR}/package.json" "${DUMMY_VERSION}"
    fi

    publish "Extension creator" ${CREATORS_DIR} ${PKG_V}
    ;;
  *)
    echo "something went wrong with the tagging name => TAG: ${TAG} , PKG_NAME: ${PKG_NAME}. Admissable names are 'shell' and 'creator'"
    exit 1
    ;;
esac