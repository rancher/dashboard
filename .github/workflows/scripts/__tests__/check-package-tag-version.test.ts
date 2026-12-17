/* eslint-disable @typescript-eslint/no-var-requires */
// Unit tests for .github/workflows/scripts/check-package-tag-version.sh, the only gate between a
// pushed tag and an npm publish. It is driven here against throwaway git repositories: each one
// holds a copy of the script, the package.json files it reads, and remote-tracking refs standing
// in for the branches on origin.
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const REPO_ROOT = path.resolve(__dirname, '../../../..');
const GATE = path.join(REPO_ROOT, '.github/workflows/scripts/check-package-tag-version.sh');
const RELEASE_LINE = path.join(REPO_ROOT, 'shell/scripts/release-line.sh');

interface Fixture {
  shellVersion?: string;
  creatorsVersion?: string;
  /** what master's milestone in branches-metadata.json claims it is building */
  masterMilestone?: string;
  /** branches on origin whose tip is the commit being tagged */
  containing?: string[];
  /** branches that exist on origin but sit behind that commit */
  behind?: string[];
  /** create the tag on HEAD, rather than leaving the script to fall back to it */
  tag?: string;
  /** create the tag on the earlier commit, so the tag and HEAD resolve to different branches */
  tagBehind?: string;
}

const repos: string[] = [];

const makeRepo = (fixture: Fixture = {}): string => {
  const {
    shellVersion = '217.0.0',
    creatorsVersion = '217.0.0',
    masterMilestone = 'v2.18.0',
    containing = ['master'],
    behind = [],
    tag,
    tagBehind,
  } = fixture;

  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'tag-check-'));

  repos.push(repo);

  fs.mkdirSync(path.join(repo, '.github/workflows/scripts'), { recursive: true });
  fs.mkdirSync(path.join(repo, 'shell/scripts'), { recursive: true });
  fs.mkdirSync(path.join(repo, 'creators/extension'), { recursive: true });

  fs.copyFileSync(GATE, path.join(repo, '.github/workflows/scripts/check-package-tag-version.sh'));
  fs.copyFileSync(RELEASE_LINE, path.join(repo, 'shell/scripts/release-line.sh'));
  fs.writeFileSync(path.join(repo, 'shell/package.json'), JSON.stringify({ name: '@rancher/shell', version: shellVersion }));
  fs.writeFileSync(path.join(repo, 'creators/extension/package.json'), JSON.stringify({ name: '@rancher/create-extension', version: creatorsVersion }));
  fs.writeFileSync(path.join(repo, 'branches-metadata.json'), JSON.stringify({ branches: { master: { milestone: { version: masterMilestone } } } }));

  const git = (...args: string[]) => execFileSync('git', args, {
    cwd: repo, encoding: 'utf8', stdio: 'pipe'
  }).trim();

  git('init', '-q', '-b', 'master');
  git('config', 'user.email', 'tests@rancher.invalid');
  git('config', 'user.name', 'tests');
  git('commit', '-q', '--allow-empty', '-m', 'before the tag');

  const earlier = git('rev-parse', 'HEAD');

  git('add', '-A');
  git('commit', '-q', '-m', 'the commit being tagged');

  const head = git('rev-parse', 'HEAD');

  containing.forEach((branch) => git('update-ref', `refs/remotes/origin/${ branch }`, head));
  behind.forEach((branch) => git('update-ref', `refs/remotes/origin/${ branch }`, earlier));

  if (tag) {
    git('tag', tag, head);
  }

  if (tagBehind) {
    git('tag', tagBehind, earlier);
  }

  return repo;
};

const runGate = (repo: string, tag?: string): { code: number, output: string } => {
  const script = path.join(repo, '.github/workflows/scripts/check-package-tag-version.sh');
  // cwd matters as much as the script's own path: the script reads its package.json files
  // relative to where it lives, but asks git about the repository it is run from.
  const options = {
    cwd: repo, encoding: 'utf8', env: { ...process.env, TAG: tag ?? '' }
  };

  try {
    return { code: 0, output: execFileSync('bash', [script], options) };
  } catch (e: any) {
    return { code: e.status, output: `${ e.stdout ?? '' }${ e.stderr ?? '' }` };
  }
};

afterAll(() => repos.forEach((repo) => fs.rmSync(repo, { recursive: true, force: true })));

