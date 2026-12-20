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
  ghCalls: string[];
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

const run = (metadata: string, env: Record<string, string> = {}, failRefs: string[] = []): Run => {
  const repo = makeRepo(metadata);
  const shimDir = tempDir('gh-shim-');
  const ghLog = path.join(shimDir, 'calls.log');

  fs.writeFileSync(path.join(shimDir, 'gh'), [
    '#!/usr/bin/env bash',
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
    ghCalls: fs.existsSync(ghLog) ? fs.readFileSync(ghLog, 'utf8').trim().split('\n') : [],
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
      const { ghCalls } = run(metadataFor(TODAY));

      expect(ghCalls).toStrictEqual([]);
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
      const { ghCalls } = run('not json');

      expect(ghCalls).toStrictEqual([]);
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
