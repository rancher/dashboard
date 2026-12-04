#!/usr/bin/env node
/* eslint-disable no-console */

// Puts an npm deprecation notice on every version belonging to a retired release line.
//
// `npm deprecate` is a blunt instrument: it takes a semver range, it writes straight to the
// public registry, and there is no transactional undo — only running it again with an empty
// message. So everything here is about refusing to run unless the target is unambiguous.
//
// Five refusals, in order of how much damage they prevent:
//
//   1. The line must be 2.17 or later. 2.16 and earlier ship a 3.x Shell shared across every
//      pre-scheme line, so no range names one of them alone. There is no override for this.
//   2. The range must be exactly `<2NN>.x` for that line, so it cannot reach another line.
//   3. The range must match at least one published version. npm does not document what happens
//      when it matches nothing, and silently doing nothing is worse than saying so.
//   4. Every matched version must belong to this line. A belt-and-braces read of what the
//      registry actually resolved, rather than trusting the range.
//   5. `latest` must not resolve into the range. Deprecating whatever is currently GA would warn
//      every single install.
//
// Note on prereleases: npm reads ranges here as *including* prereleases, so `217.x` also covers
// `217.0.0-rc.1`. That is what we want when a line retires — its release candidates go with it.
//
// Undo, should it ever be needed, is `npm deprecate <pkg>@<range> ""` with an empty message.
//
// Usage:
//   deprecate-release-line.js <line> <range> [--execute]
//
// Without --execute it runs npm deprecate with --dry-run, which exercises the real command and
// its auth without changing the registry.

const { execFileSync } = require('child_process');

const PACKAGES = ['@rancher/shell', '@rancher/create-extension'];

// Mirrors SCHEME_FROM_MINOR in release-line-actions.js. Rancher 2.17 is the first line versioned
// under this scheme; nothing before it can be named by a range of its own.
const SCHEME_FROM_MINOR = 17;

function fail(message) {
  console.error(`::error::deprecate-release-line: ${ message }`);
  process.exit(1);
}

/**
 * Refusals 1 and 2 — no registry access needed, so they are checked first and are pure.
 * Returns the 2NN major the range must be built from.
 */
function validateTarget(line, range) {
  const match = String(line).match(/^2\.(\d+)$/);

  if (!match) {
    throw new Error(`"${ line }" does not name a Rancher release line`);
  }

  const minor = Number(match[1]);

  if (minor < SCHEME_FROM_MINOR) {
    throw new Error(`${ line } predates the release-line versioning scheme, which starts at 2.${ SCHEME_FROM_MINOR }. Its Shell versions are shared with every other pre-scheme line, so no range names it alone and nothing about it can be deprecated.`);
  }

  const major = `2${ match[1] }`;

  if (range !== `${ major }.x`) {
    throw new Error(`range "${ range }" is not "${ major }.x", the only range that belongs to ${ line } alone`);
  }

  return major;
}

/** Refusal 4 — everything the registry resolved has to be on this line. */
function versionsOutsideLine(versions, major) {
  return versions.filter((v) => String(v).split('.')[0] !== major);
}

/** Refusal 5 — whatever `latest` points at must not be caught by the range. */
function latestIsInRange(latest, major) {
  return Boolean(latest) && String(latest).split('.')[0] === major;
}

function npmJson(args) {
  // stderr is captured rather than inherited, so npm's own E404 noise does not drown out the
  // message we print when a lookup comes back empty
  return JSON.parse(execFileSync('npm', [...args, '--json'], {
    encoding: 'utf8',
    stdio:    ['ignore', 'pipe', 'pipe']
  }).trim() || 'null');
}

// `npm view pkg@range version` exits non-zero with E404 when the range matches nothing, rather
// than returning an empty list. A lookup that cannot answer is treated the same as no match:
// either way we do not know what we would be deprecating, so we refuse.
function publishedVersions(pkg, range) {
  let result;

  try {
    result = npmJson(['view', `${ pkg }@${ range }`, 'version']);
  } catch (e) {
    return [];
  }

  return Array.isArray(result) ? result : [result].filter(Boolean);
}

function deprecatePackage(pkg, line, range, major, execute) {
  const message = `Rancher ${ line } has reached end of life. Use a supported line, for example ${ pkg }@latest.`;

  const versions = publishedVersions(pkg, range);

  if (!versions.length) {
    fail(`${ pkg }@${ range } matched no published version, or the registry could not be reached. Nothing to deprecate — check the line really published under this scheme before retiring it.`);
  }

  const strays = versionsOutsideLine(versions, major);

  if (strays.length) {
    fail(`${ pkg }@${ range } resolved to versions outside ${ line }: ${ strays.join(', ') }`);
  }

  const latest = npmJson(['view', pkg, 'dist-tags'])?.latest;

  if (latestIsInRange(latest, major)) {
    fail(`${ pkg }@latest is ${ latest }, which is inside ${ range }. ${ line } still looks like the GA line — deprecating it would warn every install.`);
  }

  console.log(`${ pkg }: ${ versions.length } version(s) on ${ line } — ${ versions.join(', ') }`);
  console.log(`  latest is ${ latest }, outside the range`);
  console.log(`  npm deprecate "${ pkg }@${ range }" "${ message }"${ execute ? '' : ' --dry-run' }`);

  const args = ['deprecate', `${ pkg }@${ range }`, message];

  if (!execute) {
    args.push('--dry-run');
  }

  execFileSync('npm', args, { stdio: 'inherit' });
}

module.exports = {
  SCHEME_FROM_MINOR, validateTarget, versionsOutsideLine, latestIsInRange
};

if (require.main === module) {
  const [line, range] = process.argv.slice(2);
  const execute = process.argv.includes('--execute');

  if (!line || !range) {
    fail('Usage: deprecate-release-line.js <line> <range> [--execute]');
  }

  let major;

  try {
    major = validateTarget(line, range);
  } catch (e) {
    fail(e.message);
  }

  console.log(`${ execute ? 'Deprecating' : 'Dry run — would deprecate' } ${ line } (${ range })`);

  PACKAGES.forEach((pkg) => deprecatePackage(pkg, line, range, major, execute));
}

/* eslint-enable no-console */
