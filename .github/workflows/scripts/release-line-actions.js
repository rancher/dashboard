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
//   cut  a release-2.x entry appearing, or master's milestone rolling off a line whose entry is
//        already there. The line has been branched, and because a release branch is created
//        already stable, that same moment is its GA. Both halves of the edit are recognised
//        separately so that a cut split across two changes is still picked up.
//   eol  a line whose `eol` flipped to true. Every safeguard for deprecating its npm versions is
//        checked and the command is printed for a person to run — nothing here writes to npm.
//
// Usage:
//   release-line-actions.js <before.json> <after.json>     print the plan as JSON
//
// Exits 0 with `{"cut":null,"eol":[]}` when the change has no consequences, so the caller can
// act on the plan being empty rather than on an exit code.

const fs = require('fs');
// The same roll that gets applied, so the plan describes what will actually happen
const { rolledShellBlock } = require('./apply-release-line-changes');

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
 * The release branch a cut is preparing, or null when this edit is not a cut.
 *
 * A cut is meant to be one edit: the `release-2.x` entry appears and master's milestone rolls on
 * together. That is the first case below.
 *
 * It can also arrive in two, because the entry can merge without the roll — the run on that
 * change refuses, but it has merged by then, and on the next edit the entry is no longer new.
 * The second case picks that up: master's milestone moving off a line whose entry already exists
 * is the roll catching up, and is the same cut. Without it the only way back is a hand-run with
 * `before_ref`, which nobody would know to do.
 *
 * The two cannot both match: the first needs the entry to be new, the second needs it to have
 * been there before.
 */
function cutBranch(before, after, previousMasterLine, masterLine) {
  const added = Object.keys(after.branches || {})
    .filter((name) => lineForBranch(name))
    .filter((name) => !(before.branches || {})[name]);

  if (added.length > 1) {
    throw new Error(`more than one release branch was added at once (${ added.join(', ') }); a cut adds exactly one`);
  }

  if (added.length) {
    return added[0];
  }

  const rolledOff = `release-${ previousMasterLine }`;

  if (previousMasterLine && masterLine !== previousMasterLine && (before.branches || {})[rolledOff]) {
    return rolledOff;
  }

  return null;
}

/**
 * The branch cut, if one happened.
 *
 * What follows from it is fixed: the new branch un-rcs to its own stable version, and master
 * moves on to the next line's first release candidate. Master's new line is read from the
 * milestone, and the line being cut is the one master was building before.
 */
function detectCut(before, after) {
  // The line master was building before this edit. A cut branches the line master is on and no
  // other, which is what tells a cut apart from an older entry being added back — for a hotfix,
  // or after being removed by mistake. Without this, re-adding "release-2.15" plans a cut of it
  // and the release pull request sets that branch's Shell to 215.0.0, when 2.15 ships a 3.x one.
  const previousMasterLine = lineForMilestone(before.branches?.master?.milestone?.version);
  const masterLine = lineForMilestone(after.branches?.master?.milestone?.version);
  const branchName = cutBranch(before, after, previousMasterLine, masterLine);

  if (!branchName) {
    return null;
  }

  const line = lineForBranch(branchName);
  const major = majorForLine(line);

  if (!major) {
    throw new Error(`"${ branchName }" does not name a release line this scheme can version`);
  }

  const masterMajor = majorForLine(masterLine);

  if (!masterMajor) {
    throw new Error(`master's milestone is "${ after.branches?.master?.milestone?.version }", which names no release line. Roll it in the same change as the new entry.`);
  }

  if (masterLine === line) {
    throw new Error(`master's milestone still claims ${ masterLine }, the line just branched. Roll it to the next line in the same change, or /backport resolves to two branches. If this has already merged, rolling the milestone in a later change is picked up as the same cut, so the fix is that roll rather than a re-run.`);
  }

  if (previousMasterLine && previousMasterLine !== line) {
    throw new Error(`"${ branchName }" was added, but master was building ${ previousMasterLine }. A cut branches the line master is on, so this is not one — re-adding an existing line's entry is not a branch cut.`);
  }

  // The new entry has to carry the `shell` block for its own line. The creators generator
  // resolves a line through that block, so without it the Shell publish succeeds and the
  // creators publish fails, leaving the line half published. Refused here rather than found out
  // at the publish, where the first half has already reached npm.
  if (!isSchemeLine(line, after.branches[branchName])) {
    throw new Error(`"${ branchName }" needs to be 2.${ SCHEME_FROM_MINOR } or later and carry a shell block whose supportedShell starts at ${ major }.0.0. Without it the creators publish for ${ line } fails after Shell has already published.`);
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
