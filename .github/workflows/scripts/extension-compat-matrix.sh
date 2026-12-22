#!/usr/bin/env bash

# Builds the release-line rows of the extension compatibility test's matrix from
# branches-metadata.json.
#
# A row is master or a release-<line> entry that is not end of life, from 2.17 on, described by
# the entry's extension-compat block. 2.17 is a hard floor: the release-line Shell versioning
# starts there. The lines before it are the hand-written rows in extension-compatibility-test.yml.
# When master's milestone names a line a release branch already has (mid branch cut), only the
# release branch is a row, so no two rows share a label.
#
# The block is deliberately not the entry's e2e block. e2e.kube.version is the k3s our own e2e
# runs this branch's Dashboard on, with the UI overridden. extension-compat.kube.version is the k3s
# the line's stock Rancher image can run at all. The skip flags say which extension points the
# line has, and are written by hand: nothing can derive them.
#
# Run from the root of a checkout. Prints matrix=<rows as JSON> and labels=<version labels as
# JSON>, and writes both to $GITHUB_OUTPUT when it is set. A line it selects with no block, or an
# incomplete one, fails the run with an error naming the branch, so a new branch can't drop out
# of the test unnoticed.

set -o pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" &>/dev/null && pwd)"
BASE_DIR="$(cd -- "${SCRIPT_DIR}/../../.." &>/dev/null && pwd)"

FLOOR="2.17"

# shellcheck disable=SC2016 # $vars below are jq's, not the shell's
if ! RESULT=$(jq -c --arg floor "${FLOOR}" '
  def version: split(".") | map(tonumber);
  def flags: ["shell-api-tests", "tab-resource-detail-page", "table-hook", "about-top", "cluster-create-rke2", "resource-detail-legacy", "row-name-assert"];
  def text: type == "string" and length > 0;

  def problems:
    .compat as $c
    | if ($c | type) != "object" then ["has no extension-compat block"]
      else [
        (if ($c["rancher-image"].tag | text) then empty else "extension-compat.rancher-image.tag is missing" end),
        # A release entry made by copying the master block keeps the master image
        (if .branch != "master" and $c["rancher-image"].tag == "head" then "extension-compat.rancher-image.tag is head, which is the image for master" else empty end),
        (if $c["rancher-image"].registry == null or ($c["rancher-image"].registry | type) == "string" then empty else "extension-compat.rancher-image.registry must be a string" end),
        (if ($c.helm["repo-url"] | text) then empty else "extension-compat.helm.repo-url is missing" end),
        (if ($c.kube.version | text) then empty else "extension-compat.kube.version is missing" end),
        (flags[] as $f | if ($c.skip[$f] | type) == "boolean" then empty else "extension-compat.skip.\($f) must be true or false" end),
        (($c.skip // {}) | keys[] | select(. as $k | flags | index($k) | not) | "extension-compat.skip.\(.) is not a known skip flag")
      ] end;

  def row:
    .compat as $c
    | {
        rancher_version:  $c["rancher-image"].tag,
        rancher_registry: ($c["rancher-image"].registry // ""),
        kube_version:     $c.kube.version,
        helm_repo:        $c.helm["repo-url"],
        version_label:    .line
      } + (flags | map({ key: "skip_\(gsub("-"; "_"))", value: ($c.skip[.] | tostring) }) | from_entries);

  [
    .branches | to_entries[]
    | select(.key == "master" or (.key | test("^release-[0-9]+\\.[0-9]+$")))
    | select(.value.milestone.eol != true)
    | {
        branch: .key,
        compat: .value["extension-compat"],
        line:   (if .key == "master" then (.value.milestone.version // "" | tostring | capture("^v?(?<l>[0-9]+\\.[0-9]+)").l // null) else (.key | ltrimstr("release-")) end)
      }
  ] as $all
  | ($all | map(select(.line == null) | "\(.branch): milestone.version does not give its line")) as $unknown
  | ($all | map(select(.branch != "master") | .line)) as $branched
  # Mid branch cut, master still names the line just cut. The release branch owns it.
  | ($all | map(select(.branch != "master" or (.line as $l | $branched | index($l) | not)))) as $lines
  | ($lines | map(select(.line != null and (.line | version) >= ($floor | version))) | sort_by(.line | version)) as $selected
  | ($unknown + [$selected[] | .branch as $b | problems[] | "\($b): \(.)"]) as $errors
  # row cannot read a block that failed the checks (false, [])
  | { errors: $errors, rows: (if $errors == [] then [$selected[] | row] else [] end) }
' "${BASE_DIR}/branches-metadata.json"); then
  echo "::error::Could not read the release lines from branches-metadata.json"
  exit 1
fi

if [ "$(jq '.errors | length' <<< "${RESULT}")" -gt 0 ]; then
  jq -r '.errors[] | "::error::branches-metadata.json \(.)"' <<< "${RESULT}"
  exit 1
fi

MATRIX=$(jq -c '.rows' <<< "${RESULT}")
LABELS=$(jq -c '[.rows[].version_label]' <<< "${RESULT}")

if [ "${MATRIX}" = "[]" ]; then
  echo "No supported release line from ${FLOOR} on, so the matrix has no release-line rows"
fi

echo "matrix=${MATRIX}"
echo "labels=${LABELS}"

if [ -n "${GITHUB_OUTPUT}" ]; then
  {
    echo "matrix=${MATRIX}"
    echo "labels=${LABELS}"
  } >> "${GITHUB_OUTPUT}"
fi
