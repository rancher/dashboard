#!/usr/bin/env bash

SCRIPT_DIR="$( cd -- "$( dirname -- "${BASH_SOURCE[0]}" )" &> /dev/null && pwd )"
BASE_DIR="$(git rev-parse --show-toplevel)"
SHELL_DIR=$BASE_DIR/shell
RUNS_DIR=$(mktemp -d)

# Each tsc run takes up to ~750MB, so at most four go at once
TSC_JOBS=$(getconf _NPROCESSORS_ONLN 2>/dev/null || echo 2)
if [ ${TSC_JOBS} -gt 4 ]; then
  TSC_JOBS=4
fi

echo "Generating typescript definitions"

rm -rf ${SHELL_DIR}/tmp
mkdir -p ${SHELL_DIR}/tmp

echo "Generating ..."

# Each tsc run below writes to a directory of its own so that the runs can go in parallel. The
# directories are merged in the order the runs are listed, so a declaration that more than one run
# emits ends up as the last of them wrote it, just as when the runs went one after another
TSC_RUNS=()

tscDeclarations() {
  local outDir=$1
  shift

  TSC_RUNS+=("$(printf '%s/%03d' ${RUNS_DIR} ${#TSC_RUNS[@]})/${outDir} $*")
}

# utils
tscDeclarations utils ${SHELL_DIR}/utils/*.js
tscDeclarations utils/validators ${SHELL_DIR}/utils/validators/*.js
tscDeclarations utils/crypto ${SHELL_DIR}/utils/crypto/*.js

# config
tscDeclarations config ${SHELL_DIR}/config/query-params.js
tscDeclarations config ${SHELL_DIR}/config/table-headers.js
tscDeclarations config ${SHELL_DIR}/config/types.js
tscDeclarations config ${SHELL_DIR}/config/labels-annotations.js
tscDeclarations config ${SHELL_DIR}/config/version.js
tscDeclarations config/product ${SHELL_DIR}/config/product/*.js

# # store
tscDeclarations store ${SHELL_DIR}/store/features.js
tscDeclarations store ${SHELL_DIR}/store/plugins.js
tscDeclarations store ${SHELL_DIR}/store/prefs.ts
tscDeclarations store ${SHELL_DIR}/store/store-types.js
tscDeclarations store ${SHELL_DIR}/store/type-map.js

# # plugins
tscDeclarations . ${SHELL_DIR}/plugins/i18n.js
tscDeclarations plugins/dashboard-store ${SHELL_DIR}/plugins/dashboard-store/index.js
tscDeclarations plugins/dashboard-store ${SHELL_DIR}/plugins/dashboard-store/normalize.js
tscDeclarations plugins/dashboard-store ${SHELL_DIR}/plugins/dashboard-store/resource-class.js
tscDeclarations plugins/dashboard-store ${SHELL_DIR}/plugins/dashboard-store/classify.js
tscDeclarations plugins/dashboard-store ${SHELL_DIR}/plugins/dashboard-store/actions.js
tscDeclarations plugins/steve ${SHELL_DIR}/plugins/steve/steve-class.js
tscDeclarations plugins/steve ${SHELL_DIR}/plugins/steve/hybrid-class.js

# # mixins
tscDeclarations mixins/create-edit-view ${SHELL_DIR}/mixins/create-edit-view/index.js
tscDeclarations mixins ${SHELL_DIR}/mixins/resource-fetch.js
tscDeclarations mixins ${SHELL_DIR}/mixins/resource-fetch-namespaced.js
tscDeclarations mixins ${SHELL_DIR}/mixins/resource-fetch-api-pagination.js

# # models
tscDeclarations models ${SHELL_DIR}/models/namespace.js
tscDeclarations models ${SHELL_DIR}/models/networking.k8s.io.ingress.js
tscDeclarations models ${SHELL_DIR}/models/catalog.cattle.io.clusterrepo.js

#./node_modules/.bin/tsc ${SHELL_DIR}/plugins/dashboard-store/*.js --declaration --allowJs --emitDeclarationOnly --outDir ${SHELL_DIR}/tmp/plugins/dashboard-store

printf '%s\n' "${TSC_RUNS[@]}" | xargs -L 1 -P ${TSC_JOBS} sh -c 'outDir=$1; shift; "$0" "$@" --declaration --allowJs --emitDeclarationOnly --outDir "${outDir}" > /dev/null' ${BASE_DIR}/node_modules/.bin/tsc

for run in ${RUNS_DIR}/*; do
  cp -R ${run}/. ${SHELL_DIR}/tmp/
done

rm -rf ${RUNS_DIR}

# Drop transitively-emitted declarations we do not want to publish
rm -f ${SHELL_DIR}/tmp/plugins/dashboard-store/getters.d.ts
rm -f ${SHELL_DIR}/tmp/plugins/dashboard-store/model-loader.d.ts
rm -f ${SHELL_DIR}/tmp/plugins/dashboard-store/model-loader-require.d.ts

# Go through all of the folders and combine by wrapping with 'declare module'

echo "Contents of ${SHELL_DIR}/tmp after tsc commands:"
find ${SHELL_DIR}/tmp

echo "Combining type definitions ..."

DEST=${SHELL_DIR}/types/shell
mkdir -p ${DEST}

INDEX=${DEST}/index.d.ts
rm -rf ${INDEX}

echo "// Auto-generated type definitions for shell" > ${INDEX}
echo "// Do not modify this file as changes will get overwritten" >> ${INDEX}

echo "/// <reference types=\"@rancher/shell/types/vue-shim\" />" >> ${INDEX}
echo "/// <reference types=\"@rancher/shell/types/global-vue\" />" >> ${INDEX}

# Append a declaration body, rewriting inline relative type imports to the
# published module name
function appendBody() {
  local entry=$1
  local basePkg=$2

  sed 's#import("\./#import("'"${basePkg}"'/#g' $entry >> ${INDEX}
}

function processDir() {
  local dir=$1
  local basePkg=$2

  for entry in $1/*
  do
    local filename=$(basename $entry)

    if [ -d $entry ]; then
      processDir $entry $basePkg/$filename
    else
      if [[ $filename == *.d.ts ]]; then
        # We use convoluted mechanism here to ensure this works on mac with bash 3.x
        local name=$(echo $filename | rev | cut -c6- | rev)

        local module=${basePkg}/${name}
        if [ "${name}" == "index" ]; then
          module=${basePkg}
        fi

        echo -e "\n// ${module}\n" >> ${INDEX}
        echo "declare module '${module}' {" >> ${INDEX}
        appendBody $entry $basePkg
        echo -e "}" >> ${INDEX}

        # Also generate a module declaration with .js extension for JS source files
        # TypeScript imports use .js extensions for JS files
        if [ "${name}" != "index" ]; then
          local moduleWithJs=${basePkg}/${name}.js
          echo -e "\n// ${moduleWithJs}\n" >> ${INDEX}
          echo "declare module '${moduleWithJs}' {" >> ${INDEX}
          appendBody $entry $basePkg
          echo -e "}" >> ${INDEX}
        fi
      fi
    fi
  done
}

processDir ${SHELL_DIR}/tmp @shell

rm -rf ${SHELL_DIR}/tmp
