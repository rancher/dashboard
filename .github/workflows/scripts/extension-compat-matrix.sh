#!/usr/bin/env bash

# Builds the release-line rows of the extension compatibility test's matrix from
# branches-metadata.json.
#
# A row is master or a release-<line> entry that is not end of life, from 2.17 on. 2.17 is a hard
# floor: the release-line Shell versioning starts there. The lines before it are the hand-written
# rows in extension-compatibility-test.yml. When master's milestone names a line a release branch
# already has (mid branch cut), only the release branch is a row, so no two rows share a label.
# Patch-branch entries (release-2.17.1, release-2.7.patch1) are never rows: the test is about the
# stock Rancher line, whose images and chart are per line.
#
# Every value of a row is derived from its line. An entry's extension-compat block is optional and
# holds overrides only:
# - rancher-image.tag: head on master, v<line>-head on a release branch
# - rancher-image.registry: none (Docker Hub). Not derivable: it's where an image was published
# - helm.repo-url: the line's channel under CHART_BASE_URL
# - kube.version: the newest k3s minor channel whose latest release the Rancher chart's
#   kubeVersion allows. A pinned version that the chart doesn't allow fails the run
# - skip.*: DEFAULT_SKIP below
#
# kube.version is deliberately not the entry's e2e.kube.version. That's the k3s our own e2e runs
# this branch's Dashboard on, with the UI overridden. This is the k3s the line's stock Rancher
# image can run at all.
#
# Run from the root of a checkout. Prints each row's k3s and where it came from, then
# matrix=<rows as JSON> and labels=<version labels as JSON>, and writes matrix to $GITHUB_OUTPUT
# when it is set. Every problem is an error naming the branch, also written to $GITHUB_OUTPUT as
# errors=<JSON> for the Slack message, so a branch can't drop out of the test unnoticed:
# - a malformed override is a mistake in the repo: exit 1, no rows
# - a line whose Rancher chart or k3s can't be resolved is dropped, with dropped=<its labels as
#   JSON>. The other lines are still rows and the script exits 0; the workflow fails the run

set -o pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" &>/dev/null && pwd)"
BASE_DIR="$(cd -- "${SCRIPT_DIR}/../../.." &>/dev/null && pwd)"

FLOOR="2.17"
CHART_BASE_URL="${EXTENSION_COMPAT_CHART_BASE_URL:-https://charts.optimus.rancher.io/server-charts}"
K3S_CHANNELS_URL="${EXTENSION_COMPAT_K3S_CHANNELS_URL:-https://update.k3s.io/v1-release/channels}"

# The extension points a line has. A line overrides a flag in its block as it ages.
DEFAULT_SKIP='{
  "shell-api-tests": false,
  "tab-resource-detail-page": false,
  "table-hook": false,
  "about-top": false,
  "cluster-create-rke2": false,
  "resource-detail-legacy": true,
  "row-name-assert": false
}'

TMP_DIR=$(mktemp -d)
trap 'rm -rf "${TMP_DIR}"' EXIT

fail() {
  jq -r '.[] | "::error::\(.)"' <<< "$1"

  if [ -n "${GITHUB_OUTPUT}" ]; then
    echo "errors=$(jq -c '.' <<< "$1")" >> "${GITHUB_OUTPUT}"
  fi

  exit 1
}

