#!/usr/bin/env bash

set -e

SCRIPT_DIR="$( cd -- "$( dirname -- "${BASH_SOURCE[0]}" )" &> /dev/null && pwd )"
BASE_DIR="$( cd "$SCRIPT_DIR" && cd ../.. && pwd)"
SHELL_DIR=$BASE_DIR/shell/

PKG_DIST=${BASE_DIR}/dist-pkg/${1}

if [ -d "${PKG_DIST}" ]; then
  echo "Publishing UI Package $1"

  pushd "${PKG_DIST}"
  # Yarn 4 has no `yarn publish`. npm publish keeps .npmrc auth and takes extra args such as --registry or --tag
  npm publish "${@:2}"
  popd
fi



