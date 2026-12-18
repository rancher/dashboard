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
//   generate-creators-annotations.js                   rewrite the shipped files
//   generate-creators-annotations.js --check           fail if the committed files are out of date
//   generate-creators-annotations.js --local           read the working copy's metadata, not master's
//   generate-creators-annotations.js --metadata <path> read master's metadata from a file already
//                                                      on disk, rather than fetching it

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const BASE_DIR = path.resolve(__dirname, '../../..');
const METADATA_FILE = path.join(BASE_DIR, 'branches-metadata.json');
const METADATA_URL = 'https://raw.githubusercontent.com/rancher/dashboard/master/branches-metadata.json';
const CREATORS_DIR = path.join(BASE_DIR, 'creators', 'extension');
const CREATORS_PKG = path.join(CREATORS_DIR, 'package.json');
const TEMPLATE = path.join(CREATORS_DIR, 'pkg', 'pkg.package.json');
const BAKED_LINE = path.join(CREATORS_DIR, 'release-line.json');
const WORKFLOWS_DIR = path.join(CREATORS_DIR, 'app', 'files', '.github', 'workflows');

// The same rules the creators package itself uses at scaffold time, rather than further copies
const { releaseLine, releaseLineTag } = require(path.join(CREATORS_DIR, 'release-line'));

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

/** Whether a branch exists on origin — the same signal publish-shell.sh reads for its tag. */
function gitBranchExists(name) {
  try {
    return execFileSync('git', ['show-ref', '--verify', '--quiet', `refs/remotes/origin/${ name }`], { stdio: 'pipe' }) !== null;
  } catch (e) {
    return false;
  }
}

// 'v2.17.0' -> '2.17'
function milestoneLine(milestone) {
  const match = String(milestone).match(/^v?(\d+\.\d+)/);

  return match ? match[1] : null;
}

// branches-metadata.json is only authoritative on master. A release branch may carry a stale
// inherited copy, so read master's unless told otherwise — which is what lets a change to the
// metadata and the files generated from it be validated together in one pull request.
//
// `file` is the working copy's metadata for --local, an explicit path for --metadata, and null
// when master's copy has to be fetched.
function loadMetadata(file) {
  if (file) {
    try {
      return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (e) {
      return fail(`could not read branches-metadata.json from ${ file }: ${ e.message }`);
    }
  }

  try {
    return JSON.parse(execFileSync('curl', ['-sfL', METADATA_URL], { encoding: 'utf8' }));
  } catch (e) {
    return fail(`could not read branches-metadata.json from master (${ METADATA_URL }): ${ e.message }`);
  }
}

// The path --metadata was given, or null when it was not passed. Used by the branch cut, which
// already has master checked out beside the branch it is preparing: raw.githubusercontent serves
// that file with `max-age=300`, and the cut runs within a minute of the metadata push, so a fetch
// there can still be serving the copy from before the cut.
function metadataOption() {
  const at = process.argv.indexOf('--metadata');

  if (at === -1) {
    return null;
  }

  const value = process.argv[at + 1];

  if (!value || value.startsWith('--')) {
    return fail('--metadata needs the path to a branches-metadata.json');
  }

  return value;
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

/**
 * The npm dist-tag this creators build is published under, which is also the tag its matching
 * Shell carries. It is baked in rather than worked out when an author scaffolds, because from
 * 2.17 the tag depends on whether the line has been cut — `217.0.0-rc.1` is master's before the
 * cut and the release branch's after — and an author has no repository to ask.
 *
 * A build with no line gets nulls rather than being left alone. Its tag would otherwise keep
 * whatever the last real publish baked, and `init` trusts this file over its own version: the
 * local-registry checks publish `99.99.99`, and a stale `latest-pre-release` here would send
 * them to the published Shell under that tag instead of the one they just built.
 */
function bakedChange(line, branchName, creatorsVersion) {
  const baked = {
    line:    line ?? null,
    branch:  branchName ?? null,
    distTag: releaseLineTag(creatorsVersion, branchName !== 'master')
  };

  return {
    file:   BAKED_LINE,
    before: fs.existsSync(BAKED_LINE) ? fs.readFileSync(BAKED_LINE, 'utf8') : '',
    after:  `${ JSON.stringify(baked, null, 2) }\n`
  };
}

// Every file this script would rewrite, as { file, before, after }
function plan(branch, creatorsVersion) {
  const changes = [bakedChange(line, branch.name, creatorsVersion)];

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
// An explicit path wins over --local, which is itself the shorthand for this checkout's copy
const metadataFile = metadataOption() || (process.argv.includes('--local') ? METADATA_FILE : null);
const creatorsVersion = JSON.parse(fs.readFileSync(CREATORS_PKG, 'utf8')).version;
const line = releaseLine(creatorsVersion);

if (!line) {
  // The throwaway version used when publishing to a local registry for tests belongs to no
  // release line. The annotations and workflow pins are left alone rather than failing the
  // build around them — a real publish cannot reach here, because check-package-tag-version.sh
  // rejects the version first — but the baked tag is still cleared, for the reason on
  // bakedChange above.
  const neutral = [bakedChange(null, null, creatorsVersion)].filter(({ before, after }) => before !== after);

  console.log(`creators version ${ creatorsVersion } names no release line, leaving the annotations and pins as they are`);

  if (check) {
    if (neutral.length) {
      console.error(`generate-creators-annotations: ${ path.relative(BASE_DIR, BAKED_LINE) } still names a release line, but ${ creatorsVersion } has none`);
      process.exit(1);
    }

    process.exit(0);
  }

  neutral.forEach(({ file, after }) => {
    fs.writeFileSync(file, after);
    console.log(`  cleared the baked dist-tag in ${ path.relative(BASE_DIR, file) }`);
  });

  process.exit(0);
}

const branch = resolveBranch(line, loadMetadata(metadataFile));

if (!branch) {
  fail(`branches-metadata.json has no shell block for ${ line }. Add one to "release-${ line }", or to "master" while master is still building that line.`);
}

// The publish decides a line's npm tag from whether `origin/release-<line>` exists, while this
// bakes the tag and the workflow pins from whether the metadata knows that branch. They agree
// so long as the metadata change merges before anything is tagged on the new branch — but that
// is an ordering convention, and getting it wrong is silent: the publish would push under
// `rancher-2.17-pre-release` while the tarball claimed `latest-pre-release` and pinned @master.
// Checked here rather than assumed, because this is the side that can see both.
if (branch.name === 'master' && gitBranchExists(`release-${ line }`)) {
  fail(`release-${ line } exists on origin, but branches-metadata.json still has ${ line } owned by master. The publish would tag this build for the cut branch while baking master's tag and workflow pins into it. Merge the metadata change for release-${ line } first.`);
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

const changes = plan(branch, creatorsVersion);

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