# shellcheck disable=SC2016 # $vars below are jq's, not the shell's
if ! RELEASE_LINES=$(jq -c --arg floor "${FLOOR}" --arg chartBase "${CHART_BASE_URL%/}" --argjson defaultSkip "${DEFAULT_SKIP}" '
  def version: split(".") | map(tonumber);
  def text: type == "string" and length > 0;
  def fields: { "rancher-image": ["tag", "registry"], "helm": ["repo-url"], "kube": ["version"] };

  def problems:
    .compat as $c
    | if $c == null then []
      elif ($c | type) != "object" then ["extension-compat must be an object"]
      else [
        ($c | keys[] | select(. as $k | (fields | has($k)) or $k == "skip" | not) | "extension-compat.\(.) is not a known field"),
        (fields | to_entries[] | .key as $k | .value as $known
          | if $c[$k] == null then empty
            elif ($c[$k] | type) != "object" then "extension-compat.\($k) must be an object"
            else $c[$k] | keys[] | select(. as $f | $known | index($f) | not) | "extension-compat.\($k).\(.) is not a known field"
            end),
        (if ($c.skip == null) or ($c.skip | type) == "object" then empty else "extension-compat.skip must be an object" end)
      ] as $shape
      | if $shape != [] then $shape
        else [
          (if $c["rancher-image"].tag == null or ($c["rancher-image"].tag | text) then empty else "extension-compat.rancher-image.tag must be a non-empty string" end),
          # A release entry made by copying a master block keeps the master image
          (if .branch != "master" and $c["rancher-image"].tag == "head" then "extension-compat.rancher-image.tag is head, which is the image for master" else empty end),
          (if $c["rancher-image"].registry == null or ($c["rancher-image"].registry | type) == "string" then empty else "extension-compat.rancher-image.registry must be a string" end),
          (if $c.helm["repo-url"] == null or ($c.helm["repo-url"] | text) then empty else "extension-compat.helm.repo-url must be a non-empty string" end),
          (if $c.kube.version == null or (($c.kube.version | type) == "string" and ($c.kube.version | test("^v[0-9]+\\.[0-9]+\\.[0-9]+\\+k3s[0-9]+$"))) then empty else "extension-compat.kube.version must be a k3s version, e.g. v1.37.4+k3s1" end),
          (($c.skip // {}) | to_entries[]
            | if (.key as $f | $defaultSkip | has($f) | not) then "extension-compat.skip.\(.key) is not a known skip flag"
              elif (.value | type) != "boolean" then "extension-compat.skip.\(.key) must be true or false"
              else empty end)
        ] end
      end;

  def line:
    .compat as $c
    | {
        branch:   .branch,
        line:     .line,
        tag:      ($c["rancher-image"].tag // (if .branch == "master" then "head" else "v\(.line)-head" end)),
        registry: ($c["rancher-image"].registry // ""),
        helm:     ($c.helm["repo-url"] // "\($chartBase)/release-\(.line)"),
        kubePin:  $c.kube.version,
        skip:     ($defaultSkip + ($c.skip // {}))
      };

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
  | ($all | map(select(.line == null) | "branches-metadata.json \(.branch): milestone.version does not give its line")) as $unknown
  | ($all | map(select(.branch != "master") | .line)) as $branched
  # Mid branch cut, master still names the line just cut. The release branch owns it.
  | ($all | map(select(.branch != "master" or (.line as $l | $branched | index($l) | not)))) as $lines
  | ($lines | map(select(.line != null and (.line | version) >= ($floor | version))) | sort_by(.line | version)) as $selected
  | ($unknown + [$selected[] | .branch as $b | problems[] | "branches-metadata.json \($b): \(.)"]) as $errors
  # An override on a patch-branch entry would otherwise do nothing, silently
  | [
      .branches | to_entries[]
      | select((.key | test("^release-[0-9]+\\.[0-9]+.")) and (.key | test("^release-[0-9]+\\.[0-9]+$") | not) and .value["extension-compat"] != null)
      | "branches-metadata.json \(.key): extension-compat is ignored, only master and release-X.Y entries make rows. Put the override on release-\(.key | capture("^release-(?<l>[0-9]+\\.[0-9]+)").l)"
    ] as $warnings
  # line cannot read a block that failed the checks (false, [])
  | { errors: $errors, warnings: $warnings, lines: (if $errors == [] then [$selected[] | line] else [] end) }
' "${BASE_DIR}/branches-metadata.json"); then
  fail '["Could not read the release lines from branches-metadata.json"]'
fi

jq -r '.warnings[] | "::warning::\(.)"' <<< "${RELEASE_LINES}"

if [ "$(jq '.errors | length' <<< "${RELEASE_LINES}")" -gt 0 ]; then
  fail "$(jq -c '.errors' <<< "${RELEASE_LINES}")"
fi

# From here a problem belongs to one line: that line is dropped and the others still run.
#
# The Rancher chart's kubeVersion, per branch. The line's chart channel holds one rancher entry, the
# head build. The index is read with awk so nothing beyond curl and jq is needed.
LINE_ERRORS='{}'
CHART_KUBE='{}'

while IFS=$'\t' read -r BRANCH HELM; do
  [ -z "${BRANCH}" ] && continue

  INDEX_URL="${HELM%/}/index.yaml"

  if ! curl -fsSL --retry 3 --retry-delay 2 --max-time 30 -o "${TMP_DIR}/index.yaml" "${INDEX_URL}" 2> "${TMP_DIR}/curl.err"; then
    LINE_ERRORS=$(jq -c --arg b "${BRANCH}" --arg e "${BRANCH}: could not fetch the Rancher chart index ${INDEX_URL} ($(tr '\n' ' ' < "${TMP_DIR}/curl.err" | sed 's/ *$//')). If the line's chart channel isn't published yet, set extension-compat.helm.repo-url in branches-metadata.json" '. + { ($b): $e }' <<< "${LINE_ERRORS}")
    continue
  fi

  KUBE_VERSIONS=$(awk '
    /^entries:/ { inEntries = 1; next }
    inEntries && /^[^ ]/ { inEntries = 0 }
    inEntries && /^  [^ -]/ { chart = $1; sub(/:$/, "", chart); next }
    inEntries && chart == "rancher" && /^  (- |  )kubeVersion:/ {
      value = $0
      sub(/^  (- |  )kubeVersion:[ ]*/, "", value)
      gsub(/^["\047]|["\047][ ]*$/, "", value)
      print value
    }
  ' "${TMP_DIR}/index.yaml" | sort -u)

  if [ -z "${KUBE_VERSIONS}" ]; then
    LINE_ERRORS=$(jq -c --arg b "${BRANCH}" --arg e "${BRANCH}: the Rancher chart index ${INDEX_URL} has no kubeVersion for the rancher chart" '. + { ($b): $e }' <<< "${LINE_ERRORS}")
  elif [ "$(wc -l <<< "${KUBE_VERSIONS}")" -gt 1 ]; then
    LINE_ERRORS=$(jq -c --arg b "${BRANCH}" --arg e "${BRANCH}: the Rancher chart index ${INDEX_URL} lists more than one kubeVersion ($(tr '\n' ',' <<< "${KUBE_VERSIONS}" | sed 's/,$//; s/,/, /g'))" '. + { ($b): $e }' <<< "${LINE_ERRORS}")
  else
    CHART_KUBE=$(jq -c --arg b "${BRANCH}" --arg k "${KUBE_VERSIONS}" '. + { ($b): $k }' <<< "${CHART_KUBE}")
  fi
done < <(jq -r '.lines[] | [.branch, .helm] | @tsv' <<< "${RELEASE_LINES}")

# Only fetched when a line derives its k3s. Unreadable, it drops only those lines.
CHANNELS='{"data": []}'
CHANNELS_ERROR=""

if [ "$(jq '[.lines[] | select(.kubePin == null)] | length' <<< "${RELEASE_LINES}")" -gt 0 ]; then
  if ! curl -fsSL --retry 3 --retry-delay 2 --max-time 30 -o "${TMP_DIR}/channels.json" "${K3S_CHANNELS_URL}" 2> "${TMP_DIR}/curl.err" \
    || ! jq -e '.data | type == "array"' "${TMP_DIR}/channels.json" &>/dev/null; then
    CHANNELS_ERROR="could not read the k3s channel list ${K3S_CHANNELS_URL} ($(tr '\n' ' ' < "${TMP_DIR}/curl.err" | sed 's/ *$//')). Set extension-compat.kube.version in branches-metadata.json to run without it"
  else
    CHANNELS=$(jq -c '.' "${TMP_DIR}/channels.json")
  fi
fi

# shellcheck disable=SC2016 # $vars below are jq's, not the shell's
if ! RESULT=$(jq -c -n --argjson lines "${RELEASE_LINES}" --argjson chartKube "${CHART_KUBE}" --argjson lineErrors "${LINE_ERRORS}" --argjson channels "${CHANNELS}" --arg channelsError "${CHANNELS_ERROR}" '
  def semver: capture("^v?(?<a>[0-9]+)\\.(?<b>[0-9]+)\\.(?<c>[0-9]+)") | [.a, .b, .c] | map(tonumber);

  # A Helm kubeVersion as a list of comparators, all of which must hold, or null when it uses
  # anything else (||, ~, ^, wildcards). "-0" is Helm for "pre-releases count", compared as x.y.z.
  def comparators:
    gsub(","; " ") | gsub("(?<op><=|>=|<|>|=)\\s+"; "\(.op)") | [splits("\\s+") | select(length > 0)]
    | map([capture("^(?<op><=|>=|<|>|=)?v?(?<v>[0-9]+(\\.[0-9]+){0,2})(-[0-9A-Za-z.-]+)?$")] | if length == 1 then .[0] else error("unreadable") end)
    | if length == 0 then null
      else map({ op: (.op // "="), v: (.v | split(".") | map(tonumber) | . + [0, 0] | .[0:3]) })
      end;
  def comparators_or_null: try comparators catch null;

  def allows($cmp; $v):
    all($cmp[];
      if .op == "<" then $v < .v
      elif .op == "<=" then $v <= .v
      elif .op == ">" then $v > .v
      elif .op == ">=" then $v >= .v
      else $v == .v end);

  [
    $channels.data[]
    | objects
    | select((.name | type) == "string" and (.name | test("^v[0-9]+\\.[0-9]+$")) and (.latest | type) == "string")
    | select(.latest | test("^v[0-9]+\\.[0-9]+\\.[0-9]+\\+k3s[0-9]+$"))
    | { name, latest, v: (.latest | semver) }
  ] as $minors

  | [
      $lines.lines[]
      | . as $l
      | $chartKube[$l.branch] as $range
      | ($range | comparators_or_null) as $cmp
      | if $lineErrors[$l.branch] != null then { error: $lineErrors[$l.branch] }
        elif $cmp == null then { error: "\($l.branch): could not read the Rancher chart kubeVersion \u0027\($range)\u0027 (\($l.helm)/index.yaml)" }
        elif $l.kubePin != null then
          if allows($cmp; $l.kubePin | semver) then $l + { kube: $l.kubePin, source: "pinned in branches-metadata.json, the chart allows \u0027\($range)\u0027" }
          else { error: "branches-metadata.json \($l.branch): extension-compat.kube.version \($l.kubePin) is outside the Rancher chart kubeVersion \u0027\($range)\u0027 (\($l.helm))" }
          end
        elif $channelsError != "" then { error: "\($l.branch): \($channelsError)" }
        else
          ([$minors[] | select(allows($cmp; .v))] | max_by(.v)) as $pick
          | if $pick == null then { error: "\($l.branch): no k3s minor channel in \u0027\($range)\u0027, the Rancher chart kubeVersion (\($l.helm))" }
            else $l + { kube: $pick.latest, source: "newest k3s channel \($pick.name) the chart allows, \u0027\($range)\u0027" }
            end
        end
      | . + { line: $l.line }
    ] as $resolved

  | {
      errors:  [$resolved[] | .error // empty],
      dropped: [$resolved[] | select(.error != null) | .line],
      log:    [$resolved[] | select(.error == null) | "\(.line): k3s \(.kube), \(.source)"],
      rows:   [
        $resolved[] | select(.error == null)
        | {
            rancher_version:  .tag,
            rancher_registry: .registry,
            kube_version:     .kube,
            helm_repo:        .helm,
            version_label:    .line
          } + (.skip | to_entries | map({ key: "skip_\(.key | gsub("-"; "_"))", value: (.value | tostring) }) | from_entries)
      ]
    }
'); then
  fail '["Could not resolve the release lines from the Rancher chart kubeVersion and the k3s channel list. See the jq error above"]'
fi

jq -r '.log[]' <<< "${RESULT}"

MATRIX=$(jq -c '.rows' <<< "${RESULT}")
LABELS=$(jq -c '[.rows[].version_label]' <<< "${RESULT}")
ERRORS=$(jq -c '.errors' <<< "${RESULT}")
DROPPED=$(jq -c '.dropped' <<< "${RESULT}")

if [ "${ERRORS}" != "[]" ]; then
  # The lines that resolved still run. The workflow fails the run on errors.
  jq -r '.[] | "::error::\(.)"' <<< "${ERRORS}"
  echo "Dropped release lines: $(jq -r 'join(", ")' <<< "${DROPPED}")"
elif [ "${MATRIX}" = "[]" ]; then
  echo "No supported release line from ${FLOOR} on, so the matrix has no release-line rows"
fi

echo "matrix=${MATRIX}"
echo "labels=${LABELS}"

if [ -n "${GITHUB_OUTPUT}" ]; then
  {
    echo "matrix=${MATRIX}"

    if [ "${ERRORS}" != "[]" ]; then
      echo "errors=${ERRORS}"
      echo "dropped=${DROPPED}"
    fi
  } >> "${GITHUB_OUTPUT}"
fi
