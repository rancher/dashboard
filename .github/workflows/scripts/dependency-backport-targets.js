#!/usr/bin/env node

/**
 * Lists the release branches that should receive automatic dependency backports.
 *
 * A branch is a target when it is a `release-X.Y` branch in branches-metadata.json at or after
 * the first backport branch and isn't EOL. Branches added for future releases become targets
 * automatically.
 *
 * Usage: dependency-backport-targets.js <path to branches-metadata.json> <first backport branch>
 * Prints one tab separated line per target: `<branch>\t<milestone>\t<codeFreeze>`
 */

const fs = require('fs');

const RELEASE_BRANCH = /^release-(\d+)\.(\d+)$/;

function parseReleaseBranch(branch) {
  const match = RELEASE_BRANCH.exec(branch || '');

  return match ? [parseInt(match[1], 10), parseInt(match[2], 10)] : null;
}

function getBackportTargets(metadata, firstBranch) {
  const first = parseReleaseBranch(firstBranch);

  if (!first) {
    throw new Error(`First backport branch '${ firstBranch }' is not a release-X.Y branch`);
  }

  return Object.entries(metadata?.branches || {})
    .map(([branch, config]) => ({
      branch, version: parseReleaseBranch(branch), config
    }))
    .filter(({ version, config }) => version && config?.milestone?.version && !config.milestone.eol && (version[0] - first[0] || version[1] - first[1]) >= 0)
    .sort((a, b) => a.version[0] - b.version[0] || a.version[1] - b.version[1])
    .map(({ branch, config }) => ({
      branch,
      milestone:  config.milestone.version,
      codeFreeze: !!config.milestone.codeFreeze,
    }));
}

if (require.main === module) {
  const [metadataPath, firstBranch] = process.argv.slice(2);
  const metadata = JSON.parse(fs.readFileSync(metadataPath, 'utf8'));

  getBackportTargets(metadata, firstBranch).forEach(({ branch, milestone, codeFreeze }) => {
    console.log(`${ branch }\t${ milestone }\t${ codeFreeze }`);
  });
}

module.exports = { parseReleaseBranch, getBackportTargets };
