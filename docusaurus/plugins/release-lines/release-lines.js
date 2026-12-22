// Turns branches-metadata.json into the release line table on the versioning page.
//
// The rules are the ones publishing already applies, so the page cannot describe a line
// differently from how it is published. The line, scheme and tag rules are required from the
// code that publishes; the GA rule is bash, so it is mirrored here:
// - the GA line is the highest `release-2.N` not marked end of life, by number rather than by
//   position in the file (`is_ga_line` in shell/scripts/publish-shell.sh)
// - master's line comes from its milestone
// - a 2NN Shell publishes under `rancher-2.N`, master's release candidates under
//   `latest-pre-release`, and the GA line also owns `latest` (creators/extension/release-line.js)

const {
  lineForBranch, lineForMilestone, isSchemeLine, majorForLine
} = require('../../../.github/workflows/scripts/release-line-actions');
const { releaseLineTag } = require('../../../creators/extension/release-line');

const STATUS = {
  DEVELOPMENT: 'development',
  GA:          'ga',
  SUPPORTED:   'supported',
  EOL:         'eol',
};

function minorOf(line) {
  return Number(line.split('.')[1]);
}

/**
 * The release lines in branches-metadata.json, newest first.
 *
 * @param {object} metadata the parsed branches-metadata.json
 * @returns {Array<{ line: string, branch: string, status: string, supportedShell: string | null, supportedRancher: string | null, distTags: string[] }>}
 * @throws when a line that is not end of life has no `shell.supportedShell` or `shell.supportedRancher`,
 * so a page that would publish a gap fails the docs build instead
 */
function releaseLines(metadata) {
  const branches = metadata?.branches;

  if (!branches || typeof branches !== 'object') {
    throw new Error('branches-metadata.json has no "branches" object');
  }

  const rows = [];

  for (const [branch, entry] of Object.entries(branches)) {
    let line;

    if (branch === 'master') {
      line = lineForMilestone(entry.milestone?.version);

      if (!majorForLine(line)) {
        throw new Error(`branches-metadata.json: master's milestone.version "${ entry.milestone?.version }" names no Rancher line`);
      }
    } else {
      // Only line branches count: the repo also carries patch branches such as release-2.7.11
      line = lineForBranch(branch);

      if (!line) {
        continue;
      }
    }

    const eol = entry.milestone?.eol === true;
    const supportedShell = entry.shell?.supportedShell || null;
    const supportedRancher = entry.shell?.supportedRancher || null;

    if (!eol && (!supportedShell || !supportedRancher)) {
      throw new Error(`branches-metadata.json: ${ branch } is not end of life but has no shell.supportedShell and shell.supportedRancher`);
    }

    // The tag a version of the line is published under: master's release candidates, or a release
    // branch's stable versions. Lines from before 2.17 carry their real 3.x range, aren't on the
    // scheme, and have no line tag of their own.
    const distTags = [];

    if (branch === 'master') {
      distTags.push(releaseLineTag(`${ majorForLine(line) }.0.0-rc.1`, false));
    } else if (!eol && isSchemeLine(line, entry)) {
      distTags.push(releaseLineTag(`${ majorForLine(line) }.0.0`));
    }

    rows.push({
      line,
      branch,
      status: branch === 'master' ? STATUS.DEVELOPMENT : (eol ? STATUS.EOL : STATUS.SUPPORTED),
      supportedShell,
      supportedRancher,
      distTags
    });
  }

  rows.sort((a, b) => minorOf(b.line) - minorOf(a.line));

  const ga = rows.find((row) => row.status === STATUS.SUPPORTED);

  if (ga) {
    ga.status = STATUS.GA;
    ga.distTags.push('latest');
  }

  return rows;
}

module.exports = { STATUS, releaseLines };
