/* eslint-disable @typescript-eslint/no-var-requires */
// Unit tests for .github/workflows/scripts/detect-mid-cut.sh, which tells the nightly extension
// workflow that a branch cut is waiting on master's version bump. It is driven here against
// throwaway git repositories holding a copy of the script, the files it reads and remote-tracking
// refs standing in for the branches on origin. `gh` is replaced by a shim on PATH, so no test can
// reach GitHub.
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const REPO_ROOT = path.resolve(__dirname, '../../../..');
const SCRIPT = path.join(REPO_ROOT, '.github/workflows/scripts/detect-mid-cut.sh');
const RELEASE_LINE = path.join(REPO_ROOT, 'shell/scripts/release-line.sh');

const NOW = 1800000000;
const DAY = 86400;

interface Fixture {
  shellVersion?: string;
  masterMilestone?: string;
  /** written verbatim instead of a metadata file built from masterMilestone */
  rawMetadata?: string;
  /** create origin/release-<line> at the commit master was cut from */
  releaseBranch?: string;
  /** put origin/release-<line> on a history unrelated to master's, so they have no merge base */
  unrelatedReleaseBranch?: boolean;
  /** commits on master after the cut, as committer dates in epoch seconds */
  masterAfterCut?: number[];
}

interface GhShim {
  output?: string;
  exitCode?: number;
}

interface Run {
  code: number;
  output: string;
  values: Record<string, string>;
  ghCalls: string[];
  githubOutput: string;
}

const dirs: string[] = [];

const tempDir = (prefix: string): string => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));

  dirs.push(dir);

  return dir;
};

const makeRepo = (fixture: Fixture = {}): string => {
  const {
    shellVersion = '217.0.0-rc.1',
    masterMilestone = 'v2.18.0',
    rawMetadata,
    releaseBranch = 'release-2.17',
    unrelatedReleaseBranch = false,
    masterAfterCut = [NOW - DAY],
  } = fixture;

  const repo = tempDir('mid-cut-');

  fs.mkdirSync(path.join(repo, '.github/workflows/scripts'), { recursive: true });
  fs.mkdirSync(path.join(repo, 'shell/scripts'), { recursive: true });

  fs.copyFileSync(SCRIPT, path.join(repo, '.github/workflows/scripts/detect-mid-cut.sh'));
  fs.copyFileSync(RELEASE_LINE, path.join(repo, 'shell/scripts/release-line.sh'));
  fs.writeFileSync(path.join(repo, 'shell/package.json'), JSON.stringify({ name: '@rancher/shell', version: shellVersion }));
  fs.writeFileSync(path.join(repo, 'branches-metadata.json'), rawMetadata ?? JSON.stringify({ branches: { master: { milestone: { version: masterMilestone } } } }));

  const git = (args: string[], date?: number) => execFileSync('git', args, {
    cwd:      repo,
    encoding: 'utf8',
    stdio:    'pipe',
    env:      date ? {
      ...process.env, GIT_COMMITTER_DATE: `@${ date }`, GIT_AUTHOR_DATE: `@${ date }`
    } : process.env
  }).trim();

  git(['init', '-q', '-b', 'master']);
  git(['config', 'user.email', 'tests@rancher.invalid']);
  git(['config', 'user.name', 'tests']);
  git(['add', '-A']);
  git(['commit', '-q', '-m', 'the commit the line was cut from'], NOW - (30 * DAY));

  if (releaseBranch) {
    const releaseCommit = unrelatedReleaseBranch ? git(['commit-tree', 'HEAD^{tree}', '-m', 'an unrelated history']) : 'HEAD';

    git(['update-ref', `refs/remotes/origin/${ releaseBranch }`, releaseCommit]);
  }

  masterAfterCut.forEach((date, i) => git(['commit', '-q', '--allow-empty', '-m', `master after the cut ${ i }`], date));

  git(['update-ref', 'refs/remotes/origin/master', 'HEAD']);

  return repo;
};

const run = (repo: string, env: Record<string, string> = {}, gh: GhShim = {}): Run => {
  const shimDir = tempDir('gh-shim-');
  const ghLog = path.join(shimDir, 'calls.log');
  const githubOutput = path.join(shimDir, 'github-output');

  fs.writeFileSync(path.join(shimDir, 'gh'), [
    '#!/usr/bin/env bash',
    `echo "$*" >> "${ ghLog }"`,
    `printf '%s' "${ gh.output ?? '' }"`,
    `exit ${ gh.exitCode ?? 0 }`,
  ].join('\n'), { mode: 0o755 });
  fs.writeFileSync(githubOutput, '');

  const baseEnv = { ...process.env };

  delete baseEnv.GH_TOKEN;
  delete baseEnv.GITHUB_REPOSITORY;

  const options = {
    cwd:      repo,
    encoding: 'utf8',
    env:      {
      ...baseEnv, PATH: `${ shimDir }:${ process.env.PATH }`, NOW: String(NOW), GITHUB_OUTPUT: githubOutput, ...env
    }
  };
  const script = path.join(repo, '.github/workflows/scripts/detect-mid-cut.sh');

  let code = 0;
  let output: string;

  try {
    output = execFileSync('bash', [script], options);
  } catch (e: any) {
    code = e.status;
    output = `${ e.stdout ?? '' }${ e.stderr ?? '' }`;
  }

  const values: Record<string, string> = {};

  output.split('\n').forEach((line) => {
    const match = line.match(/^(\w+)=(.*)$/);

    if (match) {
      values[match[1]] = match[2];
    }
  });

  return {
    code,
    output,
    values,
    ghCalls:      fs.existsSync(ghLog) ? fs.readFileSync(ghLog, 'utf8').trim().split('\n') : [],
    githubOutput: fs.readFileSync(githubOutput, 'utf8'),
  };
};

