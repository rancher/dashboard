// The Rancher release line a Shell or creators version belongs to, and the npm dist-tag it
// carries. From Rancher 2.17 the package major is the Rancher minor with the dot removed —
// 217.0.1 is for Rancher 2.17 — so both are derivable from the version alone, with no lookup.
//
// This lives inside the published creators package because `init` and `update/init` both need
// it when an author scaffolds, long after the tarball left this repo. Two further copies of the
// same rule exist outside it and cannot share this one: shell/scripts/release-line.sh is bash,
// and shellRancherLine() in shell/vite.config.mjs belongs to the Shell build. Keep all three in
// step — if they disagree, a creators build looks for a Shell under a tag nothing ever wrote.

// 217.0.1 -> '2.17'. Null for anything that does not name a release line.
function releaseLine(version) {
  const match = String(version).match(/^2(\d{2,})\./);

  return match ? `2.${ match[1] }` : null;
}

// The npm dist-tag a version publishes under. Null for a pre-scheme version, which has no line.
//
//   releaseLineTag('217.0.1')                -> 'rancher-2.17'
//   releaseLineTag('217.0.0-rc.1', false)    -> 'latest-pre-release'        (from master)
//   releaseLineTag('217.1.0-rc.1', true)     -> 'rancher-2.17-pre-release'  (from release-2.17)
//
// A pre-release needs `lineIsCut` because the version alone cannot say where it came from:
// master building 2.17 and a cut release-2.17 both produce 2NN.x.y-rc, and they must not share
// a tag or one line's release candidate overwrites the other's.
//
// Mirrors npm_dist_tag in shell/scripts/release-line.sh; the two have to agree or a creators
// build will look for a Shell under a tag that was never written. This copy exists so the
// publish can bake its own tag into the tarball — an extension author has no repository to ask.
function releaseLineTag(version, lineIsCut = false) {
  const line = releaseLine(version);

  if (!line) {
    return null;
  }

  if (!String(version).includes('-')) {
    return `rancher-${ line }`;
  }

  return lineIsCut ? `rancher-${ line }-pre-release` : 'latest-pre-release';
}

module.exports = { releaseLine, releaseLineTag };
