/* eslint-disable @typescript-eslint/no-var-requires */
// Unit tests for .github/workflows/scripts/extension-workflows-slack-message.sh, which builds the
// nightly extension workflows Slack message. On a normal night it must send the message the
// workflow sent before it moved into this script (only the "succeeded" typo fixed, and the job
// names without their old -master suffix); during a branch cut it marks the jobs that cannot pass
// as expected.
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const jsyaml = require('js-yaml');

const REPO_ROOT = path.resolve(__dirname, '../../../..');
const SCRIPT = path.join(REPO_ROOT, '.github/workflows/scripts/extension-workflows-slack-message.sh');
const WORKFLOW = path.join(REPO_ROOT, '.github/workflows/test-extension-workflows.yml');

/** The parts of a GitHub Actions job these tests read */
interface WorkflowJob {
  if?: string;
  uses?: string;
  needs?: string | string[];
  steps?: { run?: string }[];
}

const EXPECTED = ['creators-shipped-worflows-checks', 'test-release-shell-pkg', 'test-release-creators-pkg'];
const JOBS = [
  'creators-shipped-worflows-checks',
  'test-extensions-creators-and-update-paths',
  'retrieve-tags',
  'test-build-extension-charts',
  'test-build-extension-catalog',
  'test-release-shell-pkg',
  'test-release-creators-pkg',
];

const PR_URL = 'https://github.com/rancher/dashboard/pull/1234';

const MID_CUT_ENV = {
  MID_CUT:          'true',
  MID_CUT_EXPECTED: EXPECTED.join(','),
  LINE:             '2.17',
  SHELL_VERSION:    '217.0.0-rc.1',
  DAYS:             '1',
  ESCALATE:         'false',
  PR_URL,
};

const message = (results: Record<string, string>, env: Record<string, string> = {}, extraJobs: string[] = []): string => {
  const baseEnv = { ...process.env };

  ['MID_CUT', 'MID_CUT_EXPECTED', 'LINE', 'SHELL_VERSION', 'DAYS', 'ESCALATE', 'PR_URL'].forEach((key) => delete baseEnv[key]);

  const args = [...JOBS.map((job) => `${ job }=${ results[job] ?? 'success' }`), ...extraJobs];

  return execFileSync('bash', [SCRIPT, ...args], { encoding: 'utf8', env: { ...baseEnv, ...env } });
};

const status = (job: string, text: string) => ` \\n::: Status for ${ job } job => ${ text }`;

const expectedFailures = Object.fromEntries(EXPECTED.map((job) => [job, 'failure']));

