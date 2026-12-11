#!/usr/bin/env node
/* eslint-disable no-console */

// Applies one side of a branch cut to the checkout it is run in. The plan comes from
// release-line-actions.js; this only writes files, and the workflow around it turns the result
// into a pull request. Nothing here commits, pushes or publishes.
//
// Usage:
//   apply-release-line-changes.js release-branch <plan.json>
//   apply-release-line-changes.js master         <plan.json>
//
// Prints one line per file changed, so the workflow can put it in the PR body. A side that would
// change nothing prints nothing and still succeeds: the branch is already in the state the plan
// wants, and the workflow skips opening a pull request for it. That is what makes a re-run safe.

const fs = require('fs');
const path = require('path');

// The checkout to edit. Overridable so the tests can point it at a fixture rather than having
// to run against a clone of the repo.
const BASE_DIR = process.env.RELEASE_LINE_BASE_DIR || path.resolve(__dirname, '../../..');

// `uses: rancher/dashboard/.github/workflows/<name>.yml@<ref>`, with an optional trailing comment
const REUSABLE_WORKFLOW = /(uses:\s*rancher\/dashboard\/\.github\/workflows\/\S+?@)(\S+)([^\S\n]*#[^\n]*)?/g;

const changed = [];

function fail(message) {
  console.error(`apply-release-line-changes: ${ message }`);
  process.exit(1);
}

function rewrite(relative, transform) {
  const file = path.join(BASE_DIR, relative);

  if (!fs.existsSync(file)) {
    return;
  }

  const before = fs.readFileSync(file, 'utf8');
  const after = transform(before);

  if (before !== after) {
    fs.writeFileSync(file, after);
    changed.push(relative);
  }
}

function setPackageVersion(relative, version) {
  rewrite(relative, (before) => {
    const parsed = JSON.parse(before);

    if (parsed.version === version) {
      return before;
    }

    parsed.version = version;

    // Keep the file's own trailing newline convention
    return `${ JSON.stringify(parsed, null, 2) }${ before.endsWith('\n') ? '\n' : '' }`;
  });
}

// Every `uses: rancher/dashboard/...` in .github/workflows is this repo calling its own reusable
// workflows. Left pointing at master, a release branch runs master's copies instead of its own,
// so it is not testing itself and a change on master silently alters what a frozen line
// exercises. A branch ref rather than a SHA because a SHA goes stale on the branch's first
// commit and nothing would move it; these point at this same repo, so pinning buys nothing.
function repinReusableWorkflows(branch) {
  const dir = path.join(BASE_DIR, '.github', 'workflows');

  for (const name of fs.readdirSync(dir).filter((f) => /\.ya?ml$/.test(f)).sort()) {
    rewrite(path.join('.github', 'workflows', name), (before) => before.replace(REUSABLE_WORKFLOW, `$1${ branch } # ${ branch }`));
  }
}

// Shift the 2NN majors in a Shell range on by `delta` lines: `>= 217.0.0 < 220.0.0` + 1 becomes
// `>= 218.0.0 < 221.0.0`. Mirrors shiftShellRange in creators/extension/update/line-move.js.
function shiftShellRange(range, delta) {
  return String(range).replace(/\b2(\d{2,})\b/g, (_m, nn) => `2${ Number(nn) + delta }`);
}

// The same, for Rancher versions: `>= 2.17.0-0` + 1 becomes `>= 2.18.0-0`.
function shiftRancherRange(range, delta) {
  return String(range).replace(/\b2\.(\d+)\b/g, (_m, nn) => `2.${ Number(nn) + delta }`);
}

/**
 * Move master's own `shell` block on to the line master is now building.
 *
 * Rolling the milestone is not enough. The creators generator resolves a line to its branch —
 * the release branch once cut, otherwise master — and then checks that the block it found
 * actually describes that line. Left behind, master resolves to a block describing the line that
 * just branched, the check fails, and master's creators publish stops. Shifting it by the same
 * number of lines keeps whatever support window the block was published with, rather than
 * hardcoding how many lines wide it is.
 */
function rollMasterShellBlock(toLine) {
  rewrite('branches-metadata.json', (before) => {
    const parsed = JSON.parse(before);
    const shell = parsed.branches?.master?.shell;

    if (!shell?.supportedShell) {
      return before;
    }

    const fromMinor = String(shell.supportedShell).match(/^\D*2(\d{2,})\./)?.[1];
    const toMinor = toLine.split('.')[1];

    // Already on the target line, or a pre-scheme block that this does not know how to move
    if (!fromMinor || fromMinor === toMinor) {
      return before;
    }

    const delta = Number(toMinor) - Number(fromMinor);

    shell.supportedShell = shiftShellRange(shell.supportedShell, delta);

    if (shell.supportedRancher) {
      shell.supportedRancher = shiftRancherRange(shell.supportedRancher, delta);
    }

    return `${ JSON.stringify(parsed, null, 2) }${ before.endsWith('\n') ? '\n' : '' }`;
  });
}

// check-plugins is the one gate that catches a Shell change breaking extension builds. On a
// release branch it has to run for pull requests into that branch, not into master.
function pointCheckPluginsAt(branch) {
  rewrite('.github/workflows/check-plugins.yaml', (before) => before.replace(
    /(on:\s*\n\s*pull_request:\s*\n\s*branches:\s*\n\s*-\s*)master/,
    `$1${ branch }`
  ));
}

// The shifts are exported so release-line-actions.js can describe the roll in the plan using
// the same rule that performs it, rather than a second copy that can drift from this one.
module.exports = { shiftShellRange, shiftRancherRange };

if (require.main === module) {
  const [side, planPath] = process.argv.slice(2);

  if (!side || !planPath) {
    fail('Usage: apply-release-line-changes.js <release-branch|master> <plan.json>');
  }

  const { cut } = JSON.parse(fs.readFileSync(planPath, 'utf8'));

  if (!cut) {
    fail('the plan contains no branch cut, so there is nothing to apply');
  }

  if (side === 'release-branch') {
    // The release branch is cut already stable — the release candidates happened on master
    setPackageVersion('shell/package.json', cut.releaseBranch.shellVersion);
    setPackageVersion('creators/extension/package.json', cut.releaseBranch.creatorsVersion);
    repinReusableWorkflows(cut.branch);
    pointCheckPluginsAt(cut.branch);
  } else if (side === 'master') {
    // Master moves on to the next line's first release candidate. If it stayed on the line that
    // just branched, two branches would produce the same major and the publish guard would reject
    // master's publishes outright, leaving master with no valid version to publish.
    setPackageVersion('shell/package.json', cut.master.shellVersion);
    setPackageVersion('creators/extension/package.json', cut.master.creatorsVersion);
    rollMasterShellBlock(cut.master.line);
  } else {
    fail(`unknown side "${ side }" — expected "release-branch" or "master"`);
  }

  // Nothing to change is a success, not a failure. The branch may already have been un-rc'd by
  // hand, or the workflow may be a re-run of one that got this far last time. Either way the
  // branch is in the state the plan wants, which is the point. The caller sees an empty list and
  // skips opening a pull request for this side.
  changed.forEach((file) => console.log(file));
}

/* eslint-enable no-console */
