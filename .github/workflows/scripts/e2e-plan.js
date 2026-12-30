#!/usr/bin/env node

/**
 * Plans the e2e shards.
 *
 * `e2e-plan.js` prints the `matrix` output of the plan job: one entry per shard, with the specs it runs in order and the
 * feature groups they come from. `e2e-plan.js --table` prints the same plan for a person.
 *
 * It reads `E2E_GROUPS` (`{ "roles": [{ "username", "tag" }], "features": [["@tag", ...]], "optional": ["@tag"] }`) and the
 * measured seconds per spec in `e2e-spec-timings.json`, which `e2e-spec-timings.js` refreshes.
 *
 * It needs no installed packages, so the shards can start without waiting for an install. `e2e-plan.test.ts` checks that
 * it finds the same specs as @cypress/grep.
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..', '..');
const TESTS_DIR = 'cypress/e2e/tests';
// The order cypress/base-config.ts runs them in, without `setup`, which every shard runs first
const TEST_DIRS = ['priority', 'components', 'pages', 'navigation', 'global-ui', 'features', 'extensions'];
const TIMINGS_FILE = path.join(__dirname, 'e2e-spec-timings.json');
const EXCLUDED_TAG = '@jenkins';
const MAX_SHARD_SECONDS = 280;
const SMALL_GROUP_SECONDS = 100;
const UNMEASURED_SPEC_SECONDS = 45;

// Like @cypress/grep's own spec filter, this does not add a suite's tags to those of the tests inside it
const tagLists = (source) => {
  const code = source.replace(/^\s*\/\/.*$/gm, '').replace(/^\s*\/\*[\s\S]*?\*\//gm, '');

  return [...code.matchAll(/\btags:\s*\[([^\]]*)\]/g)].map(([, list]) => [...list.matchAll(/['"`]([^'"`]+)['"`]/g)].map(([, tag]) => tag));
};

// A folder's own specs come before those of any deeper folder, which is the order Cypress finds them in
const specFiles = (root) => {
  const files = [];
  const folders = fs.existsSync(root) ? [root] : [];

  for (const folder of folders) {
    const entries = fs.readdirSync(folder, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1));

    files.push(...entries.filter((e) => e.isFile() && e.name.endsWith('.spec.ts')).map((e) => path.join(folder, e.name)));
    folders.push(...entries.filter((e) => e.isDirectory()).map((e) => path.join(folder, e.name)));
  }

  return files;
};

const readSpecs = (root = ROOT) => TEST_DIRS
  .flatMap((dir) => specFiles(path.join(root, TESTS_DIR, dir)))
  .map((file) => ({ spec: path.relative(root, file).split(path.sep).join('/'), tagLists: tagLists(fs.readFileSync(file, 'utf8')) }));

const matches = (spec, roleTag, features) => spec.tagLists.some((tags) => {
  return tags.includes(roleTag) && !tags.includes(EXCLUDED_TAG) && features.some((feature) => tags.includes(feature));
});

// Specs keep their order, as one can rely on what the specs before it left behind
const slice = (specs, limit) => {
  const cut = (max) => specs.reduce((slices, s) => {
    const last = slices[slices.length - 1];

    if (last && last.seconds + s.seconds <= max) {
      last.specs.push(s.spec);
      last.seconds += s.seconds;
    } else {
      slices.push({ seconds: s.seconds, specs: [s.spec] });
    }

    return slices;
  }, []);

  const longest = Math.max(...specs.map((s) => s.seconds));
  const count = cut(Math.max(limit, longest)).length;
  let low = longest;
  let high = Math.max(limit, longest);

  while (high - low > 0.5) {
    const middle = (low + high) / 2;

    if (cut(middle).length <= count) {
      high = middle;
    } else {
      low = middle;
    }
  }

  return cut(high);
};

const grepTags = (roleTag, features) => features.map((feature) => `${ roleTag }+${ feature }`).concat(`--${ EXCLUDED_TAG }`).join(' ');

const plan = (groups, specs, timings, maxSeconds = MAX_SHARD_SECONDS) => groups.roles.flatMap(({ username, tag }) => {
  const secondsOf = (spec) => timings[username]?.[spec] ?? UNMEASURED_SPEC_SECONDS;
  const measured = groups.features
    .map((features) => {
      const timed = specs.filter((s) => matches(s, tag, features)).map(({ spec }) => ({ spec, seconds: secondsOf(spec) }));

      return {
        features, specs: timed, seconds: timed.reduce((sum, s) => sum + s.seconds, 0), optional: features.some((f) => groups.optional?.includes(f))
      };
    })
    .filter((group) => group.specs.length);

  const isSmall = (group) => !group.optional && group.seconds <= SMALL_GROUP_SECONDS;
  const small = measured.filter(isSmall);
  const pools = measured.filter((group) => !isSmall(group)).map((group) => ({ ...group, groups: [group.features] }));

  if (small.length) {
    const seen = new Set();

    pools.push({
      groups:   small.map((group) => group.features),
      specs:    small.flatMap((group) => group.specs).filter(({ spec }) => !seen.has(spec) && seen.add(spec)),
      optional: false,
    });
  }

  return pools.flatMap((pool) => {
    const shards = slice(pool.specs, maxSeconds);
    const label = pool.groups.length > 1 ? 'small groups' : pool.groups[0].join(', ');

    return shards.map((shard, index) => ({
      name:       `${ username }, ${ label }, ${ index + 1 }/${ shards.length }`,
      id:         `${ tag }${ pool.groups.length > 1 ? '-small-groups' : pool.groups[0].join('') }-${ index + 1 }`,
      username,
      groups:     pool.groups.map((features) => features.join(' ')),
      optional:   pool.optional,
      seconds:    Math.round(shard.seconds),
      setup_tags: grepTags(`${ tag }Setup`, pool.groups.flat()),
      grep_tags:  grepTags(tag, pool.groups.flat()),
      specs:      shard.specs.join(','),
    }));
  });
});

module.exports = {
  EXCLUDED_TAG, grepTags, matches, plan, readSpecs, slice, tagLists
};

if (require.main === module) {
  const shards = plan(JSON.parse(process.env.E2E_GROUPS), readSpecs(), JSON.parse(fs.readFileSync(TIMINGS_FILE, 'utf8')));

  if (process.argv[2] === '--table') {
    shards.forEach((s) => console.log(`${ String(s.seconds).padStart(5) }s ${ String(s.specs.split(',').length).padStart(3) } specs  ${ s.name }`));
  } else {
    shards.forEach((s) => console.error(`${ s.name }: ${ s.seconds }s, ${ s.specs.split(',').length } specs`));
    console.log(`matrix=${ JSON.stringify({ include: shards }) }`);
  }
}
