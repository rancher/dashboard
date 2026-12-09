#!/usr/bin/env bash

set -e

SCRIPT_DIR="$( cd -- "$( dirname -- "${BASH_SOURCE[0]}" )" &> /dev/null && pwd )"
BASE_DIR="$( cd $SCRIPT_DIR && cd ../.. & pwd)"
SHELL_DIR=$BASE_DIR/shell/
SHELL_VERSION="99.99.99"
DEFAULT_NPM_REGISTRY="https://registry.npmjs.org/"
VERDACCIO_NPM_REGISTRY="http://localhost:4873"

# The extensions built against the newly published shell, as "<org> <repo> <package>" (all our
# official extensions should be included here). Don't forget to add the unit tests exception to
# clone_repo_test_extension_build function if a new extension has those
EXTENSIONS=(
  "rancher kubewarden-ui kubewarden"
  "rancher elemental-ui elemental"
  "neuvector manager-ext neuvector-ui-ext"
  # Re-enable once observability builds on node 24
  # "StackVista rancher-extension-stackstate observability"
  "harvester harvester-ui-extension harvester"
  "rancher ali-ui ali"
  "rancher virtual-clusters-ui virtual-clusters"
  "rancher rancher-ai-ui rancher-ai-ui"
)

extensionRepos() {
  local EXTENSION
  local ORG
  local REPO
  local PKG

  for EXTENSION in "${EXTENSIONS[@]}"; do
    read -r ORG REPO PKG <<< "${EXTENSION}"
    echo ${REPO}
  done
}

usage() {
  cat << EOF
Usage: $(basename $0) [-s] [--save-packages DIR] [--load-packages DIR] [--list-extensions] [scenario ...]

Scenarios, run in this order. With none given, all of them run:
  publish      publish the shell, creator and components packages to a local Verdaccio
  standalone   create an app and extensions with @rancher/extension, and build them
  in-tree      create an extension inside this repository, and build it
  extensions   build every external extension against the published shell
  <repo>       build one external extension: $(extensionRepos | tr '\n' ' ')

Every scenario but publish builds against the ${SHELL_VERSION} packages already in Verdaccio.

  -s                   use the Verdaccio that is already running
  --save-packages DIR  write the published packages to DIR
  --load-packages DIR  publish the packages saved in DIR to Verdaccio, in place of publish
  --list-extensions    print the <repo> scenarios, one per line, and exit
EOF
}

SKIP_SETUP="false"
SAVE_PACKAGES=""
LOAD_PACKAGES=""
SCENARIOS=()

while [ $# -gt 0 ]; do
  case "$1" in
    -s)
      SKIP_SETUP="true"
      ;;
    --save-packages)
      SAVE_PACKAGES="$2"
      shift
      ;;
    --load-packages)
      LOAD_PACKAGES="$2"
      shift
      ;;
    --list-extensions)
      extensionRepos
      exit 0
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    publish|standalone|in-tree)
      SCENARIOS+=("$1")
      ;;
    extensions)
      SCENARIOS+=($(extensionRepos))
      ;;
    *)
      if extensionRepos | grep -qx -- "$1"; then
        SCENARIOS+=("$1")
      else
        echo "Unknown scenario or option '$1'"
        usage
        exit 1
      fi
      ;;
  esac
  shift
done

