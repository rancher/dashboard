/* eslint-disable @typescript-eslint/no-var-requires */
// Unit tests for shell/scripts/release-line.sh, which decides the npm dist-tag a Shell or
// creators version publishes under. They live here rather than beside the script because Jest
// ignores shell/scripts/ (see modulePathIgnorePatterns in jest.config.js).
const { execFileSync } = require('child_process');
const path = require('path');

const SCRIPT = path.resolve(__dirname, '../../../../shell/scripts/release-line.sh');

const run = (fn: string, ...args: string[]) => execFileSync('bash', [SCRIPT, fn, ...args], { encoding: 'utf8' }).trim();

describe('release_line_from_version', () => {
  it.each([
    ['217.0.1', '2.17'],
    ['217.0.0-rc.1', '2.17'],
    ['217.0.0-alpha.0', '2.17'],
    ['218.4.2-rc.1', '2.18'],
    ['2100.0.0', '2.100'],
  ])('maps %p to the %p line', (version, expected) => {
    expect(run('release_line_from_version', version)).toStrictEqual(expected);
  });

  it.each([
    // The legacy Shell line, the throwaway version used when publishing to a local registry for
    // tests, and a Rancher-shaped string that must not be mistaken for a release-line major.
    ['3.0.16'],
    ['3.0.16-rc.1'],
    ['99.99.99'],
    ['2.17.0'],
    ['217'],
    [''],
  ])('does not read a release line out of %p', (version) => {
    expect(run('release_line_from_version', version)).toStrictEqual('');
  });
});

describe('npm_dist_tag', () => {
  it.each([
    ['217.0.1', 'rancher-2.17'],
    ['218.0.0', 'rancher-2.18'],
    ['2100.0.0', 'rancher-2.100'],
  ])('publishes release %p under %p', (version, expected) => {
    expect(run('npm_dist_tag', version)).toStrictEqual(expected);
  });

  it.each([
    // Before the line is cut only master can be building it, and master's pre-releases share
    // one tag because master is always whichever line comes next
    ['217.0.0-alpha.0', 'latest-pre-release'],
    ['217.0.0-rc.1', 'latest-pre-release'],
    ['2100.0.0-rc.1', 'latest-pre-release'],
  ])('publishes %p from master under %p', (version, expected) => {
    expect(run('npm_dist_tag', version, 'false')).toStrictEqual(expected);
  });

  it.each([
    // Once the line is cut, its branch owns its pre-releases. Sharing master's tag would let a
    // 217 release candidate overwrite a 218 one, which is the overwrite #19907 removes.
    ['217.0.0-rc.1', 'rancher-2.17-pre-release'],
    ['217.4.2-rc.3', 'rancher-2.17-pre-release'],
    ['2100.0.0-rc.1', 'rancher-2.100-pre-release'],
  ])('publishes %p from its cut release branch under %p', (version, expected) => {
    expect(run('npm_dist_tag', version, 'true')).toStrictEqual(expected);
  });

  it('never lets master and a cut release branch share a pre-release tag', () => {
    // the case that made this necessary: after the 2.17 cut, master builds 2.18
    expect(run('npm_dist_tag', '218.0.0-rc.1', 'false'))
      .not.toStrictEqual(run('npm_dist_tag', '217.1.0-rc.1', 'true'));
  });

  it('treats an unset cut flag as not cut, so a caller that forgets it keeps master behaviour', () => {
    expect(run('npm_dist_tag', '217.0.0-rc.1')).toStrictEqual('latest-pre-release');
  });

  it.each([
    // Versions from before the scheme keep the global labels. publish-shell.sh refuses to send
    // one of these to the public registry rather than letting it land on `latest` by accident.
    ['99.99.99', 'latest'],
    ['3.0.16', 'latest'],
    ['3.0.16-rc.1', 'pre-release'],
  ])('keeps the global label for %p -> %p', (version, expected) => {
    expect(run('npm_dist_tag', version)).toStrictEqual(expected);
  });

  it('keeps the global pre-scheme label even when a release branch exists', () => {
    expect(run('npm_dist_tag', '3.0.16-rc.1', 'true')).toStrictEqual('pre-release');
  });

  it('never returns latest for a release line, so only the GA line can be pointed there', () => {
    for (const version of ['217.0.1', '217.0.0-rc.1', '218.0.0', '2100.0.0']) {
      expect(run('npm_dist_tag', version)).not.toStrictEqual('latest');
    }
  });

  it('never returns an empty tag, so a publish can never fall through to npm\'s implicit latest', () => {
    for (const version of ['217.0.1', '217.0.0-rc.1', '3.0.16', '99.99.99', '2.17.0']) {
      expect(run('npm_dist_tag', version)).not.toStrictEqual('');
    }
  });
});
