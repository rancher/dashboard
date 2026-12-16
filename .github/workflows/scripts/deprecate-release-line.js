#!/usr/bin/env node
/* eslint-disable no-console */

// Puts an npm deprecation notice on every version belonging to a retired release line.
//
// `npm deprecate` is a blunt instrument: it takes a semver range, it writes straight to the
// public registry, and there is no transactional undo — only running it again with an empty
// message. So everything here is about refusing to run unless the target is unambiguous.
//
// Six refusals, in order of how much damage they prevent:
//
//   1. The line must be 2.17 or later. 2.16 and earlier ship a 3.x Shell shared across every
//      pre-scheme line, so no range names one of them alone. There is no override for this.
//   2. The range must be exactly `<2NN>.x` for that line, so it cannot reach another line.
//   3. The range must match at least one published version. npm does not document what happens
//      when it matches nothing, and silently doing nothing is worse than saying so.
//   4. Every matched version must belong to this line. A belt-and-braces read of what the
//      registry actually resolved, rather than trusting the range.
//   5. `latest` must be readable at all. Not knowing whether a line is still GA is a reason to
//      stop, not a check that passed by default.
//   6. `latest` must not resolve into the range. Deprecating whatever is currently GA would warn
//      every single install.
//
// Note on prereleases: `npm deprecate` matches with `includePrerelease`, so `217.x` also covers
// `217.0.0-rc.1`. That is what we want when a line retires — its release candidates go with it.
// `npm view` does *not*, so the list this script prints is built from the full version list
// filtered on the major rather than from what `npm view pkg@217.x` resolves to. Otherwise the
// log would name the releases while the command quietly took the release candidates as well.
//
// Undo, should it ever be needed, is `npm deprecate <pkg>@<range> ""` with an empty message.
//
// Usage:
//   deprecate-release-line.js <line> <range> --verify    check only, and print the command to run
//   deprecate-release-line.js <line> <range>             as above, then npm deprecate --dry-run
//   deprecate-release-line.js <line> <range> --execute   as above, then deprecate for real
//
// `--verify` is what CI runs. Every refusal above needs only `npm view`, which is public and
// unauthenticated, so the checks can run automatically the moment a line is marked EOL — months
// before anyone retires it. The write is left to a person because `npm deprecate` cannot use
// OIDC trusted publishing, and storing a long-lived npm credential for a command that runs once
// per line is a poor trade. The run prints the exact command; an operator pastes it.

const fs = require('fs');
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

