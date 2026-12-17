#!/usr/bin/env bash

# Release line helpers shared by the Shell/creators publish path.
#
# From Rancher 2.17 the package major encodes the Rancher line it belongs to: 217.0.1 is for
# Rancher 2.17. That makes the npm dist-tag derivable from the version alone, which is only
# safe because .github/workflows/scripts/check-package-tag-version.sh enforces that the
# version and the branch it is published from agree.
#
# Mirrors shellRancherLine() in shell/vite.config.mjs; keep the two in step.

# 217.0.1 -> 2.17. Empty for anything that does not name a release line.
release_line_from_version() {
  local version="$1"

  if [[ $version =~ ^2([0-9]{2,})\. ]]; then
    echo "2.${BASH_REMATCH[1]}"
  fi
}

# The npm dist-tag a version publishes under.
#
#   npm_dist_tag 217.0.1                 -> rancher-2.17
#   npm_dist_tag 217.0.0-rc.1 false      -> latest-pre-release        (from master, pre-cut)
#   npm_dist_tag 217.1.0-rc.1 true       -> rancher-2.17-pre-release  (from release-2.17)
#
# A pre-release needs the second argument because the version alone cannot say where it came
# from: master building 2.17 and a cut release-2.17 both produce 2NN.x.y-rc. They must not share
# a tag — after the cut, master publishes 218 pre-releases while the branch publishes 217 ones,
# and one shared tag would flip between lines and go backwards, which is the overwrite #19907
# exists to remove.
#
# Whether the line has been cut is the discriminator because it is already the one the gate
# enforces: check-package-tag-version.sh refuses a pre-release from master once the line's
# branch exists, and a release branch cannot publish before it exists. So exactly one side can
# produce a given 2NN pre-release at any time, and passing the same signal the gate reads means
# the tag and the gate cannot disagree.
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
  local line_is_cut="$2"
  local line

  line=$(release_line_from_version "$version")

  if [[ $version == *"-"* ]]; then
    if [ -z "$line" ]; then
      echo "pre-release"
    elif [ "$line_is_cut" == "true" ]; then
      echo "rancher-${line}-pre-release"
    else
      echo "latest-pre-release"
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