afterAll(() => dirs.forEach((dir) => fs.rmSync(dir, { recursive: true, force: true })));

describe('detect-mid-cut.sh', () => {
  describe('detecting the window', () => {
    it('reports a cut when master is still on the cut line and its release branch exists', () => {
      const { code, values } = run(makeRepo());

      expect(code).toStrictEqual(0);
      expect(values).toMatchObject({
        mid_cut: 'true', line: '2.17', master_line: '2.18', shell_version: '217.0.0-rc.1', release_branch: 'release-2.17'
      });
    });

    it('does not report a cut for the version/milestone mismatch alone, with no release branch', () => {
      const { values } = run(makeRepo({ releaseBranch: '' }));

      expect(values.mid_cut).toStrictEqual('false');
    });

    it('does not report a cut once master has been bumped to the next line', () => {
      const { values } = run(makeRepo({ shellVersion: '218.0.0-rc.1' }));

      expect(values.mid_cut).toStrictEqual('false');
    });

    it('does not report a cut for master building its line before the cut', () => {
      const { values } = run(makeRepo({ masterMilestone: 'v2.17.0', releaseBranch: '' }));

      expect(values.mid_cut).toStrictEqual('false');
    });

    it('does not report a cut for a version from before the release-line scheme', () => {
      const { values } = run(makeRepo({ shellVersion: '3.0.17', releaseBranch: 'release-2.16' }));

      expect(values.mid_cut).toStrictEqual('false');
      expect(values.line).toStrictEqual('');
    });

    it('reports no cut, without failing, when the metadata cannot be read', () => {
      const { code, output, values } = run(makeRepo({ rawMetadata: 'not json' }));

      expect(code).toStrictEqual(0);
      expect(values.mid_cut).toStrictEqual('false');
      expect(output).toContain('::warning::Could not read the Shell version or master\'s milestone');
    });

    it('writes what it reports to $GITHUB_OUTPUT', () => {
      const { githubOutput } = run(makeRepo());

      expect(githubOutput).toContain('mid_cut=true\n');
      expect(githubOutput).toContain('line=2.17\n');
      expect(githubOutput).toContain('days=1\n');
    });
  });

  describe('how long the window has lasted', () => {
    it('counts whole days from the first master commit after the cut', () => {
      const { values } = run(makeRepo({ masterAfterCut: [NOW - (3 * DAY) - 60, NOW - DAY] }));

      expect(values.days).toStrictEqual('3');
    });

    it('reports 0 days when master has not moved past the release branch yet', () => {
      const { values } = run(makeRepo({ masterAfterCut: [] }));

      expect(values.days).toStrictEqual('0');
    });

    it('warns, and reports 0 days, when master and the release branch have no merge base', () => {
      const { code, output, values } = run(makeRepo({ unrelatedReleaseBranch: true }));

      expect(code).toStrictEqual(0);
      expect(values).toMatchObject({ mid_cut: 'true', days: '0' });
      expect(output).toContain('::warning::No merge base between origin/master and origin/release-2.17');
    });

    it.each([
      [4, 'false'],
      [5, 'true'],
    ])('after %p days, escalate is %p', (days, escalate) => {
      const { values } = run(makeRepo({ masterAfterCut: [NOW - (days * DAY) - 60] }));

      expect(values.escalate).toStrictEqual(escalate);
    });

    it('takes the escalation threshold from MID_CUT_ESCALATE_DAYS', () => {
      const { values } = run(makeRepo({ masterAfterCut: [NOW - (2 * DAY) - 60] }), { MID_CUT_ESCALATE_DAYS: '2' });

      expect(values.escalate).toStrictEqual('true');
    });
  });

  describe('finding the master bump pull request', () => {
    it('does not look it up without a token', () => {
      const { values, ghCalls } = run(makeRepo());

      expect(values.pr_url).toStrictEqual('');
      expect(ghCalls).toStrictEqual([]);
    });

    it('asks for the open release-line/<line>-master pull request when it has a token', () => {
      const url = 'https://github.com/rancher/dashboard/pull/1234';
      const { values, ghCalls } = run(makeRepo(), { GH_TOKEN: 'token' }, { output: url });

      expect(values.pr_url).toStrictEqual(url);
      expect(ghCalls).toStrictEqual([
        'pr list --repo rancher/dashboard --head release-line/2.17-master --state open --json url --jq .[0].url // empty'
      ]);
    });

    it('reports no link, without failing, when the lookup fails', () => {
      const { code, values, output } = run(makeRepo(), { GH_TOKEN: 'token' }, { output: 'boom', exitCode: 1 });

      expect(code).toStrictEqual(0);
      expect(values.pr_url).toStrictEqual('');
      expect(values.mid_cut).toStrictEqual('true');
      expect(output).toContain('Could not look up the open release-line/2.17-master pull request');
    });

    it('does not look it up when there is no cut', () => {
      const { ghCalls } = run(makeRepo({ releaseBranch: '' }), { GH_TOKEN: 'token' });

      expect(ghCalls).toStrictEqual([]);
    });
  });
});