describe('check-package-tag-version.sh', () => {
  describe('the tag itself', () => {
    it('refuses to run without a TAG', () => {
      const { code, output } = runGate(makeRepo());

      expect(code).toStrictEqual(1);
      expect(output).toContain('You need to set the TAG variable first');
    });

    it('refuses a tag naming a package it does not publish', () => {
      const { code, output } = runGate(makeRepo(), 'rancher-components-pkg-v217.0.0');

      expect(code).toStrictEqual(1);
      expect(output).toContain('something went wrong with the tagging or versioning');
    });

    it('refuses a tag whose version is not the one the package would publish', () => {
      const repo = makeRepo({ shellVersion: '217.0.1', containing: ['master', 'release-2.17'] });
      const { code, output } = runGate(repo, 'shell-pkg-v217.0.0');

      expect(code).toStrictEqual(1);
      expect(output).toContain('Version mismatch');
      expect(output).toContain('217.0.1 vs tag: 217.0.0');
    });
  });

  describe('the version has to name a release line', () => {
    it.each([
      // the legacy 3.x Shell, a pre-scheme pre-release, the throwaway version used when
      // publishing to a local registry, and a Rancher version mistaken for a package version
      ['3.0.17'],
      ['3.0.17-rc.1'],
      ['99.99.99'],
      ['2.17.0'],
    ])('refuses %p, which names none', (version) => {
      const repo = makeRepo({ shellVersion: version, containing: ['master', 'release-2.17'] });
      const { code, output } = runGate(repo, `shell-pkg-v${ version }`);

      expect(code).toStrictEqual(1);
      expect(output).toContain('does not name a release line');
    });
  });

  describe('publishing from a release branch', () => {
    it('accepts a stable version tagged on the branch for its line', () => {
      const repo = makeRepo({ containing: ['release-2.17'], behind: ['master'] });
      const { code, output } = runGate(repo, 'shell-pkg-v217.0.0');

      expect(code).toStrictEqual(0);
      expect(output).toContain('shell 217.0.0 is published from release-2.17');
    });

    it('accepts the creators package the same way', () => {
      const repo = makeRepo({ creatorsVersion: '217.0.0', containing: ['release-2.17'], behind: ['master'] });
      const { code, output } = runGate(repo, 'creators-pkg-v217.0.0');

      expect(code).toStrictEqual(0);
      expect(output).toContain('creators 217.0.0 is published from release-2.17');
    });

    it('takes the release branch right after a cut, when master still contains the commit too', () => {
      const repo = makeRepo({ containing: ['master', 'release-2.17'] });
      const { code, output } = runGate(repo, 'shell-pkg-v217.0.0');

      expect(code).toStrictEqual(0);
      expect(output).toContain('is published from release-2.17');
    });

    it('refuses a version tagged on the branch for another line', () => {
      const repo = makeRepo({ shellVersion: '218.0.0', containing: ['release-2.17'], behind: ['master'] });
      const { code, output } = runGate(repo, 'shell-pkg-v218.0.0');

      expect(code).toStrictEqual(1);
      expect(output).toContain('belongs to 2.18, but its commit is on neither release-2.18 nor master');
    });

    it('refuses a commit that is on no branch at all', () => {
      const repo = makeRepo({ containing: [], behind: ['master', 'release-2.17'] });
      const { code, output } = runGate(repo, 'shell-pkg-v217.0.0');

      expect(code).toStrictEqual(1);
      expect(output).toContain('is on neither release-2.17 nor master');
    });
  });

  describe('publishing from master', () => {
    it('accepts a pre-release for the line master is building, before that line is cut', () => {
      const repo = makeRepo({
        shellVersion: '217.0.0-rc.1', masterMilestone: 'v2.17.0', containing: ['master']
      });
      const { code, output } = runGate(repo, 'shell-pkg-v217.0.0-rc.1');

      expect(code).toStrictEqual(0);
      expect(output).toContain('is a 2.17 pre-release published from master');
    });

    it('refuses a stable version, because master never goes GA', () => {
      const repo = makeRepo({ masterMilestone: 'v2.17.0', containing: ['master'] });
      const { code, output } = runGate(repo, 'shell-pkg-v217.0.0');

      expect(code).toStrictEqual(1);
      expect(output).toContain('master only publishes pre-releases');
    });

    it('refuses a pre-release for a line master is not building', () => {
      const repo = makeRepo({
        shellVersion: '218.0.0-rc.1', masterMilestone: 'v2.17.0', containing: ['master']
      });
      const { code, output } = runGate(repo, 'shell-pkg-v218.0.0-rc.1');

      expect(code).toStrictEqual(1);
      expect(output).toContain('belongs to 2.18, but master is building 2.17');
    });

    it('refuses a pre-release once the line it belongs to has been cut', () => {
      const repo = makeRepo({
        shellVersion:    '217.0.0-rc.2',
        masterMilestone: 'v2.17.0',
        containing:      ['master'],
        behind:          ['release-2.17'],
      });
      const { code, output } = runGate(repo, 'shell-pkg-v217.0.0-rc.2');

      expect(code).toStrictEqual(1);
      expect(output).toContain('release-2.17 already exists, but this commit is only on master');
    });
  });

  describe('resolving the branch', () => {
    it('resolves the branch from the tag when the tag has been pushed', () => {
      const repo = makeRepo({ containing: ['release-2.17'], behind: ['master'], tag: 'shell-pkg-v217.0.0' });
      const { code, output } = runGate(repo, 'shell-pkg-v217.0.0');

      expect(code).toStrictEqual(0);
      expect(output).not.toContain('does not exist, resolving the branch from HEAD');
    });

    it('resolves the tagged commit, not HEAD, when they are different', () => {
      // The tag is on the release branch's commit while HEAD has moved on and is only on
      // master. A script that resolved HEAD instead of the tag would refuse this.
      const repo = makeRepo({
        containing: ['master'], behind: ['release-2.17'], tagBehind: 'shell-pkg-v217.0.0'
      });
      const { code, output } = runGate(repo, 'shell-pkg-v217.0.0');

      expect(code).toStrictEqual(0);
      expect(output).toContain('shell 217.0.0 is published from release-2.17');
    });

    it('falls back to HEAD for a workflow test run, where the tag was never pushed', () => {
      const repo = makeRepo({ containing: ['release-2.17'], behind: ['master'] });
      const { code, output } = runGate(repo, 'shell-pkg-v217.0.0');

      expect(code).toStrictEqual(0);
      expect(output).toContain('does not exist, resolving the branch from HEAD');
    });
  });
});
