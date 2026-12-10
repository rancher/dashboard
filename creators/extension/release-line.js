// The Rancher release line a Shell or creators version belongs to, and the npm dist-tag it
// carries. From Rancher 2.17 the package major is the Rancher minor with the dot removed —
// 217.0.1 is for Rancher 2.17 — so both are derivable from the version alone, with no lookup.
//
// This lives inside the published creators package because `init` and `update/init` both need
// it when an author scaffolds, long after the tarball left this repo. Two further copies of the
// same rule exist outside it and cannot share this one: shell/scripts/release-line.sh is bash,
// and shellRancherLine() in shell/vue.config.js belongs to the Shell build. Keep all three in
// step — if they disagree, a creators build looks for a Shell under a tag nothing ever wrote.

// 217.0.1 -> '2.17'. Null for anything that does not name a release line.
function releaseLine(version) {
  const match = String(version).match(/^2(\d{2,})\./);

  return match ? `2.${ match[1] }` : null;
}

// 217.0.1 -> 'rancher-2.17', 217.0.1-rc.1 -> 'latest-pre-release'. Null for a pre-scheme version.
//
// Pre-releases all share one tag rather than carrying a line of their own, because only master
// publishes them and master is always the next line in development.
function releaseLineTag(version) {
  const line = releaseLine(version);

  if (!line) {
    return null;
  }

  return String(version).includes('-') ? 'latest-pre-release' : `rancher-${ line }`;
}

module.exports = { releaseLine, releaseLineTag };
