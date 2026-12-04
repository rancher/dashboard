#!/usr/bin/env node
/* eslint-disable no-console */

// Bakes everything that is specific to a release line into the creators package:
//
//   - the chart annotations a newly scaffolded extension is born with, from the line's `shell`
//     block in branches-metadata.json
//   - the branch that the reusable workflows shipped to extensions point at, which must be the
//     branch this creators build is published from and never a hardcoded `master`
//
// The creators package is published per release line, so these are baked into the tarball at
// publish time rather than looked up when an author scaffolds. Scaffolding therefore needs no
// network beyond npm, and a creators built for an older line keeps describing that line.
//
// The release line's facts are read from `branches-metadata.json` on `master`, which is the only
// copy that is authoritative — a release branch may carry a stale inherited one.
//
// Usage:
//   generate-creators-annotations.js           rewrite the shipped files
//   generate-creators-annotations.js --check   fail if the committed files are out of date
//   generate-creators-annotations.js --local   read the working copy's metadata, not master's

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const BASE_DIR = path.resolve(__dirname, '../../..');
const METADATA_FILE = path.join(BASE_DIR, 'branches-metadata.json');
const METADATA_URL = 'https://raw.githubusercontent.com/rancher/dashboard/master/branches-metadata.json';
const CREATORS_DIR = path.join(BASE_DIR, 'creators', 'extension');
const CREATORS_PKG = path.join(CREATORS_DIR, 'package.json');
const TEMPLATE = path.join(CREATORS_DIR, 'pkg', 'pkg.package.json');
const WORKFLOWS_DIR = path.join(CREATORS_DIR, 'app', 'files', '.github', 'workflows');

// The annotations this script owns. Anything else in the template is left alone.
const RANCHER_VERSION = 'catalog.cattle.io/rancher-version';
const SHELL_VERSION = 'catalog.cattle.io/ui-shell-version';
const EXTENSIONS_VERSION = 'catalog.cattle.io/ui-extensions-version';

// `uses: rancher/dashboard/.github/workflows/<name>.yml@<ref>`
const REUSABLE_WORKFLOW = /(uses:\s*rancher\/dashboard\/\.github\/workflows\/\S+?@)(\S+)/g;

function fail(message) {
  console.error(`generate-creators-annotations: ${ message }`);
  process.exit(1);
}

// 217.0.0 -> '2.17'. Mirrors release_line_from_version in shell/scripts/release-line.sh.
function releaseLine(version) {
  const match = String(version).match(/^2(\d{2,})\./);

  return match ? `2.${ match[1] }` : null;
}

// 'v2.17.0' -> '2.17'
function milestoneLine(milestone) {
  const match = String(milestone).match(/^v?(\d+\.\d+)/);

  return match ? match[1] : null;
}

// branches-metadata.json is only authoritative on master. A release branch may carry a stale
// inherited copy, so read master's unless --local is passed — which is what lets a change to the
// metadata and the files generated from it be validated together in one pull request.
function loadMetadata(local) {
  if (local) {
    return JSON.parse(fs.readFileSync(METADATA_FILE, 'utf8'));
  }

  try {
    return JSON.parse(execFileSync('curl', ['-sfL', METADATA_URL], { encoding: 'utf8' }));
  } catch (e) {
    return fail(`could not read branches-metadata.json from master (${ METADATA_URL }): ${ e.message }`);
  }
}

// The branch that owns a line is its release branch once cut, and master before that.
function resolveBranch(line, metadata) {
  const { branches } = metadata;
  const name = `release-${ line }`;

  if (branches?.[name]?.shell) {
    return { name, shell: branches[name].shell };
  }

  if (milestoneLine(branches?.master?.milestone?.version) === line && branches?.master?.shell) {
    return { name: 'master', shell: branches.master.shell };
  }

  return null;
}

