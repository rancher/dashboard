/**
 * Reads the retries out of a Cypress job's log.
 *
 * `cypress/support/e2e.ts` prints every failed attempt of a test as `(Attempt <n> of <total>) <title>` followed by the
 * spec on the next line (see `cypress/support/utils/retry-logging.ts`), and `scripts/e2e-stall-watchdog` reports each
 * time Cypress stalled.
 */

const TIMESTAMP = /^\d{4}-\d\d-\d\dT[\d:.]+Z /;
// eslint-disable-next-line no-control-regex
const COLOR = /\x1b\[[0-9;]*m/g;
const ATTEMPT = /^\s*\(Attempt (\d+) of (\d+)\) (.+?)\s*$/;
const SPEC = /^\s*(cypress\/\S+\.spec\.ts)\s*$/;
const STALL = /\[watchdog\] No Cypress output for \d+s - stall detected/;

/**
 * @param {string} log the job's log, as the GitHub API returns it
 * @returns {{ stalls: number, tests: { spec: string, title: string, failed: number[], attempts: number, passed: boolean }[] }}
 *   every test that failed an attempt, with the attempts it failed, and whether it passed a later one
 */
function parseRetries(log) {
  const lines = log.split('\n').map((line) => line.replace(TIMESTAMP, '').replace(COLOR, ''));
  const tests = new Map();
  let stalls = 0;

  lines.forEach((line, i) => {
    if (STALL.test(line)) {
      stalls++;
    }

    const attempt = line.match(ATTEMPT);
    const spec = attempt && (lines[i + 1] || '').match(SPEC);

    if (!spec) {
      return;
    }

    const key = `${ spec[1] }\n${ attempt[3] }`;
    const test = tests.get(key) || {
      spec: spec[1], title: attempt[3], failed: [], attempts: Number(attempt[2])
    };

    if (!test.failed.includes(Number(attempt[1]))) {
      test.failed.push(Number(attempt[1]));
    }
    tests.set(key, test);
  });

  return {
    stalls,
    tests: [...tests.values()].map((test) => ({
      ...test,
      failed: test.failed.sort((a, b) => a - b),
      passed: !test.failed.includes(test.attempts)
    })),
  };
}

module.exports = { parseRetries };
