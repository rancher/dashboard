/* eslint-disable @typescript-eslint/no-var-requires */
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { getTestNames } = require('find-test-names');
const yaml = require('js-yaml');
const {
  grepTags, matches, plan, readSpecs, slice, tagLists
} = require('../e2e-plan');
const timings = require('../e2e-spec-timings.json');

const REPO_ROOT = path.resolve(__dirname, '../../../..');
const { jobs } = yaml.load(fs.readFileSync(path.join(REPO_ROOT, '.github/workflows/test.yaml'), 'utf8'));
const GROUPS = JSON.parse(jobs['e2e-plan'].steps.find((step: any) => step.id === 'plan').env.E2E_GROUPS);
const specs = readSpecs();
const shards = plan(GROUPS, specs, timings);

const timed = (...seconds: number[]) => seconds.map((s, i) => ({ spec: `${ i }.spec.ts`, seconds: s }));
const spec = (name: string, ...tags: string[][]) => ({ spec: name, tagLists: tags });

describe('script: e2e-plan', () => {
  describe('tagLists', () => {
    it('should return the tags of each suite and test, without those that are commented out', () => {
      const source = `
        describe('a', { tags: ['@explorer', '@adminUser'] }, () => {
          // it('b', { tags: ['@commented'] }, () => {});
          it('c', {
            tags: ["@standardUser"]
          }, () => {});
        });`;

      expect(tagLists(source)).toStrictEqual([['@explorer', '@adminUser'], ['@standardUser']]);
    });

    it('should find the tags with a role that @cypress/grep finds in every spec', () => {
      const roles = GROUPS.roles.map(({ tag }: any) => tag);
      const sorted = (lists: string[][]) => lists.filter((tags) => roles.some((role: string) => tags.includes(role))).map((tags) => [...tags].sort().join(' ')).sort();
      const different = specs.filter(({ spec, tagLists }: any) => {
        const { tests } = getTestNames(fs.readFileSync(path.join(REPO_ROOT, spec), 'utf8'));

        return sorted(tests.filter((t: any) => t.tags).map((t: any) => t.tags)).join() !== sorted(tagLists).join();
      });

      expect(specs.length).toBeGreaterThan(100);
      expect(different.map(({ spec }: any) => spec)).toStrictEqual([]);
    });
  });

  describe('matches', () => {
    it.each([
      ['a suite or test with the role and a feature', [['@adminUser', '@fleet']], true],
      ['a role and a feature on different suites or tests', [['@adminUser'], ['@fleet']], false],
      ['another feature', [['@adminUser', '@charts']], false],
      ['a test that only runs in Jenkins', [['@adminUser', '@fleet', '@jenkins']], false],
    ])('should decide on a spec with %s', (_, tags, expected) => {
      expect(matches(spec('a', ...tags), '@adminUser', ['@virtualizationMgmt', '@fleet'])).toBe(expected);
    });
  });

  describe('slice', () => {
    it('should keep the order and use as few slices as the limit allows', () => {
      expect(slice(timed(50, 50, 50, 50), 100).map((s: any) => s.specs)).toStrictEqual([['0.spec.ts', '1.spec.ts'], ['2.spec.ts', '3.spec.ts']]);
    });

    it('should even out the slices instead of filling up the first ones', () => {
      expect(slice(timed(40, 40, 40, 40, 40), 160).map((s: any) => s.seconds)).toStrictEqual([120, 80]);
    });

    it('should not cut below a spec that takes longer than the limit', () => {
      expect(slice(timed(10, 300, 10), 100).map((s: any) => s.seconds)).toStrictEqual([10, 300, 10]);
    });
  });

  describe('plan', () => {
    const groups = {
      roles: [{ username: 'admin', tag: '@adminUser' }], features: [['@charts'], ['@fleet'], ['@explorer2']], optional: ['@explorer2']
    };

    it('should run small groups together, but not with an optional one', () => {
      const planned = plan(groups, [
        spec('charts', ['@adminUser', '@charts']),
        spec('fleet', ['@adminUser', '@fleet']),
        spec('both', ['@adminUser', '@charts', '@fleet']),
        spec('explorer2', ['@adminUser', '@explorer2']),
      ], { admin: { both: 5 } });

      expect(planned.map((s: any) => [s.groups, s.optional, s.specs])).toStrictEqual([
        [['@explorer2'], true, 'explorer2'],
        [['@charts', '@fleet'], false, 'charts,both,fleet'],
      ]);
      expect(planned[1].grep_tags).toBe('@adminUser+@charts @adminUser+@fleet --@jenkins');
      expect(planned[1].setup_tags).toBe('@adminUserSetup+@charts @adminUserSetup+@fleet --@jenkins');
    });

    it('should leave out a group without specs', () => {
      expect(plan(groups, [spec('standard', ['@standardUser', '@charts'])], {})).toStrictEqual([]);
    });
  });

  describe('the plan of the Tests workflow', () => {
    it.each(GROUPS.roles.flatMap(({ username, tag }: any) => GROUPS.features.map((features: string[]) => [username, features.join(' '), tag, features])))('should run the specs of %s %s once and in order', (username, group, tag, features) => {
      const expected = specs.filter((s: any) => matches(s, tag, features)).map((s: any) => s.spec);
      const run = shards.filter((s: any) => s.username === username && s.groups.includes(group));
      const planned = run.flatMap((s: any) => s.specs.split(','));

      expect(planned).toHaveLength(new Set(planned).size);
      expect(planned.filter((s: string) => expected.includes(s))).toStrictEqual(expected);
      run.forEach((s: any) => expect(s.grep_tags).toContain(grepTags(tag, features).replace(' --@jenkins', '')));
    });

    it('should give every shard its own name and artifact', () => {
      expect(new Set(shards.map((s: any) => s.name)).size).toBe(shards.length);
      expect(new Set(shards.map((s: any) => s.id)).size).toBe(shards.length);
    });

    it('should plan the groups the e2e-test job reports', () => {
      const { role, features } = jobs['e2e-test'].strategy.matrix;

      expect({ roles: role, features }).toStrictEqual({ roles: GROUPS.roles, features: GROUPS.features });
    });
  });

  describe('the e2e-test job', () => {
    const { run } = jobs['e2e-test'].steps[0];
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-test-job-'));
    const planned = {
      include: [
        {
          name: 'one', username: 'admin', groups: ['@charts']
        },
        {
          name: 'two', username: 'admin', groups: ['@charts', '@fleet']
        },
        {
          name: 'three', username: 'standard_user', groups: ['@charts']
        },
      ]
    };

    const check = (passed: string[] | undefined, env = {}) => {
      fs.writeFileSync(path.join(dir, 'gh'), passed ? `#!/bin/bash\nprintf '%s\\n' ${ passed.map((name) => `'${ name }'`).join(' ') }\n` : '#!/bin/bash\nexit 1\n', { mode: 0o755 });

      return spawnSync('bash', ['-e', '-c', run], {
        cwd:      dir,
        encoding: 'utf8',
        env:      {
          ...process.env,
          PATH:          `${ dir }:${ process.env.PATH }`,
          LC_ALL:        'C',
          PLAN_RESULT:   'success',
          PLAN:          JSON.stringify(planned),
          SHARDS_RESULT: 'failure',
          USERNAME:      'admin',
          GROUP:         '@charts',
          OPTIONAL:      'false',
          ...env,
        }
      }).status === 0;
    };

    afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

    it.each([
      ['pass when every shard passed', true, undefined, { SHARDS_RESULT: 'success' }],
      ['pass when only shards of other groups failed', true, ['e2e-shard (two)', 'e2e-shard (one)'], {}],
      ['fail when one of its shards failed', false, ['e2e-shard (one)', 'e2e-shard (three)'], {}],
      ['fail when an optional shard failed', false, ['e2e-shard (one)'], { SHARDS_RESULT: 'success', OPTIONAL: 'true' }],
      ['pass when no shard was planned for the group', true, undefined, { GROUP: '@manager' }],
      ['fail when the plan failed', false, undefined, { PLAN_RESULT: 'failure', PLAN: '' }],
      ['fail when the plan cannot be read', false, undefined, { PLAN: 'not json' }],
      ['fail when the jobs cannot be read', false, undefined, {}],
    ])('should %s', (_, passes, passed, env) => {
      expect(check(passed, env)).toBe(passes);
    });
  });
});
