/* eslint-disable no-console */

// Moving an extension from one Rancher release line to the next.
//
// `npm init @rancher/extension@rancher-2.17 -- --update 2.18` runs the 2.17 creators but targets
// 2.18, so the ranges for 2.18 cannot be baked into this tarball. They are derived instead, by
// shifting the baked ranges on by the difference between the two lines. That keeps whatever
// support window the line was published with — a three line window stays a three line window —
// rather than hardcoding the policy here.

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const RANCHER_VERSION = 'catalog.cattle.io/rancher-version';
const SHELL_VERSION = 'catalog.cattle.io/ui-shell-version';
const EXTENSIONS_VERSION = 'catalog.cattle.io/ui-extensions-version';

const DASHBOARD_REPO = 'https://github.com/rancher/dashboard.git';
// `uses: rancher/dashboard/.github/workflows/<name>.yml@<ref>`, with an optional trailing
// comment naming what the ref was. A workflow of the extension's own (`uses: ./...`) never
// matches, so local jobs are left alone.
const REUSABLE_WORKFLOW = /(uses:\s*rancher\/dashboard\/\.github\/workflows\/\S+?@)(\S+)([^\S\n]*#[^\n]*)?/g;

// '2.18' -> 18
function lineMinor(line) {
  const match = String(line).match(/^2\.(\d+)$/);

  return match ? Number(match[1]) : null;
}

// Only the major is a release line, so both shifts are anchored to where a major can appear:
// at the start of the range or after an operator or space, and followed by the first dot of the
// version. Matching 2NN anywhere would also catch a minor or patch of 200 or more, turning
// `>= 217.0.205` into `>= 218.0.26`.
const MAJOR = /(^|[\s<>=^~|-])2/;

// Shell majors encode the line as 2NN, so 217 -> 218 for a one line move.
function shiftShellRange(range, delta) {
  return String(range).replace(new RegExp(`${ MAJOR.source }(\\d{2,})\\.`, 'g'), (_match, before, nn) => `${ before }2${ Number(nn) + delta }.`);
}

// Rancher versions are 2.NN, so 2.17 -> 2.18 for a one line move.
function shiftRancherRange(range, delta) {
  return String(range).replace(new RegExp(`${ MAJOR.source }\\.(\\d+)`, 'g'), (_match, before, nn) => `${ before }2.${ Number(nn) + delta }`);
}

/**
 * The annotations an extension should carry once it has moved to `toLine`, derived from the
 * annotations this creators build was published with.
 */
function targetAnnotations(baked, fromLine, toLine) {
  const from = lineMinor(fromLine);
  const to = lineMinor(toLine);

  if (from === null || to === null) {
    throw new Error(`cannot move from "${ fromLine }" to "${ toLine }": both must look like 2.18`);
  }

  const delta = to - from;
  const shellRange = shiftShellRange(baked[SHELL_VERSION], delta);

  return {
    [RANCHER_VERSION]:    shiftRancherRange(baked[RANCHER_VERSION], delta),
    [EXTENSIONS_VERSION]: shellRange,
    [SHELL_VERSION]:      shellRange
  };
}

/**
 * Rewrite the chart annotations on every extension under pkg/. Anything else in those
 * package.json files, including annotations we do not own, is left as it is.
 */
function updatePackageAnnotations(dest, annotations) {
  const pkgDir = path.join(dest, 'pkg');
  const updated = [];

  if (!fs.existsSync(pkgDir)) {
    return updated;
  }

  for (const name of fs.readdirSync(pkgDir).sort()) {
    const file = path.join(pkgDir, name, 'package.json');

    if (!fs.existsSync(file)) {
      continue;
    }

    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));

    // A shared library under pkg/ is not an extension and has no annotations to move
    if (!parsed.rancher?.annotations) {
      continue;
    }

    parsed.rancher.annotations = { ...parsed.rancher.annotations, ...annotations };

    fs.writeFileSync(file, `${ JSON.stringify(parsed, null, 2) }\n`);
    updated.push(path.relative(dest, file));
  }

  return updated;
}

/**
 * The commit a release branch currently points at. Extensions pin the reusable workflows by
 * SHA, so moving a line means moving that pin to the head of the new line's branch.
 */
function latestBranchSha(branch) {
  const out = execFileSync('git', ['ls-remote', DASHBOARD_REPO, `refs/heads/${ branch }`], { encoding: 'utf8' }).trim();
  const sha = out.split(/\s+/)[0];

  if (!sha) {
    throw new Error(`rancher/dashboard has no branch "${ branch }" yet, so there is nothing to pin to`);
  }

  return sha;
}

/**
 * Repin every reusable rancher/dashboard workflow the extension uses. Extensions carry
 * different subsets of these, and some carry none, so whatever is absent is simply skipped.
 */
function updateWorkflowPins(dest, branch, sha) {
  const workflowsDir = path.join(dest, '.github', 'workflows');
  const updated = [];

  if (!fs.existsSync(workflowsDir)) {
    return updated;
  }

  const files = fs.readdirSync(workflowsDir).filter((name) => /\.ya?ml$/.test(name)).sort();

  for (const name of files) {
    const file = path.join(workflowsDir, name);
    const before = fs.readFileSync(file, 'utf8');
    const after = before.replace(REUSABLE_WORKFLOW, `$1${ sha } # ${ branch }`);

    if (before !== after) {
      fs.writeFileSync(file, after);
      updated.push(path.relative(dest, file));
    }
  }

  return updated;
}

/**
 * Move an extension onto `toLine`: new annotations on every package, and new workflow pins.
 * The @rancher/shell version is set by the caller, which resolved it from the target line's
 * npm dist-tag.
 */
function moveToLine({
  dest, baked, fromLine, toLine
}) {
  const annotations = targetAnnotations(baked, fromLine, toLine);
  const branch = `release-${ toLine }`;

  // Resolve the branch head before writing anything. It is the only step that depends on the
  // outside world, so failing here leaves the extension untouched rather than half moved.
  const sha = latestBranchSha(branch);

  console.log(`\nMoving extension from Rancher ${ fromLine } to ${ toLine }`);
  console.log('  annotations:');
  Object.entries(annotations).forEach(([key, value]) => console.log(`    ${ key }: ${ value }`));

  const packages = updatePackageAnnotations(dest, annotations);

  packages.forEach((file) => console.log(`  updated ${ file }`));

  if (!packages.length) {
    console.log('  no extension package.json under pkg/ carried annotations to update');
  }

  const workflows = updateWorkflowPins(dest, branch, sha);

  workflows.forEach((file) => console.log(`  pinned ${ file } to ${ sha } (${ branch })`));

  if (!workflows.length) {
    console.log('  no reusable rancher/dashboard workflows to repin');
  }
}

module.exports = {
  lineMinor,
  shiftShellRange,
  shiftRancherRange,
  targetAnnotations,
  updatePackageAnnotations,
  latestBranchSha,
  updateWorkflowPins,
  moveToLine
};

/* eslint-enable no-console */
