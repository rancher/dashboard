/* eslint-disable @typescript-eslint/no-var-requires */
const { collect, parseSpecSeconds } = require('../e2e-spec-timings');

const SPECS = [
  'cypress/e2e/tests/setup/rancher-setup.spec.ts',
  'cypress/e2e/tests/pages/fleet/index.spec.ts',
  'cypress/e2e/tests/pages/fleet/gitrepo.spec.ts',
  'cypress/e2e/tests/pages/manager/index.spec.ts',
  'cypress/e2e/tests/navigation/header.spec.ts',
];

const at = (second: number, text: string) => `2026-12-27T10:${ String(Math.floor(second / 60)).padStart(2, '0') }:${ String(second % 60).padStart(2, '0') }.1234567Z ${ text }`;
const running = (second: number, spec: string, n: number, of: number) => at(second, `\x1b[90m  Running:\x1b[39m  \x1b[36m${ spec }\x1b[39m    (${ n } of ${ of })`);
const finished = (second: number) => at(second, '  (Run Finished)');
const log = (...lines: string[]) => lines.join('\n');

describe('script: e2e-spec-timings', () => {
  describe('parseSpecSeconds', () => {
    it('should time each spec up to the next one, and leave out the setup run before them', () => {
      expect(parseSpecSeconds(log(
        running(0, 'rancher-setup.spec.ts', 1, 1), finished(40),
        running(60, 'pages/fleet/gitrepo.spec.ts', 1, 2), running(110, 'navigation/header.spec.ts', 2, 2), finished(130),
      ), SPECS)).toStrictEqual({ 'cypress/e2e/tests/pages/fleet/gitrepo.spec.ts': 50, 'cypress/e2e/tests/navigation/header.spec.ts': 20 });
    });

    it('should tell specs of the same name apart by the specs they ran with', () => {
      expect(parseSpecSeconds(log(
        running(0, 'gitrepo.spec.ts', 1, 2), running(10, 'index.spec.ts', 2, 2), finished(30),
      ), SPECS)).toStrictEqual({ 'cypress/e2e/tests/pages/fleet/gitrepo.spec.ts': 10, 'cypress/e2e/tests/pages/fleet/index.spec.ts': 20 });
    });

    it('should ignore a run that did not finish', () => {
      expect(parseSpecSeconds(log(running(0, 'gitrepo.spec.ts', 1, 1)), SPECS)).toStrictEqual({});
    });
  });

  describe('collect', () => {
    it('should take the median per user, from the old and the new job names', () => {
      const gitrepo = (seconds: number) => log(running(0, 'pages/fleet/gitrepo.spec.ts', 1, 1), finished(seconds));

      expect(collect([
        { job: 'e2e-test (admin, @adminUser, @fleet)', log: gitrepo(10) },
        { job: 'e2e-shard (admin, @fleet, 1/2)', log: gitrepo(50) },
        { job: 'e2e-shard (admin, @fleet, 1/2)', log: gitrepo(20) },
        { job: 'e2e-shard (standard_user, small groups, 1/1)', log: gitrepo(5) },
        { job: 'a11y-test', log: gitrepo(99) },
      ], SPECS)).toStrictEqual({
        admin:         { 'cypress/e2e/tests/pages/fleet/gitrepo.spec.ts': 20 },
        standard_user: { 'cypress/e2e/tests/pages/fleet/gitrepo.spec.ts': 5 },
      });
    });
  });
});