describe('extension-workflows-slack-message.sh', () => {
  describe('a normal night, which sends the same message as before', () => {
    it('reports every job passing', () => {
      expect(message({})).toStrictEqual(
        `\\nWorkflows testing for extensions succeeded! ✅${ JOBS.map((job) => status(job, 'success ✅')).join('') }`
      );
    });

    it('reports a failed job as a failure', () => {
      expect(message({ 'retrieve-tags': 'failure' })).toStrictEqual([
        '\\nWorkflows testing for extensions failed! ❌',
        status('creators-shipped-worflows-checks', 'success ✅'),
        status('test-extensions-creators-and-update-paths', 'success ✅'),
        status('retrieve-tags', 'failure ❌'),
        status('test-build-extension-charts', 'success ✅'),
        status('test-build-extension-catalog', 'success ✅'),
        status('test-release-shell-pkg', 'success ✅'),
        status('test-release-creators-pkg', 'success ✅'),
      ].join(''));
    });

    it('reports a job with no status as something going wrong', () => {
      const output = message({ 'test-build-extension-charts': '' });

      expect(output.startsWith('\\nSomething went wrong during the workflows testing! ⭕ ')).toStrictEqual(true);
      expect(output).toContain(status('test-build-extension-charts', ' NO JOB STATUS! ⭕'));
    });

    it('reports a failure in a job only expected to fail during a cut as a failure', () => {
      const output = message(expectedFailures, { MID_CUT_EXPECTED: EXPECTED.join(',') });

      expect(output.startsWith('\\nWorkflows testing for extensions failed! ❌ ')).toStrictEqual(true);
      expect(output).toContain(status('test-release-shell-pkg', 'failure ❌'));
      expect(output).not.toContain('🔶');
    });
  });

  describe('a night during a branch cut', () => {
    it('marks the jobs that cannot pass as expected and links the master bump', () => {
      expect(message(expectedFailures, MID_CUT_ENV)).toStrictEqual([
        '\\nWorkflows testing for extensions: mid branch cut 🔶',
        status('creators-shipped-worflows-checks', 'failure 🔶'),
        status('test-extensions-creators-and-update-paths', 'success ✅'),
        status('retrieve-tags', 'success ✅'),
        status('test-build-extension-charts', 'success ✅'),
        status('test-build-extension-catalog', 'success ✅'),
        status('test-release-shell-pkg', 'failure 🔶'),
        status('test-release-creators-pkg', 'failure 🔶'),
        ` \\n::: 🔶 release-2.17 is cut, master is still on 217.0.0-rc.1. Expected until the master bump merges: ${ PR_URL }`,
      ].join(''));
    });

    it('still reports another job failing as a failure', () => {
      const output = message({ ...expectedFailures, 'test-build-extension-catalog': 'failure' }, MID_CUT_ENV);

      expect(output.startsWith('\\nWorkflows testing for extensions failed! ❌ ')).toStrictEqual(true);
      expect(output).toContain(status('test-build-extension-catalog', 'failure ❌'));
      expect(output).toContain(status('test-release-shell-pkg', 'failure 🔶'));
      expect(output).toContain(`Expected until the master bump merges: ${ PR_URL }`);
    });

    it('still reports a job with no status as something going wrong', () => {
      const output = message({ ...expectedFailures, 'retrieve-tags': '' }, MID_CUT_ENV);

      expect(output.startsWith('\\nSomething went wrong during the workflows testing! ⭕ ')).toStrictEqual(true);
      expect(output).toContain('release-2.17 is cut');
    });

    it('says the cut is overdue once it has waited too long', () => {
      const output = message(expectedFailures, {
        ...MID_CUT_ENV, DAYS: '6', ESCALATE: 'true'
      });

      expect(output.startsWith('\\nWorkflows testing for extensions: mid branch cut overdue, 6 days 🚨 ')).toStrictEqual(true);
    });

    it('names the pull request branch when no link was found', () => {
      const output = message(expectedFailures, { ...MID_CUT_ENV, PR_URL: '' });

      expect(output).toContain('Expected until the master bump merges: the release-line/2.17-master pull request');
    });

    it('reports an expected job that passed anyway as passing', () => {
      const output = message({ 'creators-shipped-worflows-checks': 'failure' }, MID_CUT_ENV);

      expect(output).toContain(status('test-release-shell-pkg', 'success ✅'));
      expect(output).toContain(status('creators-shipped-worflows-checks', 'failure 🔶'));
    });

    it('never puts a double quote in the message, which the payload is built around', () => {
      const output = message({ ...expectedFailures, 'retrieve-tags': 'failure' }, MID_CUT_ENV);

      expect(output).not.toContain('"');
    });
  });

  describe('master\'s scheduled night, which starts the release branches', () => {
    const withDispatch = (result: string, results: Record<string, string> = {}, env: Record<string, string> = {}) => message(results, env, [`dispatch-release-branches=${ result }`]);

    it('adds the dispatch job\'s status and keeps the success headline', () => {
      expect(withDispatch('success')).toStrictEqual(
        `\\nWorkflows testing for extensions succeeded! ✅${ [...JOBS, 'dispatch-release-branches'].map((job) => status(job, 'success ✅')).join('') }`
      );
    });

    it('reports the dispatch failing as a failure', () => {
      const output = withDispatch('failure');

      expect(output.startsWith('\\nWorkflows testing for extensions failed! ❌ ')).toStrictEqual(true);
      expect(output).toContain(status('dispatch-release-branches', 'failure ❌'));
    });

    it('reports the dispatch failing as a failure during a branch cut too, as it is not expected to fail', () => {
      const output = withDispatch('failure', expectedFailures, MID_CUT_ENV);

      expect(output.startsWith('\\nWorkflows testing for extensions failed! ❌ ')).toStrictEqual(true);
      expect(output).toContain(status('dispatch-release-branches', 'failure ❌'));
    });
  });

  describe('the nightly workflow that calls it', () => {
    const workflow = jsyaml.load(fs.readFileSync(WORKFLOW, 'utf8'));
    const jobs: Record<string, WorkflowJob> = workflow.jobs;
    const step = workflow.jobs['slack-message'].steps.find((s: { run?: string }) => s.run?.includes('extension-workflows-slack-message.sh'));
    const passed = [...step.run.matchAll(/"([a-z0-9-]+)=\$\{/g)].map((match) => match[1]);

    it('passes a status for every job, named by its job id', () => {
      expect([...passed].sort()).toStrictEqual(Object.keys(workflow.jobs).filter((job) => !['slack-message', 'detect-mid-cut'].includes(job)).sort());
    });

    it('only expects jobs it passes to fail during a branch cut', () => {
      const expected = step.env.MID_CUT_EXPECTED.split(',');

      expect(expected.filter((job: string) => !passed.includes(job))).toStrictEqual([]);
    });

    it('sends the branch the run was started on, not a fixed one', () => {
      expect(step.env.BRANCH).toMatch(/^\$\{\{ github\.ref_name \}\}$/);
      expect(step.run).toMatch(/\{\\"branch\\": \\"\$\{BRANCH\}\\"/);
    });

    it('never expands the ref name inside a script, where a branch name could run as shell', () => {
      const scripts = Object.values(jobs).flatMap((job) => (job.steps || []).map((s) => s.run || ''));

      expect(scripts.filter((run) => run.includes('github.ref_name'))).toStrictEqual([]);
    });

    it('only retrieves the tags on a branch, as the charts release is not a dry run on a tag', () => {
      expect(jobs['retrieve-tags'].if).toContain('github.ref_type == \'branch\'');
    });

    it('starts no publish path without the tags job', () => {
      const withoutTags = Object.entries(jobs).filter(([, job]) => job.uses && ![job.needs].flat().includes('retrieve-tags'));

      expect(withoutTags.map(([id]) => id)).toStrictEqual([]);
    });
  });
});
