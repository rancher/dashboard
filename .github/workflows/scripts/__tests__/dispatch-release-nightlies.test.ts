/* eslint-disable @typescript-eslint/no-var-requires */
// Unit tests for .github/workflows/scripts/dispatch-release-nightlies.sh, which starts the nightly
// extension workflows test on every supported release branch. It is driven here from throwaway
// directories holding a copy of the script and a branches-metadata.json fixture, so BASE_DIR
// resolves to the fixture. `gh` is replaced by a shim on PATH, so no test can reach GitHub.
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const REPO_ROOT = path.resolve(__dirname, '../../../..');
const SCRIPT = path.join(REPO_ROOT, '.github/workflows/scripts/dispatch-release-nightlies.sh');

interface Branch {
  eol?: boolean;
  /** extra top level key on the branch entry, like the shell block of the real metadata */
  shell?: Record<string, string>;
}

interface Run {
  code: number;
  output: string;
  values: Record<string, string>;
  /** the `gh workflow run` calls */
  ghCalls: string[];
  /** the `gh api` calls that read a branch's Shell version */
  apiCalls: string[];
}

const dirs: string[] = [];

const tempDir = (prefix: string): string => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));

  dirs.push(dir);

  return dir;
};

const metadataFor = (branches: Record<string, Branch>): string => {
  const entries: Record<string, any> = {};

  Object.entries(branches).forEach(([name, { eol, shell }]) => {
    entries[name] = {
      milestone: {
        version: name === 'master' ? 'v2.18.0' : `v${ name.replace('release-', '') }.0`,
        ...(eol === undefined ? {} : { eol })
      },
      ...(shell ? { shell } : {})
    };
  });

  return JSON.stringify({ branches: entries });
};

const makeRepo = (metadata: string): string => {
  const repo = tempDir('dispatch-nightlies-');

  fs.mkdirSync(path.join(repo, '.github/workflows/scripts'), { recursive: true });
  fs.copyFileSync(SCRIPT, path.join(repo, '.github/workflows/scripts/dispatch-release-nightlies.sh'));
  fs.writeFileSync(path.join(repo, 'branches-metadata.json'), metadata);

  return repo;
};

/**
 * Runs the script against the metadata.
 *
 * @param failRefs branches whose dispatch fails
 * @param versions the Shell version `gh api` answers per branch, `null` for a failed read.
 *                 Any other branch is on 217.0.0
 */
const run = (metadata: string, env: Record<string, string> = {}, failRefs: string[] = [], versions: Record<string, string | null> = {}): Run => {
  const repo = makeRepo(metadata);
  const shimDir = tempDir('gh-shim-');
  const ghLog = path.join(shimDir, 'calls.log');
  const apiLog = path.join(shimDir, 'api.log');

  fs.writeFileSync(path.join(shimDir, 'gh'), [
    '#!/usr/bin/env bash',
    'if [ "$1" == "api" ]; then',
    `  echo "$*" >> "${ apiLog }"`,
    ...Object.entries(versions).map(([ref, version]) => `  case "$*" in *"ref=${ ref } "*) ${ version === null ? 'exit 1' : `echo "${ version }"; exit 0` };; esac`),
    '  echo "217.0.0"',
    '  exit 0',
    'fi',
    `echo "$*" >> "${ ghLog }"`,
    ...failRefs.map((ref) => `case "$*" in *"--ref ${ ref }") exit 1;; esac`),
    'exit 0',
  ].join('\n'), { mode: 0o755 });

  const baseEnv = { ...process.env };

  delete baseEnv.GITHUB_REPOSITORY;
  delete baseEnv.NIGHTLY_WORKFLOW;

  const options = {
    cwd:      repo,
    encoding: 'utf8',
    env:      {
      ...baseEnv, PATH: `${ shimDir }:${ process.env.PATH }`, ...env
    }
  };
  const script = path.join(repo, '.github/workflows/scripts/dispatch-release-nightlies.sh');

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
    ghCalls:  fs.existsSync(ghLog) ? fs.readFileSync(ghLog, 'utf8').trim().split('\n') : [],
    apiCalls: fs.existsSync(apiLog) ? fs.readFileSync(apiLog, 'utf8').trim().split('\n') : [],
  };
};

