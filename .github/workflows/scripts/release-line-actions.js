#!/usr/bin/env node
/* eslint-disable no-console */

// Works out what a change to branches-metadata.json obliges the rest of the repo to do.
//
// Editing branches-metadata.json is a manual step, tied to the team's release process — a human
// appends the new release line and rolls master's milestone. Everything that *follows* from that
// edit is mechanical, and this is the part that says what it is. The workflow around it turns
// each action into a pull request; nothing here writes anything.
//
// Two moments are detected:
//
//   cut  a release-2.x entry that was not there before. The line has been branched, and because
//        a release branch is created already stable, that same moment is its GA.
//   eol  a line whose `eol` flipped to true. Its npm versions get a deprecation notice.
//
// Usage:
//   release-line-actions.js <before.json> <after.json>     print the plan as JSON
//
// Exits 0 with `{"cut":null,"eol":[]}` when the change has no consequences, so the caller can
// act on the plan being empty rather than on an exit code.

const fs = require('fs');
// The same shifts that perform the roll, so the plan describes what will actually happen
const { shiftShellRange, shiftRancherRange } = require('./apply-release-line-changes');

// '2.16' -> 216. The Shell major carries the Rancher version with the dot removed.
function majorForLine(line) {
  const match = String(line).match(/^2\.(\d+)$/);

  return match ? `2${ match[1] }` : null;
}

// 'release-2.16' -> '2.16'
function lineForBranch(branch) {
  const match = String(branch).match(/^release-(2\.\d+)$/);

  return match ? match[1] : null;
}

// 'v2.17.0' -> '2.17'
function lineForMilestone(milestone) {
  const match = String(milestone).match(/^v?(\d+\.\d+)/);

  return match ? match[1] : null;
}

// Rancher 2.17 is the first line versioned under this scheme. 2.16 and everything before it ship
// a 3.x Shell, are not retrofitted, and share their npm versions with each other — so there is no
// range that names one of them alone and nothing about them can safely be deprecated. This is a
// floor, not a preference: no amount of metadata can opt an older line in.
const SCHEME_FROM_MINOR = 17;

// A line is on the new versioning scheme when it is 2.17 or later *and* its Shell range starts at
// that line's own 2NN major. The second half catches a line that has been given a block it does
// not match, which would otherwise deprecate the wrong versions.
function isSchemeLine(line, branch) {
  const major = majorForLine(line);
  const minor = Number(String(line).split('.')[1]);
  const lowerBound = String(branch?.shell?.supportedShell || '').match(/(\d+)\.\d+\.\d+/)?.[1];

  return Boolean(major) && minor >= SCHEME_FROM_MINOR && lowerBound === major;
}

/**
 * The branch cut, if one happened.
 *
 * A cut is a `release-2.x` key that is present now and was not before. What follows from it is
 * fixed: the new branch un-rcs to its own stable version, and master moves on to the next line's
 * first release candidate. Master's new line is read from the milestone the same edit rolled.
 */
function detectCut(before, after) {
  const added = Object.keys(after.branches || {})
    .filter((name) => lineForBranch(name))
    .filter((name) => !(before.branches || {})[name]);

  if (!added.length) {
    return null;
  }

  if (added.length > 1) {
    throw new Error(`more than one release branch was added at once (${ added.join(', ') }); a cut adds exactly one`);
  }

  const branchName = added[0];
  const line = lineForBranch(branchName);
  const major = majorForLine(line);

  if (!major) {
    throw new Error(`"${ branchName }" does not name a release line this scheme can version`);
  }

  const masterLine = lineForMilestone(after.branches?.master?.milestone?.version);
  const masterMajor = majorForLine(masterLine);

  if (!masterMajor) {
    throw new Error(`master's milestone is "${ after.branches?.master?.milestone?.version }", which names no release line. Roll it in the same change as the new entry.`);
  }

  if (masterLine === line) {
    throw new Error(`master's milestone still claims ${ masterLine }, the line just branched. Roll it to the next line in the same change, or /backport resolves to two branches.`);
  }

  return {
    line,
    branch:        branchName,
    // The release branch is cut already stable — the release candidates happened on master
    releaseBranch: { shellVersion: `${ major }.0.0`, creatorsVersion: `${ major }.0.0` },
    master:        {
      line:            masterLine,
      shellVersion:    `${ masterMajor }.0.0-rc.1`,
      creatorsVersion: `${ masterMajor }.0.0-rc.1`,
      // What rolling master's shell block will do to it. Carried in the plan so the pull
      // request body can state it, because it is the one change in that pull request a
      // reviewer has to think about rather than just scan.
      shellBlock:      rolledShellBlock(after.branches?.master?.shell, masterLine)
    }
  };
}

/**
 * The master `shell` block before and after the roll, or null when there is nothing to say —
 * no block, a pre-scheme one, or one already describing the target line.
 */
function rolledShellBlock(shell, toLine) {
  const fromMinor = String(shell?.supportedShell).match(/^\D*2(\d{2,})\./)?.[1];
  const toMinor = toLine.split('.')[1];

  if (!fromMinor || fromMinor === toMinor) {
    return null;
  }

  const delta = Number(toMinor) - Number(fromMinor);

  return {
    from: { ...shell },
    to:   {
      ...shell,
      supportedShell:   shiftShellRange(shell.supportedShell, delta),
      ...shell.supportedRancher ? { supportedRancher: shiftRancherRange(shell.supportedRancher, delta) } : {}
    }
  };
}

/**
 * Whether a branch entry is marked end of life. The flag lives on the milestone, because it is
 * the milestone that reaches end of life rather than the branch.
 */
function isEol(branch) {
  return branch?.milestone?.eol === true;
}

/**
 * Lines whose `eol` flipped to true, and which are on the new scheme so that a deprecation can
 * name a version range belonging to that line alone.
 *
 * npm deprecate takes a range, not a dist-tag — you cannot deprecate `rancher-2.13`.
 */
function detectEol(before, after) {
  const retired = [];

  for (const [name, branch] of Object.entries(after.branches || {})) {
    const line = lineForBranch(name);

    if (!line || !isEol(branch)) {
      continue;
    }

    const wasEol = isEol((before.branches || {})[name]);

    if (wasEol) {
      continue;
    }

    if (!isSchemeLine(line, branch)) {
      retired.push({
        line,
        branch:  name,
        skipped: `not on the release-line versioning scheme (it starts at 2.${ SCHEME_FROM_MINOR }), so no npm range names this line alone`
      });
      continue;
    }

    retired.push({
      line, branch: name, deprecateRange: `${ majorForLine(line) }.x`
    });
  }

  return retired;
}

function plan(before, after) {
  return { cut: detectCut(before, after), eol: detectEol(before, after) };
}

module.exports = {
  SCHEME_FROM_MINOR, majorForLine, lineForBranch, lineForMilestone, isSchemeLine, detectCut, detectEol, plan
};

if (require.main === module) {
  const [beforePath, afterPath] = process.argv.slice(2);

  if (!beforePath || !afterPath) {
    console.error('Usage: release-line-actions.js <before.json> <after.json>');
    process.exit(1);
  }

  try {
    const result = plan(
      JSON.parse(fs.readFileSync(beforePath, 'utf8')),
      JSON.parse(fs.readFileSync(afterPath, 'utf8'))
    );

    console.log(JSON.stringify(result, null, 2));
  } catch (e) {
    console.error(`release-line-actions: ${ e.message }`);
    process.exit(1);
  }
}

/* eslint-enable no-console */
