/* eslint-disable @typescript-eslint/no-var-requires */
// Unit tests for .github/workflows/scripts/extension-workflows-slack-message.sh, which builds the
// nightly extension workflows Slack message. On a normal night it must send the message the
// workflow sent before it moved into this script (only the "succeeded" typo fixed); during a
// branch cut it marks the jobs that cannot pass as expected.
const { execFileSync } = require('child_process');
const path = require('path');

const REPO_ROOT = path.resolve(__dirname, '../../../..');
const SCRIPT = path.join(REPO_ROOT, '.github/workflows/scripts/extension-workflows-slack-message.sh');

const EXPECTED = ['creators-shipped-worflows-checks', 'test-release-shell-pkg-master', 'test-release-creators-pkg-master'];
const JOBS = [
  'creators-shipped-worflows-checks',
  'test-extensions-creators-and-update-paths',
  'retrieve-tags-master',
  'test-build-extension-charts-master',
  'test-build-extension-catalog-master',
  'test-release-shell-pkg-master',
  'test-release-creators-pkg-master',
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

const message = (results: Record<string, string>, env: Record<string, string> = {}): string => {
  const baseEnv = { ...process.env };

  ['MID_CUT', 'MID_CUT_EXPECTED', 'LINE', 'SHELL_VERSION', 'DAYS', 'ESCALATE', 'PR_URL'].forEach((key) => delete baseEnv[key]);

  const args = JOBS.map((job) => `${ job }=${ results[job] ?? 'success' }`);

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
      expect(message({ 'retrieve-tags-master': 'failure' })).toStrictEqual([
        '\\nWorkflows testing for extensions failed! ❌',
        status('creators-shipped-worflows-checks', 'success ✅'),
        status('test-extensions-creators-and-update-paths', 'success ✅'),
        status('retrieve-tags-master', 'failure ❌'),
        status('test-build-extension-charts-master', 'success ✅'),
        status('test-build-extension-catalog-master', 'success ✅'),
        status('test-release-shell-pkg-master', 'success ✅'),
        status('test-release-creators-pkg-master', 'success ✅'),
      ].join(''));
    });

    it('reports a job with no status as something going wrong', () => {
      const output = message({ 'test-build-extension-charts-master': '' });

      expect(output.startsWith('\\nSomething went wrong during the workflows testing! ⭕ ')).toStrictEqual(true);
      expect(output).toContain(status('test-build-extension-charts-master', ' NO JOB STATUS! ⭕'));
    });

    it('reports a failure in a job only expected to fail during a cut as a failure', () => {
      const output = message(expectedFailures, { MID_CUT_EXPECTED: EXPECTED.join(',') });

      expect(output.startsWith('\\nWorkflows testing for extensions failed! ❌ ')).toStrictEqual(true);
      expect(output).toContain(status('test-release-shell-pkg-master', 'failure ❌'));
      expect(output).not.toContain('🔶');
    });
  });

  describe('a night during a branch cut', () => {
    it('marks the jobs that cannot pass as expected and links the master bump', () => {
      expect(message(expectedFailures, MID_CUT_ENV)).toStrictEqual([
        '\\nWorkflows testing for extensions: mid branch cut 🔶',
        status('creators-shipped-worflows-checks', 'failure 🔶'),
        status('test-extensions-creators-and-update-paths', 'success ✅'),
        status('retrieve-tags-master', 'success ✅'),
        status('test-build-extension-charts-master', 'success ✅'),
        status('test-build-extension-catalog-master', 'success ✅'),
        status('test-release-shell-pkg-master', 'failure 🔶'),
        status('test-release-creators-pkg-master', 'failure 🔶'),
        ` \\n::: 🔶 release-2.17 is cut, master is still on 217.0.0-rc.1. Expected until the master bump merges: ${ PR_URL }`,
      ].join(''));
    });

    it('still reports another job failing as a failure', () => {
      const output = message({ ...expectedFailures, 'test-build-extension-catalog-master': 'failure' }, MID_CUT_ENV);

      expect(output.startsWith('\\nWorkflows testing for extensions failed! ❌ ')).toStrictEqual(true);
      expect(output).toContain(status('test-build-extension-catalog-master', 'failure ❌'));
      expect(output).toContain(status('test-release-shell-pkg-master', 'failure 🔶'));
      expect(output).toContain(`Expected until the master bump merges: ${ PR_URL }`);
    });

    it('still reports a job with no status as something going wrong', () => {
      const output = message({ ...expectedFailures, 'retrieve-tags-master': '' }, MID_CUT_ENV);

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

      expect(output).toContain(status('test-release-shell-pkg-master', 'success ✅'));
      expect(output).toContain(status('creators-shipped-worflows-checks', 'failure 🔶'));
    });

    it('never puts a double quote in the message, which the payload is built around', () => {
      const output = message({ ...expectedFailures, 'retrieve-tags-master': 'failure' }, MID_CUT_ENV);

      expect(output).not.toContain('"');
    });
  });
});
