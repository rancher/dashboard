// Turns branches-metadata.json into the release line table on the versioning page.
//
// The rules are the ones publishing already applies, so the page cannot describe a line
// differently from how it is published:
// - the GA line is the highest `release-2.N` not marked end of life, by number rather than by
//   position in the file (`is_ga_line` in shell/scripts/publish-shell.sh)
// - master's line comes from its milestone
// - a 2NN Shell publishes under `rancher-2.N`, master's release candidates under
//   `latest-pre-release`, and the GA line also owns `latest` (creators/extension/release-line.js)

const STATUS = {
  DEVELOPMENT: 'development',
  GA:          'ga',
  SUPPORTED:   'supported',
  EOL:         'eol',
};

// Only line branches count: the repo also carries patch branches such as release-2.7.11
const LINE_BRANCH = /^release-(2\.(\d+))$/;

// 'v2.17.0' -> '2.17'
function milestoneLine(milestone) {
  const match = String(milestone?.version || '').match(/^v?(2\.\d+)\./);

  return match ? match[1] : null;
}

function minorOf(line) {
  return Number(line.split('.')[1]);
}

// Whether a Shell range belongs to the release-line scheme, i.e. its lower bound is the 2NN
// major of the line it is for. Lines from before 2.17 carry their real 3.x range and have no
// line tag of their own.
function isLineShell(supportedShell, line) {
  const lowerMajor = String(supportedShell).match(/(\d+)\.\d+\.\d+/)?.[1];

  return lowerMajor === `2${ line.split('.')[1] }`;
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
      line = milestoneLine(entry.milestone);

      if (!line) {
        throw new Error(`branches-metadata.json: master's milestone.version "${ entry.milestone?.version }" names no Rancher line`);
      }
    } else {
      line = branch.match(LINE_BRANCH)?.[1];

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

    rows.push({
      line,
      branch,
      status:   branch === 'master' ? STATUS.DEVELOPMENT : (eol ? STATUS.EOL : STATUS.SUPPORTED),
      supportedShell,
      supportedRancher,
      distTags: []
    });
  }

  rows.sort((a, b) => minorOf(b.line) - minorOf(a.line));

  const ga = rows.find((row) => row.status === STATUS.SUPPORTED);

  if (ga) {
    ga.status = STATUS.GA;
  }

  for (const row of rows) {
    if (row.status === STATUS.DEVELOPMENT) {
      row.distTags.push('latest-pre-release');
    } else if (row.status !== STATUS.EOL && isLineShell(row.supportedShell, row.line)) {
      row.distTags.push(`rancher-${ row.line }`);
    }

    if (row.status === STATUS.GA) {
      row.distTags.push('latest');
    }
  }

  return rows;
}

module.exports = { STATUS, releaseLines };
