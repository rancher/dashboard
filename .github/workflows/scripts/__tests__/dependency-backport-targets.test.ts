/* eslint-disable @typescript-eslint/no-var-requires */
// Unit tests for dependency-backport-targets.js, which picks the release branches that receive
// automatic dependency backports.
const { parseReleaseBranch, getBackportTargets } = require('../dependency-backport-targets');

const branch = (version: string, codeFreeze = false) => ({ milestone: { version, codeFreeze } });

describe('parseReleaseBranch', () => {
  it.each([
    ['release-2.16', [2, 16]],
    ['release-3.0', [3, 0]],
    ['master', null],
    ['release-2.16-hotfix', null],
    ['release-2', null],
    ['', null],
    [undefined, null],
  ])('parses %p as %p', (name, expected) => {
    expect(parseReleaseBranch(name)).toStrictEqual(expected);
  });
});

describe('getBackportTargets', () => {
  const metadata = {
    branches: {
      master:         branch('v2.17.0'),
      'release-2.16': branch('v2.16.1'),
      'release-2.15': branch('v2.15.5'),
      'release-2.9':  branch('v2.9.9'),
    }
  };

  it('returns the first backport branch and later release branches, but not master', () => {
    expect(getBackportTargets(metadata, 'release-2.16')).toStrictEqual([
      {
        branch: 'release-2.16', milestone: 'v2.16.1', codeFreeze: false
      },
    ]);
  });

  it('includes release branches added after the first backport branch', () => {
    const future = {
      branches: {
        ...metadata.branches, 'release-2.17': branch('v2.17.1'), 'release-3.0': branch('v3.0.1')
      }
    };

    expect(getBackportTargets(future, 'release-2.16').map(({ branch }: { branch: string }) => branch)).toStrictEqual(['release-2.16', 'release-2.17', 'release-3.0']);
  });

  it('compares minor versions numerically', () => {
    expect(getBackportTargets(metadata, 'release-2.10').map(({ branch }: { branch: string }) => branch)).toStrictEqual(['release-2.15', 'release-2.16']);
  });

  it('reports a branch in code freeze', () => {
    const frozen = { branches: { 'release-2.16': branch('v2.16.1', true) } };

    expect(getBackportTargets(frozen, 'release-2.16')).toStrictEqual([
      {
        branch: 'release-2.16', milestone: 'v2.16.1', codeFreeze: true
      },
    ]);
  });

  it('skips a release branch that is EOL', () => {
    const eol = { branches: { 'release-2.16': { milestone: { version: 'v2.16.9', eol: true } }, 'release-2.17': branch('v2.17.1') } };

    expect(getBackportTargets(eol, 'release-2.16').map(({ branch }: { branch: string }) => branch)).toStrictEqual(['release-2.17']);
  });

  it('skips a release branch without a milestone', () => {
    expect(getBackportTargets({ branches: { 'release-2.16': {} } }, 'release-2.16')).toStrictEqual([]);
  });

  it.each([
    ['no branches property', {}],
    ['null metadata', null],
  ])('returns no targets for %s', (_desc, input) => {
    expect(getBackportTargets(input, 'release-2.16')).toStrictEqual([]);
  });

  it('throws when the first backport branch is not a release branch', () => {
    expect(() => getBackportTargets(metadata, 'master')).toThrow("First backport branch 'master' is not a release-X.Y branch");
  });
});
