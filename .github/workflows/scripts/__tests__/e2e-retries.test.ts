/* eslint-disable @typescript-eslint/no-var-requires */
const { parseRetries } = require('../e2e-retries');

const log = (...lines: string[]) => lines.map((line) => `2026-11-20T20:49:17.4451281Z ${ line }`).join('\n');
const attempt = (n: number, title: string, spec = 'cypress/e2e/tests/pages/home.spec.ts') => [
  '',
  `  (Attempt ${ n } of 3) ${ title }`,
  `  ${ spec }`,
  '      AssertionError: expected false to equal true',
];

describe('parseRetries', () => {
  it('reports nothing for a log without failed attempts', () => {
    expect(parseRetries(log('  Running:  home.spec.ts (1 of 1)', '  ✓ loads'))).toStrictEqual({ stalls: 0, tests: [] });
  });

  it('reports a test that passed after failing an attempt', () => {
    expect(parseRetries(log(...attempt(1, 'Home > loads')))).toStrictEqual({
      stalls: 0,
      tests:  [{
        spec: 'cypress/e2e/tests/pages/home.spec.ts', title: 'Home > loads', failed: [1], attempts: 3, passed: true
      }],
    });
  });

  it('reports a test that failed every attempt', () => {
    const { tests } = parseRetries(log(...attempt(1, 'Home > loads'), ...attempt(2, 'Home > loads'), ...attempt(3, 'Home > loads')));

    expect(tests).toStrictEqual([{
      spec: 'cypress/e2e/tests/pages/home.spec.ts', title: 'Home > loads', failed: [1, 2, 3], attempts: 3, passed: false
    }]);
  });

  it('keeps tests with the same title in different specs apart', () => {
    const { tests } = parseRetries(log(...attempt(1, 'loads', 'cypress/e2e/tests/a.spec.ts'), ...attempt(1, 'loads', 'cypress/e2e/tests/b.spec.ts')));

    expect(tests.map((t: { spec: string }) => t.spec)).toStrictEqual(['cypress/e2e/tests/a.spec.ts', 'cypress/e2e/tests/b.spec.ts']);
  });

  it('counts an attempt once when the stall watchdog reruns its spec', () => {
    const { tests } = parseRetries(log(...attempt(1, 'Home > loads'), ...attempt(1, 'Home > loads')));

    expect(tests[0].failed).toStrictEqual([1]);
  });

  it('ignores an attempt line that is not followed by its spec', () => {
    expect(parseRetries(log('  (Attempt 1 of 3) Home > loads', '  ✓ Home > loads')).tests).toStrictEqual([]);
  });

  it('reads lines that carry terminal colors', () => {
    const { tests } = parseRetries(log('\u001b[31m  (Attempt 2 of 3) Home > loads\u001b[39m', '\u001b[90m  cypress/e2e/tests/pages/home.spec.ts\u001b[39m'));

    expect(tests[0].failed).toStrictEqual([2]);
  });

  it('counts the stalls the watchdog reports', () => {
    expect(parseRetries(log('[watchdog] No Cypress output for 1200s - stall detected', '[watchdog] Retrying once: cypress run')).stalls).toStrictEqual(1);
  });
});