/** Everything on this line, release candidates included — what `npm deprecate` will reach. */
function versionsOnLine(versions, major) {
  return versions.filter((v) => String(v).split('.')[0] === major);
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

// npm 12 wraps a `--json` result in an array where npm 10 and 11 return the value itself. Only
// unwrap a single-element array, so a genuine list of versions is left alone.
function npmJsonValue(args) {
  const parsed = npmJson(args);

  return Array.isArray(parsed) && parsed.length === 1 ? parsed[0] : parsed;
}

/**
 * Everything the package has published, newest last. Empty when the lookup cannot answer —
 * which the caller treats the same as no match, since either way we do not know what we would
 * be deprecating.
 */
function publishedVersions(pkg) {
  let result;

  try {
    result = npmJson(['view', pkg, 'versions']);
  } catch (e) {
    return [];
  }

  return Array.isArray(result) ? result.flat() : [result].filter(Boolean);
}

/**
 * What npm itself resolves the range to. Used only to cross-check our own filtering, because
 * `npm view` resolves a range *without* `includePrerelease` while `npm deprecate` matches with
 * it — so this list is the releases on the line and never its release candidates.
 */
function rangeResolvesTo(pkg, range) {
  let result;

  try {
    result = npmJson(['view', `${ pkg }@${ range }`, 'version']);
  } catch (e) {
    return [];
  }

  return Array.isArray(result) ? result.flat() : [result].filter(Boolean);
}

/**
 * Every refusal for one package, and the command that would retire it. Reaching the end means
 * the package is safe to deprecate; anything else exits the process.
 *
 * Nothing here writes, so the whole set can be checked before the first write — see the caller.
 */
function preflight(pkg, line, range, major) {
  const message = `Rancher ${ line } has reached end of life. Use a supported line, for example ${ pkg }@latest.`;

  // What deprecate will actually touch: everything on the line, release candidates included
  const versions = versionsOnLine(publishedVersions(pkg), major);

  if (!versions.length) {
    fail(`${ pkg }@${ range } matched no published version, or the registry could not be reached. Nothing to deprecate — check the line really published under this scheme before retiring it.`);
  }

  const strays = versionsOutsideLine(rangeResolvesTo(pkg, range), major);

  if (strays.length) {
    fail(`${ pkg }@${ range } resolved to versions outside ${ line }: ${ strays.join(', ') }`);
  }

  const latest = npmJsonValue(['view', pkg, 'dist-tags'])?.latest;

  // A missing `latest` means the refusal below cannot be evaluated, not that it passed
  if (!latest) {
    fail(`could not read ${ pkg }@latest from the registry, so there is no way to tell whether ${ line } is still the GA line.`);
  }

  if (latestIsInRange(latest, major)) {
    fail(`${ pkg }@latest is ${ latest }, which is inside ${ range }. ${ line } still looks like the GA line — deprecating it would warn every install.`);
  }

  console.log(`${ pkg }: ${ versions.length } version(s) on ${ line } — ${ versions.join(', ') }`);
  console.log(`  latest is ${ latest }, outside the range`);

  return {
    pkg, message, command: `npm deprecate "${ pkg }@${ range }" "${ message }"`
  };
}

/** The write. Only called once every package has cleared preflight. */
function deprecatePackage({ pkg, message, command }, range, execute) {
  console.log(`  ${ command }${ execute ? '' : ' --dry-run' }`);

  const args = ['deprecate', `${ pkg }@${ range }`, message];

  if (!execute) {
    args.push('--dry-run');
  }

  execFileSync('npm', args, { stdio: 'inherit' });
}

module.exports = {
  SCHEME_FROM_MINOR, validateTarget, versionsOnLine, versionsOutsideLine, latestIsInRange, preflight, deprecatePackage, publishedVersions, rangeResolvesTo
};

if (require.main === module) {
  const [line, range] = process.argv.slice(2);
  let mode = 'dry-run';

  if (process.argv.includes('--verify')) {
    mode = 'verify';
  } else if (process.argv.includes('--execute')) {
    mode = 'execute';
  }

  if (!line || !range) {
    fail('Usage: deprecate-release-line.js <line> <range> [--verify|--execute]');
  }

  let major;

  try {
    major = validateTarget(line, range);
  } catch (e) {
    fail(e.message);
  }

  const heading = {
    verify:    `Checking whether ${ line } (${ range }) can be retired`,
    'dry-run': `Dry run — would deprecate ${ line } (${ range })`,
    execute:   `Deprecating ${ line } (${ range })`
  };

  console.log(heading[mode]);

  // Every package clears every refusal before any of them is written. `npm deprecate` has no
  // transactional undo, so checking and writing one package at a time would leave the first
  // deprecated and the second refused — a half-retired line, by hand to unpick.
  const checked = PACKAGES.map((pkg) => preflight(pkg, line, range, major));

  if (mode === 'verify') {
    console.log(`Every check passed for ${ line }. To retire it, run:`);
    checked.forEach(({ command }) => console.log(`  ${ command }`));
  } else {
    checked.forEach((entry) => deprecatePackage(entry, range, mode === 'execute'));
  }

  const commands = checked.map(({ command }) => command);

  // Picked up by the workflow and put in the job summary, so a run that found a retired line
  // says exactly what to run rather than leaving someone to reconstruct it. Appended rather
  // than written, because more than one line can retire in a single change.
  if (mode === 'verify' && process.env.DEPRECATE_COMMANDS_FILE) {
    fs.appendFileSync(process.env.DEPRECATE_COMMANDS_FILE, `${ commands.join('\n') }\n`);
  }
}

/* eslint-enable no-console */
