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
const { execFileSync } = require('child_process');

// The checkout to edit. Overridable so the tests can point it at a fixture rather than having
// to run against a clone of the repo.
const BASE_DIR = process.env.RELEASE_LINE_BASE_DIR || path.resolve(__dirname, '../../..');

// Master's checkout, which the workflow puts beside the branch being prepared. The automation
// always runs from it, so it defaults to where this script lives. Overridable for the same
// reason as BASE_DIR.
const MASTER_DIR = process.env.RELEASE_LINE_MASTER_DIR || path.resolve(__dirname, '../../..');

// Bakes the release line into the creators package — the chart annotations, the baked line and
// the reusable-workflow pins a scaffolded extension is born with. Absent on a branch cut made
// before it lands, which is a skip rather than a failure.
const CREATORS_GENERATOR = path.join('.github', 'workflows', 'scripts', 'generate-creators-annotations.js');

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
// `>= 218.0.0 < 221.0.0`. The creators package applies the same shift to an extension's own
// annotations when it moves a line, so the two have to agree on what moving a line means.
function shiftShellRange(range, delta) {
  return String(range).replace(/\b2(\d{2,})\b/g, (_m, nn) => `2${ Number(nn) + delta }`);
}

// The same, for Rancher versions: `>= 2.17.0-0` + 1 becomes `>= 2.18.0-0`.
function shiftRancherRange(range, delta) {
  return String(range).replace(/\b2\.(\d+)\b/g, (_m, nn) => `2.${ Number(nn) + delta }`);
}

/**
 * Master's `shell` block before and after rolling it on to `toLine`, or `null` when there is
 * nothing to roll — no block, a pre-scheme one this does not know how to move, or one already
 * describing the target line.
 *
 * Rolling the milestone is not enough. The creators generator resolves a line to its branch —
 * the release branch once cut, otherwise master — and then checks that the block it found
 * actually describes that line. Left behind, master resolves to a block describing the line that
 * just branched, the check fails, and master's creators publish stops. Shifting it by the same
 * number of lines keeps whatever support window the block was published with, rather than
 * hardcoding how many lines wide it is.
 *
 * Exported because the plan quotes the before and after ranges in the master pull request body.
 * One implementation, so the body cannot describe a roll that does not happen.
 *
 * @param {object} [shell] master's `shell` block from branches-metadata.json
 * @param {string} toLine the line master is moving on to, e.g. `2.18`
 * @returns {{from: object, to: object}|null} the roll, or null when there is nothing to do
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
      supportedShell: shiftShellRange(shell.supportedShell, delta),
      ...shell.supportedRancher ? { supportedRancher: shiftRancherRange(shell.supportedRancher, delta) } : {}
    }
  };
}

function rollMasterShellBlock(toLine) {
  rewrite('branches-metadata.json', (before) => {
    const parsed = JSON.parse(before);
    const rolled = rolledShellBlock(parsed.branches?.master?.shell, toLine);

    if (!rolled) {
      return before;
    }

    parsed.branches.master.shell = rolled.to;

    return `${ JSON.stringify(parsed, null, 2) }${ before.endsWith('\n') ? '\n' : '' }`;
  });
}

/**
 * Re-bake the creators package for the line this side is now on.
 *
 * The creators package commits files generated from branches-metadata.json — the chart
 * annotations, the baked release line and the reusable-workflow pins. A cut changes the inputs
 * to all three, and the nightly validates them with `--check`, so a side that bumped the
 * versions without re-baking leaves the nightly red with nothing saying why.
 *
 * Run from the checkout being edited rather than from this script's own directory: the
 * generator resolves its paths from `__dirname` and has no base-directory override, so only the
 * target's own copy edits the target.
 *
 * @param {string[]} metadataArgs how the generator should read branches-metadata.json
 */
function regenerateCreatorsAnnotations(metadataArgs) {
  const generator = path.join(BASE_DIR, CREATORS_GENERATOR);

  if (!fs.existsSync(generator)) {
    return;
  }

  let output;

  try {
    output = execFileSync(process.execPath, [generator, ...metadataArgs], { cwd: BASE_DIR, encoding: 'utf8' });
  } catch (e) {
    // Its own message is already on stderr and says which line it could not resolve. Stopping
    // here is the point: a pull request with the versions bumped and the creators package left
    // behind is exactly the state the nightly would go red on.
    fail(`${ CREATORS_GENERATOR } failed, so the creators package was not re-baked: ${ e.message }`);
  }

  // The generator names each file it rewrote. Read back rather than re-derived, so this does
  // not need a second copy of its list of shipped files to keep in step.
  for (const line of output.split('\n')) {
    const file = line.match(/^\s+updated (.+)$/)?.[1];

    if (file && !changed.includes(file)) {
      changed.push(file);
    }
  }

  // stderr, because stdout is the list of changed files the workflow reads
  console.error(output);
}

// check-plugins is the one gate that catches a Shell change breaking extension builds. On a
// release branch it has to run for pull requests into that branch, not into master.
function pointCheckPluginsAt(branch) {
  rewrite('.github/workflows/check-plugins.yaml', (before) => before.replace(
    /(on:\s*\n\s*pull_request:\s*\n\s*branches:\s*\n\s*-\s*)master/,
    `$1${ branch }`
  ));
}

// Exported so release-line-actions.js can describe the roll in the plan using the same rule
// that performs it, rather than a second copy that can drift from this one.
module.exports = { rolledShellBlock };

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
    // Master's metadata: this branch was cut before its own entry merged, so its inherited copy
    // still has master owning the line and the generator would refuse. Read from master's
    // checkout rather than fetched — raw.githubusercontent serves branches-metadata.json with
    // `max-age=300` and a cut runs within a minute of the metadata push, so a fetch here can
    // still be serving the copy from before the cut. That reads as "merge the metadata change
    // first", when it has, and takes the whole cut down with it.
    //
    // An older branch whose generator predates `--metadata` ignores it and fetches, as it did
    // before. That is only reachable on a re-run against a branch cut before this landed.
    regenerateCreatorsAnnotations(['--metadata', path.join(MASTER_DIR, 'branches-metadata.json')]);
  } else if (side === 'master') {
    // Master moves on to the next line's first release candidate. If it stayed on the line that
    // just branched, two branches would produce the same major and the publish guard would reject
    // master's publishes outright, leaving master with no valid version to publish.
    setPackageVersion('shell/package.json', cut.master.shellVersion);
    setPackageVersion('creators/extension/package.json', cut.master.creatorsVersion);
    rollMasterShellBlock(cut.master.line);
    // This working copy's metadata: the roll above is in it and is not on master yet
    regenerateCreatorsAnnotations(['--local']);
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