const dispatch = (branch: string, repo = 'rancher/dashboard', workflow = 'test-extension-workflows.yml') => `workflow run ${ workflow } --repo ${ repo } --ref ${ branch }`;

const TODAY = {
  master:         {},
  'release-2.11': { eol: true },
  'release-2.12': { eol: false },
  'release-2.13': { eol: false },
  'release-2.14': { eol: false },
  'release-2.15': { eol: false },
  'release-2.16': { eol: false, shell: { line: '2NN' } },
};

afterAll(() => dirs.forEach((dir) => fs.rmSync(dir, { recursive: true, force: true })));

describe('dispatch-release-nightlies.sh', () => {
  describe('with the metadata as it is today', () => {
    it('does not call gh', () => {
      const { ghCalls, apiCalls } = run(metadataFor(TODAY));

      expect([...ghCalls, ...apiCalls]).toStrictEqual([]);
    });

    it('succeeds and reports nothing dispatched', () => {
      const { code, values } = run(metadataFor(TODAY));

      expect(code).toStrictEqual(0);
      expect(values.dispatched).toStrictEqual('');
    });

    it('says the nightly runs on master only', () => {
      const { output } = run(metadataFor(TODAY));

      expect(output).toContain('the nightly runs on master only');
    });
  });

  describe('choosing the branches', () => {
    const withNewLines = {
      ...TODAY,
      'release-2.17': { eol: false },
      'release-2.18': { eol: false }
    };

    it('dispatches release-2.17 then release-2.18, in that order', () => {
      const { ghCalls } = run(metadataFor(withNewLines));

      expect(ghCalls).toStrictEqual([dispatch('release-2.17'), dispatch('release-2.18')]);
    });

    it('lists the dispatched branches', () => {
      const { values } = run(metadataFor(withNewLines));

      expect(values.dispatched).toStrictEqual('release-2.17 release-2.18');
    });

    it('never dispatches release-2.16, the hard floor', () => {
      const { ghCalls } = run(metadataFor(withNewLines));

      expect(ghCalls).not.toContain(dispatch('release-2.16'));
    });

    it('never dispatches anything below the floor', () => {
      const { ghCalls } = run(metadataFor(withNewLines));

      expect(ghCalls).toHaveLength(2);
    });

    it('skips a release branch that is end of life', () => {
      const { ghCalls, values } = run(metadataFor({ ...TODAY, 'release-2.17': { eol: true } }));

      expect(ghCalls).toStrictEqual([]);
      expect(values.dispatched).toStrictEqual('');
    });

    it('never dispatches master', () => {
      const { ghCalls } = run(metadataFor(withNewLines));

      expect(ghCalls.join('\n')).not.toContain('--ref master');
    });

    it('orders the branches by version, not alphabetically', () => {
      const { ghCalls } = run(metadataFor({
        ...TODAY, 'release-2.100': { eol: false }, 'release-2.18': { eol: false }, 'release-2.17': { eol: false }
      }));

      expect(ghCalls).toStrictEqual([dispatch('release-2.17'), dispatch('release-2.18'), dispatch('release-2.100')]);
    });
  });

  describe('when a dispatch fails', () => {
    const metadata = metadataFor({
      ...TODAY,
      'release-2.17': { eol: false },
      'release-2.18': { eol: false }
    });

    it('still starts the other branch', () => {
      const { ghCalls } = run(metadata, {}, ['release-2.17']);

      expect(ghCalls).toStrictEqual([dispatch('release-2.17'), dispatch('release-2.18')]);
    });

    it('names the failed branch in an error', () => {
      const { output } = run(metadata, {}, ['release-2.17']);

      expect(output).toContain('::error::Could not start test-extension-workflows.yml on release-2.17');
    });

    it('does not name a branch that started in an error', () => {
      const { output } = run(metadata, {}, ['release-2.17']);

      expect(output).not.toContain('::error::Could not start test-extension-workflows.yml on release-2.18');
    });

    it('exits 1', () => {
      const { code } = run(metadata, {}, ['release-2.17']);

      expect(code).toStrictEqual(1);
    });

    it('lists only the branch that started', () => {
      const { values } = run(metadata, {}, ['release-2.17']);

      expect(values.dispatched).toStrictEqual('release-2.18');
    });
  });

  describe('when the metadata cannot be read', () => {
    it('reports an error and exits 1', () => {
      const { code, output } = run('not json');

      expect(code).toStrictEqual(1);
      expect(output).toContain('::error::Could not read the release branches from branches-metadata.json');
    });

    it('does not call gh', () => {
      const { ghCalls, apiCalls } = run('not json');

      expect([...ghCalls, ...apiCalls]).toStrictEqual([]);
    });
  });

  describe('a branch waiting on its branch cut pull request', () => {
    const metadata = metadataFor({
      ...TODAY,
      'release-2.17': { eol: false },
      'release-2.18': { eol: false }
    });
    const waiting = { 'release-2.17': '217.0.0-rc.3' };

    it('is not started, while the other branch is', () => {
      const { ghCalls } = run(metadata, {}, [], waiting);

      expect(ghCalls).toStrictEqual([dispatch('release-2.18')]);
    });

    it('says why it was not started', () => {
      const { output } = run(metadata, {}, [], waiting);

      expect(output).toContain('release-2.17 is still on Shell 217.0.0-rc.3, waiting on its branch cut pull request, so it is not started');
    });

    it('succeeds and lists only the started branch', () => {
      const { code, values } = run(metadata, {}, [], waiting);

      expect(code).toStrictEqual(0);
      expect(values.dispatched).toStrictEqual('release-2.18');
    });

    it('does not say the nightly runs on master only', () => {
      const { output } = run(metadataFor({ ...TODAY, 'release-2.17': { eol: false } }), {}, [], waiting);

      expect(output).not.toContain('the nightly runs on master only');
    });

    it.each(['217.0.0', '217.1.0-rc.1', '217.0.1-rc.2', '217.10.0'])('is started once it is on %s', (version) => {
      const { ghCalls } = run(metadata, {}, [], { 'release-2.17': version });

      expect(ghCalls).toStrictEqual([dispatch('release-2.17'), dispatch('release-2.18')]);
    });

    it('is read from the branch\'s shell/package.json in the repository', () => {
      const { apiCalls } = run(metadataFor({ ...TODAY, 'release-2.17': { eol: false } }), { GITHUB_REPOSITORY: 'someone/fork' });

      expect(apiCalls).toStrictEqual(['api -H Accept: application/vnd.github.raw+json repos/someone/fork/contents/shell/package.json?ref=release-2.17 --jq .version']);
    });
  });

  describe.each([
    ['cannot be read', null],
    ['is empty', ''],
  ])('when a branch\'s Shell version %s', (_, version) => {
    const metadata = metadataFor({
      ...TODAY,
      'release-2.17': { eol: false },
      'release-2.18': { eol: false }
    });
    const versions = { 'release-2.17': version };

    it('names the branch in an error', () => {
      const { output } = run(metadata, {}, [], versions);

      expect(output).toContain('::error::Could not read the Shell version on release-2.17');
    });

    it('does not start it, but still starts the other branch', () => {
      const { ghCalls } = run(metadata, {}, [], versions);

      expect(ghCalls).toStrictEqual([dispatch('release-2.18')]);
    });

    it('exits 1', () => {
      const { code } = run(metadata, {}, [], versions);

      expect(code).toStrictEqual(1);
    });
  });

  describe('what it passes on', () => {
    const metadata = metadataFor({ ...TODAY, 'release-2.17': { eol: false } });

    it('dispatches the default workflow in rancher/dashboard when nothing is set', () => {
      const { ghCalls } = run(metadata);

      expect(ghCalls).toStrictEqual([dispatch('release-2.17', 'rancher/dashboard', 'test-extension-workflows.yml')]);
    });

    it('takes the repository from GITHUB_REPOSITORY and the workflow from NIGHTLY_WORKFLOW', () => {
      const { ghCalls } = run(metadata, { GITHUB_REPOSITORY: 'someone/fork', NIGHTLY_WORKFLOW: 'other.yml' });

      expect(ghCalls).toStrictEqual([dispatch('release-2.17', 'someone/fork', 'other.yml')]);
    });
  });
});