if [ ${#SCENARIOS[@]} -eq 0 ]; then
  if [ -z "${LOAD_PACKAGES}" ]; then
    SCENARIOS=(publish)
  fi

  SCENARIOS+=(standalone in-tree $(extensionRepos))
fi

runs() {
  local SCENARIO

  for SCENARIO in "${SCENARIOS[@]}"; do
    if [ "${SCENARIO}" == "$1" ]; then
      return 0
    fi
  done

  return 1
}

if runs publish && [ -n "${LOAD_PACKAGES}" ]; then
  echo "--load-packages takes the place of the publish scenario, so give one or the other"
  exit 1
fi

echo "Checking plugin build"
echo ${SCRIPT_DIR}
echo "Scenarios: ${SCENARIOS[*]}"

if [ $SKIP_SETUP == "false" ]; then
  # Pinned: Verdaccio 7 (npm `latest` since 2026-10-25) dropped the legacy
  # `PUT /-/user/:name` endpoint used below. The 6.x line is still maintained
  # under the `latest-6` dist-tag.
  VERDACCIO_VERSION="6.11.1"

  set +e
  npm ls -g --depth=0 "verdaccio@${VERDACCIO_VERSION}" > /dev/null 2>&1
  RET=$?
  set -e

  if [ $RET -ne 0 ]; then
    echo "Verdaccio ${VERDACCIO_VERSION} not installed"

    npm install -g "verdaccio@${VERDACCIO_VERSION}"
  fi

  set +e
  RUNNING=$(pgrep Verdaccio | wc -l | xargs)
  set -e

  if [ $RUNNING -eq 0 ]; then
    verdaccio > verdaccio.log &
    PID=$!

    echo "Verdaccio: $PID"

    for i in $(seq 1 30); do
      if curl -sf -o /dev/null "${VERDACCIO_NPM_REGISTRY}/-/ping"; then
        break
      fi

      sleep 1
    done

    echo "Configuring Verdaccio user"

    # Remove existing admin if already there
    if [ -f ~/.config/verdaccio/htpasswd ]; then
      sed -i.bak -e '/^admin:/d' ~/.config/verdaccio/htpasswd
    fi

    HTTP_CODE=$(curl -s -o login.json -w '%{http_code}' -XPUT -H "Content-type: application/json" -d '{ "name": "admin", "password": "admin" }' 'http://localhost:4873/-/user/admin')
    TOKEN=$(jq -r '.token // empty' login.json 2>/dev/null || true)

    if [ -z "$TOKEN" ]; then
      echo "Failed to get a Verdaccio auth token (HTTP ${HTTP_CODE}). Response was:"
      cat login.json
      exit 1
    fi

    rm login.json
    cat > ~/.npmrc << EOF
//127.0.0.1:4873/:_authToken="$TOKEN"
//localhost:4873/:_authToken="$TOKEN"
EOF
  else
    echo "Verdaccio is already running"
  fi
fi

if runs publish || [ -n "${LOAD_PACKAGES}" ]; then
  if [ -d ~/.local/share/verdaccio/storage/@rancher ]; then
    rm -rf ~/.local/share/verdaccio/storage/@rancher/*
  else
    rm -rf ~/.config/verdaccio/storage/@rancher/*
  fi
fi

export NPM_REGISTRY=$VERDACCIO_NPM_REGISTRY
export NUXT_TELEMETRY_DISABLED=1

# Remove test package from previous run, if present
if [ "${TEST_PERSIST_BUILD}" != "true" ]; then
  echo "Removing folder ${BASE_DIR}/pkg/test-pkg"
  rm -rf ${BASE_DIR}/pkg/test-pkg
fi

# We need to patch the version number of the shell, otherwise if we are running
# with the currently published version, things will fail as those versions
# are already published and Verdaccio will check, since it is a read-through cache
update_version_in_package_json() {
  local package_json_path="$1"
  local version="$2"

  sed -i.bak -e "s/\"version\": \"[0-9]*.[0-9]*.[0-9]*\(-alpha\.[0-9]*\|-release[0-9]*.[0-9]*.[0-9]*\|-rc\.[0-9]*\)\{0,1\}\",/\"version\": \"${version}\",/g" "$package_json_path"
  rm "${package_json_path}.bak"
}

update_version_in_package_json "${SHELL_DIR}/package.json" "${SHELL_VERSION}"
update_version_in_package_json "${BASE_DIR}/pkg/rancher-components/package.json" "${SHELL_VERSION}"
update_version_in_package_json "${BASE_DIR}/creators/extension/package.json" "${SHELL_VERSION}"


createTestComponent() {
  # Add test list component to the test package
  # Validates rancher-components imports

  # Basic list instead
  cp ${SHELL_DIR}/list/namespace.vue pkg/test-pkg/list

  # More complex list
  cp ${SHELL_DIR}/list/catalog.cattle.io.clusterrepo.vue pkg/test-pkg/list
}

# Fail unless dist-pkg holds exactly the packages named, so that a build-pkg run
# which quietly builds nothing, or builds more than it was asked to, is caught
assertBuiltPkgs() {
  local EXPECTED
  local ACTUAL

  EXPECTED=$(printf '%s\n' "$@" | sort | tr '\n' ' ')
  ACTUAL=$(ls dist-pkg | sort | tr '\n' ' ')

  if [ "${EXPECTED}" != "${ACTUAL}" ]; then
    echo "Expected build-pkg to produce '${EXPECTED}' but dist-pkg holds '${ACTUAL}'"
    exit 1
  fi

  echo "build-pkg produced '${ACTUAL}' as expected"
}

# Fail unless Verdaccio's latest of each package is the one publish made, so that no scenario
# quietly builds against a released @rancher package from the npm uplink instead
requirePublishedPackages() {
  local PKG
  local LATEST

  for PKG in shell create-extension components; do
    LATEST=$(npm view @rancher/${PKG} dist-tags.latest --prefer-online --registry ${VERDACCIO_NPM_REGISTRY} 2> /dev/null || true)

    if [ "${LATEST}" != "${SHELL_VERSION}" ]; then
      echo "Verdaccio's latest @rancher/${PKG} is '${LATEST}' rather than ${SHELL_VERSION}: run the publish scenario or give --load-packages first"
      exit 1
    fi
  done
}

# Every scenario but standalone works inside this repository, with the root node_modules in reach
# (an extension cloned here can resolve modules from them), so install them first, from the
# default registry
if [ "${SCENARIOS[*]}" != "standalone" ]; then
  yarn install --frozen-lockfile
fi

if runs publish; then
  # Publish shell pkg (tag is needed as publish-shell is optimized to work with release-shell-pkg workflow)
  echo "Publishing Shell package to local registry"
  export TAG="shell-pkg-v${SHELL_VERSION}"
  ${SHELL_DIR}/scripts/publish-shell.sh

  # Publish creators pkg (tag is needed as publish-shell is optimized to work with release-shell-pkg workflow)
  echo "Publishing Creators package to local registry"
  export TAG="creators-pkg-v${SHELL_VERSION}"
  ${SHELL_DIR}/scripts/publish-shell.sh

  # Publish rancher components
  yarn build:lib
fi

npm set registry ${VERDACCIO_NPM_REGISTRY}
yarn config set registry ${VERDACCIO_NPM_REGISTRY}

if runs publish; then
  yarn publish:lib
fi

if [ -n "${LOAD_PACKAGES}" ]; then
  for TARBALL in "${LOAD_PACKAGES}"/*.tgz; do
    echo "Publishing ${TARBALL} to local registry"
    npm publish "${TARBALL}" --registry ${VERDACCIO_NPM_REGISTRY}
  done
fi

requirePublishedPackages

if [ -n "${SAVE_PACKAGES}" ]; then
  echo "Saving the published packages to ${SAVE_PACKAGES}"
  mkdir -p "${SAVE_PACKAGES}"
  npm pack @rancher/shell@${SHELL_VERSION} @rancher/create-extension@${SHELL_VERSION} @rancher/components@${SHELL_VERSION} --registry ${VERDACCIO_NPM_REGISTRY} --pack-destination "${SAVE_PACKAGES}"
fi

# We pipe into cat for cleaner logging - we need to set pipefail
# to ensure the build fails in these cases
set -o pipefail

if runs standalone; then
  DIR=$(mktemp -d)
  pushd $DIR > /dev/null

  echo "Using temporary directory ${DIR}"

  echo "Verifying extension creator"

  FORCE_COLOR=true yarn create @rancher/extension test-pkg --app-name test-app | cat

  pushd test-app > /dev/null

  yarn install --frozen-lockfile
  # this is the "same" as doing a yarn dev (in a build sense)
  # it's to make sure the dev environment is running properly
  FORCE_COLOR=true yarn build | cat

  # Add test list component to the test package
  # Validates rancher-components imports
  mkdir -p pkg/test-pkg/list
  createTestComponent

  # A second extension, so that the build-everything run below has more than one to find
  FORCE_COLOR=true yarn create @rancher/extension test-pkg-2 --skip-agents | cat

  # A shared library rather than an extension - it has no entry point, so build-pkg
  # must leave it alone rather than try to build it
  mkdir -p pkg/test-lib
  echo '{ "name": "test-lib", "version": "0.1.0", "private": true }' > pkg/test-lib/package.json

  # Given a name, build-pkg builds only that extension
  FORCE_COLOR=true yarn build-pkg test-pkg | cat
  assertBuiltPkgs "test-pkg-0.1.0"

  # Given no name, build-pkg builds every extension under pkg/, and only those
  rm -rf dist-pkg
  FORCE_COLOR=true yarn build-pkg | cat
  assertBuiltPkgs "test-pkg-0.1.0" "test-pkg-2-0.1.0"

  echo "Cleaning temporary dir"
  popd > /dev/null

  if [ "${TEST_PERSIST_BUILD}" != "true" ]; then
    echo "Removing folder ${DIR}"
    rm -rf ${DIR}
  fi
fi

if runs in-tree; then
  pushd $BASE_DIR

  # Now try a plugin within the dashboard codebase
  echo "Validating in-tree package"

  yarn install --frozen-lockfile

  if [ "${TEST_PERSIST_BUILD}" != "true" ]; then
    echo "Removing folder ./pkg/test-pkg"
    rm -rf ./pkg/test-pkg
  fi

  yarn create @rancher/extension test-pkg -i
  createTestComponent
  FORCE_COLOR=true yarn build-pkg test-pkg | cat

  if [ "${TEST_PERSIST_BUILD}" != "true" ]; then
    echo "Removing folder ./pkg/test-pkg"
    rm -rf ./pkg/test-pkg
  fi
fi

# function to clone repos and install dependencies (including the newly published shell version)
function clone_repo_test_extension_build() {
  REPO_ORG=$1
  REPO_NAME=$2
  PKG_NAME=$3

  echo -e "\nSetting up $REPO_NAME repository locally\n"

  # set registry to default (to install all of the other dependencies)
  yarn config set registry ${DEFAULT_NPM_REGISTRY}

  if [ "${TEST_PERSIST_BUILD}" != "true" ]; then
    echo "Removing folder ${BASE_DIR}/$REPO_NAME"
    rm -rf ${BASE_DIR}/$REPO_NAME
  fi

  # cloning repo (only the tip is built, and harvester-ui-extension's full history is several GB)
  git clone --depth 1 https://github.com/$REPO_ORG/$REPO_NAME.git ${BASE_DIR}/$REPO_NAME
  pushd ${BASE_DIR}/$REPO_NAME

  # yarn add has to write yarn.lock for the reinstall below. The extension inherits our .yarnrc
  # (it is cloned inside this repo) and may have its own, and either can set --frozen-lockfile,
  # which makes yarn add update package.json but not yarn.lock. Appended, so the extension's
  # other settings are kept and this line wins
  printf '\n--frozen-lockfile false\n' >> .yarnrc

  echo -e "\nInstalling dependencies for $REPO_NAME\n"
  yarn install --frozen-lockfile

  # set registry to local verdaccio (to install new shell)
  yarn config set registry ${VERDACCIO_NPM_REGISTRY}

  # update package.json to use a specific version of shell
  sed -i.bak -e "s/\"\@rancher\/shell\": \"[0-9]*.[0-9]*.[0-9]*\",/\"\@rancher\/shell\": \"${SHELL_VERSION}\",/g" package.json
  rm package.json.bak

  echo -e "\nInstalling newly built shell version\n"

  # installing new version of shell
  yarn add @rancher/shell@${SHELL_VERSION} -W

  # Build from a fresh install of the lockfile the add wrote, which is what the extension's own
  # CI installs. yarn 1 links an add incrementally and can leave a package from the old tree
  # without a dependency it still needs (a vue bump left @vue/compiler-core without entities@7)
  rm -rf node_modules
  yarn install --frozen-lockfile

  case "${REPO_NAME}" in
    kubewarden-ui) ALIAS="{ find: '@kubewarden', replacement: import.meta.dirname }" ;;
    harvester-ui-extension) ALIAS="{ find: '@novnc/novnc', replacement: path.resolve(import.meta.dirname, '..', '..', 'node_modules', '@novnc', 'novnc') }" ;;
    *) ALIAS="" ;;
  esac

  if [ -n "${ALIAS}" ] && [ ! -f pkg/${PKG_NAME}/vite.config.mjs ]; then
    cat > pkg/${PKG_NAME}/vite.config.mjs <<EOF
import path from 'node:path';
import config from './.shell/pkg/vite.config.mjs';

export default () => {
  const viteConfig = config();

  viteConfig.resolve.alias.unshift(${ALIAS});

  return viteConfig;
};
EOF
  fi

  # test build-pkg
  FORCE_COLOR=true yarn build-pkg $PKG_NAME | cat

  # # kubewarden has some unit tests and they should be quick to run... Let's check them as well
  # if [ "${REPO_NAME}" == "kubewarden-ui" ]; then
  #   yarn test:ci
  # fi

  # return back to the base path
  popd

  # delete folder
  echo "Removing folder ${BASE_DIR}/$REPO_NAME"
  rm -rf ${BASE_DIR}/$REPO_NAME
  yarn config set registry ${DEFAULT_NPM_REGISTRY}
}

for EXTENSION in "${EXTENSIONS[@]}"; do
  read -r ORG REPO PKG <<< "${EXTENSION}"

  if runs ${REPO}; then
    clone_repo_test_extension_build ${ORG} ${REPO} ${PKG}
  fi
done

echo "All done"
