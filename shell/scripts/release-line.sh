#!/usr/bin/env bash

# Release line helpers shared by the Shell/creators publish path.
#
# From Rancher 2.17 the package major encodes the Rancher line it belongs to: 217.0.1 is for
# Rancher 2.17. That makes the npm dist-tag derivable from the version alone, which is only
# safe because .github/workflows/scripts/check-package-tag-version.sh enforces that the
# version and the branch it is published from agree.
#
# Mirrors shellRancherLine() in shell/config/shell-version.js; keep the two in step.

# 217.0.1 -> 2.17. Empty for anything that does not name a release line.
release_line_from_version() {
  local version="$1"

  if [[ $version =~ ^2([0-9]{2,})\. ]]; then
    echo "2.${BASH_REMATCH[1]}"
  fi
}

# 217.0.1 -> rancher-2.17, 217.0.1-rc.1 -> latest-pre-release.
#
# Pre-releases all share one tag rather than carrying a line of their own. Only master publishes
# a pre-release — check-package-tag-version.sh refuses a stable version from master and a
# pre-release from a release branch — and master is always the next line in development, so a
# per-line pre-release tag would carry no information that `latest-pre-release` does not.
#
# `latest` is not returned for a release line. A publish from the GA line points `latest` at
# itself afterwards, on top of the line tag, so that a line which stops being GA keeps a line tag
# that is current rather than frozen at its first release.
#
# Versions from before the scheme, and the throwaway versions used when publishing to a local
# registry in tests, keep the global labels. Publishing one of those to the public registry is
# refused by publish-shell.sh rather than silently landing on `latest`.
npm_dist_tag() {
  local version="$1"
  local line

  line=$(release_line_from_version "$version")

  if [[ $version == *"-"* ]]; then
    if [ -n "$line" ]; then
      echo "latest-pre-release"
    else
      echo "pre-release"
    fi

    return
  fi

  if [ -n "$line" ]; then
    echo "rancher-${line}"
  else
    echo "latest"
  fi
}

# Allow the helpers to be exercised directly, e.g. `release-line.sh npm_dist_tag 217.0.1`
if [ "${BASH_SOURCE[0]}" == "${0}" ]; then
  "$@"
fi