function annotationsFor(shell) {
  if (!shell.supportedRancher || !shell.supportedShell) {
    fail('the shell block needs both supportedRancher and supportedShell');
  }

  return {
    [RANCHER_VERSION]: shell.supportedRancher,
    // Retired as the gate at 2.17, but Rancher 2.16 and below still require it and compare it
    // against their own 3.x Shell. Writing the Shell range here rather than the old
    // `>= 3.0.0 < 4.0.0` makes those versions reject an extension built for 2.17+, instead of
    // loading it and letting it fail in the browser against an API that is not there.
    [EXTENSIONS_VERSION]: shell.supportedShell,
    [SHELL_VERSION]:      shell.supportedShell
  };
}

// Every file this script would rewrite, as { file, before, after }
function plan(branch) {
  const changes = [];

  const template = JSON.parse(fs.readFileSync(TEMPLATE, 'utf8'));

  if (!template.rancher?.annotations) {
    fail(`${ TEMPLATE } has no rancher.annotations block to write into`);
  }

  const updated = {
    ...template,
    rancher: { ...template.rancher, annotations: { ...template.rancher.annotations, ...annotationsFor(branch.shell) } }
  };

  changes.push({
    file:   TEMPLATE,
    before: fs.readFileSync(TEMPLATE, 'utf8'),
    after:  `${ JSON.stringify(updated, null, 2) }\n`
  });

  for (const name of fs.readdirSync(WORKFLOWS_DIR).sort()) {
    const file = path.join(WORKFLOWS_DIR, name);
    const before = fs.readFileSync(file, 'utf8');

    // A workflow with no reusable-workflow reference, such as the extension's own unit tests,
    // simply comes out unchanged and is filtered below.
    changes.push({
      file,
      before,
      after: before.replace(REUSABLE_WORKFLOW, `$1${ branch.name }`)
    });
  }

  return changes.filter(({ before, after }) => before !== after);
}

const check = process.argv.includes('--check');
const local = process.argv.includes('--local');
const creatorsVersion = JSON.parse(fs.readFileSync(CREATORS_PKG, 'utf8')).version;
const line = releaseLine(creatorsVersion);

if (!line) {
  // The throwaway version used when publishing to a local registry for tests belongs to no
  // release line. Leave the files alone rather than failing the build around it — a real
  // publish cannot reach here, because check-package-tag-version.sh rejects the version first.
  console.log(`creators version ${ creatorsVersion } names no release line, leaving the shipped files as they are`);
  process.exit(0);
}

const branch = resolveBranch(line, loadMetadata(local));

if (!branch) {
  fail(`branches-metadata.json has no shell block for ${ line }. Add one to "release-${ line }", or to "master" while master is still building that line.`);
}

// Catch a half-finished branch cut, where a milestone moved on to the next line but the shell
// block under it still describes the previous one. Lines from before Rancher 2.17 ship a 3.x
// Shell and carry that as their real range, so the check only applies from 2.17 onwards.
const SCHEME_FROM_MINOR = 17;
const lineMinor = Number(line.split('.')[1]);
const expectedMajor = `2${ line.split('.')[1] }`;
const lowerBound = String(branch.shell.supportedShell).match(/(\d+)\.\d+\.\d+/)?.[1];

if (lineMinor >= SCHEME_FROM_MINOR && lowerBound !== expectedMajor) {
  fail(`the shell block for ${ line } has supportedShell "${ branch.shell.supportedShell }", which does not start at ${ expectedMajor }.0.0. Check branches-metadata.json.`);
}

const changes = plan(branch);

if (check) {
  if (changes.length) {
    console.error(`generate-creators-annotations: ${ changes.length } shipped file(s) are out of date for ${ line } (branch ${ branch.name }):`);
    changes.forEach(({ file }) => console.error(`  ${ path.relative(BASE_DIR, file) }`));
    console.error('Run .github/workflows/scripts/generate-creators-annotations.js to regenerate them.');
    process.exit(1);
  }

  console.log(`creators package is up to date for ${ line } (branch ${ branch.name })`);
} else {
  changes.forEach(({ file, after }) => {
    fs.writeFileSync(file, after);
    console.log(`  updated ${ path.relative(BASE_DIR, file) }`);
  });

  console.log(`creators package baked for ${ line }, workflows pinned to ${ branch.name }:`);
  console.log(JSON.stringify(annotationsFor(branch.shell), null, 2));
}

/* eslint-enable no-console */
