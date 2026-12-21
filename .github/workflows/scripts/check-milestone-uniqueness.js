#!/usr/bin/env node
/* eslint-disable no-console */

// Fails when two branches in branches-metadata.json claim the same milestone.
//
// This is a real defect that a branch cut recreates every time unless someone catches it: when
// `release-2.16` is cut, both it and `master` claim `v2.16.0` until master's milestone is rolled.
// `/backport v2.16.0` then resolves to two branches and can target neither, and the backport
// automation has no way to tell which was meant.
//
// Rolling master's milestone is part of the same manual edit that appends the new line, so this
// check exists to make forgetting it loud rather than discovered weeks later.
//
// Every entry is checked, including a patch branch such as `release-2.17.1` if one is ever
// given an entry. That is deliberate rather than an oversight: a patch branch sharing its
// line's milestone is exactly the ambiguity this check exists to catch, because /backport has
// to resolve a milestone to one branch. Elsewhere in the release tooling patch branches are
// filtered out, since they are not release lines and carry no versioning of their own.
//
// Usage:
//   check-milestone-uniqueness.js [path to branches-metadata.json]

const fs = require('fs');
const path = require('path');

const file = process.argv[2] || path.resolve(__dirname, '../../..', 'branches-metadata.json');

let metadata;

try {
  metadata = JSON.parse(fs.readFileSync(file, 'utf8'));
} catch (e) {
  console.error(`::error::could not read ${ file }: ${ e.message }`);
  process.exit(1);
}

const byMilestone = {};

for (const [branch, data] of Object.entries(metadata.branches || {})) {
  const milestone = data?.milestone?.version;

  if (!milestone) {
    console.error(`::error::"${ branch }" has no milestone.version`);
    process.exit(1);
  }

  byMilestone[milestone] = byMilestone[milestone] || [];
  byMilestone[milestone].push(branch);
}

const clashes = Object.entries(byMilestone).filter(([, branches]) => branches.length > 1);

if (clashes.length) {
  for (const [milestone, branches] of clashes) {
    console.error(`::error::milestone ${ milestone } is claimed by ${ branches.join(' and ') }. A milestone has to resolve to one branch, or /backport ${ milestone } can target neither.`);
  }

  console.error('If a line has just been branched, roll master\'s milestone to the next version in the same change.');
  process.exit(1);
}

console.log(`${ Object.keys(byMilestone).length } branches, every milestone unique`);

/* eslint-enable no-console */
