/* eslint-disable @typescript-eslint/no-var-requires */
// Unit tests for .github/workflows/scripts/generate-creators-annotations.js, which bakes a
// release line's chart annotations and workflow pins into the creators package at publish time.
//
// The real script runs against a throwaway checkout holding only the files it reads and writes,
// with `curl` replaced by a shim so master's branches-metadata.json can be set per test.
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const REPO_ROOT = path.resolve(__dirname, '../../../..');
const SCRIPT_REL = '.github/workflows/scripts/generate-creators-annotations.js';
const WORKFLOWS_REL = 'creators/extension/app/files/.github/workflows';

const SHELL_217 = { supportedRancher: '>= 2.17.0-0 < 2.20.0-0', supportedShell: '>= 217.0.0 < 220.0.0' };

interface Fixture {
  creatorsVersion?: string;
  /** branches-metadata.json as the shim serves it from master */
  branches?: Record<string, unknown>;
  /** the ref the shipped workflows are currently pinned to */
  pinnedTo?: string;
  /** a release branch that exists on origin, which is the signal the publish reads */
  cutBranchOnOrigin?: string;
}

interface Run {
  code: number;
  output: string;
  /** the dist-tag and line baked into the creators package */
  baked: { line: string, branch: string, distTag: string };
  /** the annotations block the template ended up with */
  annotations: Record<string, string>;
  /** the refs the shipped workflows ended up pinned to */
  pins: string[];
}

const roots: string[] = [];

const makeFixture = (fixture: Fixture = {}): string => {
  const {
    creatorsVersion = '217.0.0',
    branches = { master: { milestone: { version: 'v2.17.0' }, shell: SHELL_217 } },
    pinnedTo = 'master',
    cutBranchOnOrigin,
  } = fixture;

  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'creators-annotations-'));

  roots.push(root);

  const write = (rel: string, contents: string) => {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), contents);
  };

  write(SCRIPT_REL, fs.readFileSync(path.join(REPO_ROOT, SCRIPT_REL), 'utf8'));
  write('creators/extension/release-line.js', fs.readFileSync(path.join(REPO_ROOT, 'creators/extension/release-line.js'), 'utf8'));

  write('branches-metadata.json', JSON.stringify({ branches }));
  write('creators/extension/release-line.json', `${ JSON.stringify({ line: '0.0', branch: 'stale', distTag: 'stale' }, null, 2) }\n`);
  write('creators/extension/package.json', JSON.stringify({ name: '@rancher/create-extension', version: creatorsVersion }));
  write('creators/extension/pkg/pkg.package.json', `${ JSON.stringify({
    name:    'my-extension',
    rancher: {
      annotations: {
        'catalog.cattle.io/rancher-version':       '>= 2.10.0',
        'catalog.cattle.io/ui-extensions-version': '>= 3.0.0 < 4.0.0',
        'catalog.cattle.io/ui-shell-version':      '>= 3.0.0 < 4.0.0',
        'catalog.cattle.io/kube-version':          '>= 1.26.0',
      }
    }
  }, null, 2) }\n`);

  write(`${ WORKFLOWS_REL }/build-extension-charts.yml`, [
    'jobs:',
    '  build:',
    `    uses: rancher/dashboard/.github/workflows/build-extension-charts.yml@${ pinnedTo }`,
  ].join('\n'));
  // a workflow of the extension's own, which must be left alone
  write(`${ WORKFLOWS_REL }/unit-tests.yml`, 'jobs:\n  test:\n    uses: ./.github/workflows/local.yml\n');

  // the generator asks git whether the release branch exists, the same way the publish does
  const git = (...args: string[]) => execFileSync('git', args, {
    cwd: root, encoding: 'utf8', stdio: 'pipe'
  });

  git('init', '-q', '-b', 'master');
  git('config', 'user.email', 'tests@rancher.invalid');
  git('config', 'user.name', 'tests');
  git('commit', '-q', '--allow-empty', '-m', 'fixture');

  if (cutBranchOnOrigin) {
    git('update-ref', `refs/remotes/origin/${ cutBranchOnOrigin }`, git('rev-parse', 'HEAD').trim());
  }

  // stands in for the fetch of master's branches-metadata.json
  fs.mkdirSync(path.join(root, 'bin'));
  fs.writeFileSync(path.join(root, 'bin/curl'), `#!/usr/bin/env bash\ncat "${ path.join(root, 'branches-metadata.json') }"\n`, { mode: 0o755 });

  return root;
};

const generate = (root: string, args: string[] = []): Run => {
  const options = {
    cwd:      root,
    encoding: 'utf8',
    env:      { ...process.env, PATH: `${ path.join(root, 'bin') }${ path.delimiter }${ process.env.PATH }` },
  };

  let code = 0;
  let output = '';

  try {
    output = execFileSync('node', [path.join(root, SCRIPT_REL), ...args], options);
  } catch (e: any) {
    code = e.status;
    output = `${ e.stdout ?? '' }${ e.stderr ?? '' }`;
  }

  const template = JSON.parse(fs.readFileSync(path.join(root, 'creators/extension/pkg/pkg.package.json'), 'utf8'));
  const workflows = path.join(root, WORKFLOWS_REL);
  const pins = fs.readdirSync(workflows).sort().flatMap((name: string) => {
    const body = fs.readFileSync(path.join(workflows, name), 'utf8');

    return [...body.matchAll(/uses:\s*rancher\/dashboard\/\.github\/workflows\/\S+?@(\S+)/g)].map((m: string[]) => m[1]);
  });

  const baked = JSON.parse(fs.readFileSync(path.join(root, 'creators/extension/release-line.json'), 'utf8'));

  return {
    code, output, annotations: template.rancher.annotations, pins, baked
  };
};

afterAll(() => roots.forEach((root) => fs.rmSync(root, { recursive: true, force: true })));

describe('generate-creators-annotations.js', () => {
  describe('resolving which branch owns the line', () => {
    it('takes master while master is still building the line', () => {
      const run = generate(makeFixture());

      expect(run.code).toStrictEqual(0);
      expect(run.output).toContain('baked for 2.17, workflows pinned to master');
      expect(run.pins).toStrictEqual(['master']);
    });

    it('takes the release branch once the line has been cut', () => {
      const root = makeFixture({
        branches: {
          master:          { milestone: { version: 'v2.18.0' }, shell: { supportedRancher: '>= 2.18.0-0', supportedShell: '>= 218.0.0 < 221.0.0' } },
          'release-2.17':  { shell: SHELL_217 },
        }
      });
      const run = generate(root);

      expect(run.code).toStrictEqual(0);
      expect(run.pins).toStrictEqual(['release-2.17']);
    });

    it('fails when no branch describes the line', () => {
      const run = generate(makeFixture({ branches: { master: { milestone: { version: 'v2.18.0' } } } }));

      expect(run.code).toStrictEqual(1);
      expect(run.output).toContain('has no shell block for 2.17');
    });
  });

  describe('where it reads branches-metadata.json from', () => {
    // The default is master's copy over the network. The branch cut cannot use that: it runs
    // within a minute of the push that added the new entry and raw.githubusercontent serves the
    // file with `max-age=300`, so the fetch can still be answering with the copy from before the
    // cut. It passes --metadata and points at master's checkout, which is already on disk.
    //
    // The fixture's curl shim serves metadata where master still owns 2.17, so a run that reads
    // the file passed instead pins to the release branch and a run that fetches does not.
    const withCutBranch = (root: string): string => {
      const file = path.join(root, 'master-metadata.json');

      fs.writeFileSync(file, JSON.stringify({
        branches: {
          master:         { milestone: { version: 'v2.18.0' }, shell: { supportedRancher: '>= 2.18.0-0', supportedShell: '>= 218.0.0 < 221.0.0' } },
          'release-2.17': { shell: SHELL_217 },
        }
      }));

      return file;
    };

    it('reads the file --metadata names rather than fetching master\'s', () => {
      const root = makeFixture();
      const run = generate(root, ['--metadata', withCutBranch(root)]);

      expect(run.code).toStrictEqual(0);
      expect(run.pins).toStrictEqual(['release-2.17']);
    });

    it('takes --metadata over --local, so the explicit path always wins', () => {
      const root = makeFixture();
      const run = generate(root, ['--local', '--metadata', withCutBranch(root)]);

      expect(run.code).toStrictEqual(0);
      expect(run.pins).toStrictEqual(['release-2.17']);
    });

    it('fails rather than quietly fetching when --metadata names nothing on disk', () => {
      const root = makeFixture();
      const run = generate(root, ['--metadata', path.join(root, 'nowhere.json')]);

      expect(run.code).toStrictEqual(1);
      expect(run.output).toContain('could not read branches-metadata.json from');
    });

    it('fails when --metadata is passed with no path after it', () => {
      const run = generate(makeFixture(), ['--metadata']);

      expect(run.code).toStrictEqual(1);
      expect(run.output).toContain('--metadata needs the path to a branches-metadata.json');
    });

    it('still reads the working copy for --local', () => {
      const root = makeFixture({ branches: { master: { milestone: { version: 'v2.17.0' }, shell: SHELL_217 } } });
      const run = generate(root, ['--local']);

      expect(run.code).toStrictEqual(0);
      expect(run.pins).toStrictEqual(['master']);
    });
  });

  describe('the annotations it bakes', () => {
    it('writes the line\'s ranges and leaves the rest of the template alone', () => {
      const run = generate(makeFixture());

      expect(run.annotations).toStrictEqual({
        'catalog.cattle.io/rancher-version':       '>= 2.17.0-0 < 2.20.0-0',
        'catalog.cattle.io/ui-extensions-version': '>= 217.0.0 < 220.0.0',
        'catalog.cattle.io/ui-shell-version':      '>= 217.0.0 < 220.0.0',
        'catalog.cattle.io/kube-version':          '>= 1.26.0',
      });
    });

    it('writes the Shell range into the retired annotation too, so 2.16 and below reject the extension', () => {
      const run = generate(makeFixture());

      expect(run.annotations['catalog.cattle.io/ui-extensions-version'])
        .toStrictEqual(run.annotations['catalog.cattle.io/ui-shell-version']);
    });

    it('fails when the shell block is missing half of what it needs', () => {
      const run = generate(makeFixture({
        branches: { master: { milestone: { version: 'v2.17.0' }, shell: { supportedShell: '>= 217.0.0 < 220.0.0' } } }
      }));

      expect(run.code).toStrictEqual(1);
      expect(run.output).toContain('needs both supportedRancher and supportedShell');
    });
  });

  describe('the major version guard', () => {
    it('refuses a shell block whose range does not start at the line\'s own major', () => {
      // a half-finished branch cut: the milestone moved on, the shell block did not
      const run = generate(makeFixture({
        branches: { master: { milestone: { version: 'v2.17.0' }, shell: { supportedRancher: '>= 2.17.0-0', supportedShell: '>= 216.0.0 < 219.0.0' } } }
      }));

      expect(run.code).toStrictEqual(1);
      expect(run.output).toContain('does not start at 217.0.0');
    });

    it('does not apply to lines from before the scheme, which ship a 3.x Shell', () => {
      const run = generate(makeFixture({
        creatorsVersion: '216.0.0',
        branches:        { master: { milestone: { version: 'v2.16.0' }, shell: { supportedRancher: '>= 2.10.0', supportedShell: '>= 3.0.0 < 4.0.0' } } }
      }));

      expect(run.code).toStrictEqual(0);
      expect(run.annotations['catalog.cattle.io/ui-shell-version']).toStrictEqual('>= 3.0.0 < 4.0.0');
    });
  });

  describe('workflow pins', () => {
    it('repins the reusable rancher/dashboard workflows and leaves local ones alone', () => {
      const root = makeFixture({
        pinnedTo: 'release-2.16',
        branches: {
          master:         { milestone: { version: 'v2.18.0' } },
          'release-2.17': { shell: SHELL_217 },
        }
      });
      const run = generate(root);

      expect(run.pins).toStrictEqual(['release-2.17']);
      expect(fs.readFileSync(path.join(root, WORKFLOWS_REL, 'unit-tests.yml'), 'utf8')).toContain('uses: ./.github/workflows/local.yml');
    });
  });

  describe('the dist-tag it bakes in', () => {
    it('gives master\'s pre-release the shared tag, because the line is not cut yet', () => {
      const run = generate(makeFixture({ creatorsVersion: '217.0.0-rc.1' }));

      expect(run.baked).toStrictEqual({ line: '2.17', branch: 'master', distTag: 'latest-pre-release' });
    });

    it('gives a cut release branch\'s pre-release a tag of its own', () => {
      // the same version string as above — only the branch that owns the line differs, which is
      // exactly why this cannot be derived from the version at scaffold time
      const run = generate(makeFixture({
        creatorsVersion: '217.0.0-rc.1',
        branches:        {
          master:         { milestone: { version: 'v2.18.0' } },
          'release-2.17': { shell: SHELL_217 },
        }
      }));

      expect(run.baked).toStrictEqual({ line: '2.17', branch: 'release-2.17', distTag: 'rancher-2.17-pre-release' });
    });

    it('gives a release its line tag', () => {
      const run = generate(makeFixture({ creatorsVersion: '217.0.0' }));

      expect(run.baked.distTag).toStrictEqual('rancher-2.17');
    });

    it('is covered by --check, so a stale baked tag fails CI', () => {
      const run = generate(makeFixture(), ['--check']);

      expect(run.code).toStrictEqual(1);
      expect(run.output).toContain('creators/extension/release-line.json');
    });
  });

  describe('--check', () => {
    it('passes once the files have been generated', () => {
      const root = makeFixture();

      generate(root);

      const run = generate(root, ['--check']);

      expect(run.code).toStrictEqual(0);
      expect(run.output).toContain('creators package is up to date for 2.17');
    });

    it('fails and names the stale files before they have been', () => {
      const run = generate(makeFixture(), ['--check']);

      expect(run.code).toStrictEqual(1);
      expect(run.output).toContain('shipped file(s) are out of date for 2.17');
      expect(run.output).toContain('creators/extension/pkg/pkg.package.json');
    });

    it('does not write anything', () => {
      const run = generate(makeFixture(), ['--check']);

      expect(run.annotations['catalog.cattle.io/ui-shell-version']).toStrictEqual('>= 3.0.0 < 4.0.0');
      expect(run.pins).toStrictEqual(['master']);
      // the fixture seeds this as `stale`; reading it back is what proves --check wrote nothing
      expect(run.baked).toStrictEqual({ line: '0.0', branch: 'stale', distTag: 'stale' });
    });
  });

  describe('a version that names no release line', () => {
    it.each([
      // the throwaway version the verdaccio workflows publish, and a pre-scheme creators
      ['99.99.99'],
      ['3.1.1'],
    ])('leaves the annotations and pins alone for %p', (creatorsVersion) => {
      const run = generate(makeFixture({ creatorsVersion }));

      expect(run.code).toStrictEqual(0);
      expect(run.output).toContain('names no release line');
      expect(run.annotations['catalog.cattle.io/ui-shell-version']).toStrictEqual('>= 3.0.0 < 4.0.0');
      expect(run.pins).toStrictEqual(['master']);
    });

    it.each([
      ['99.99.99'],
      ['3.1.1'],
    ])('clears the baked dist-tag for %p, so init matches on its own version', (creatorsVersion) => {
      // `init` trusts this file over its own version. Left at the last real publish's tag, the
      // local-registry checks would look up that tag on npm and scaffold against the published
      // Shell instead of the 99.99.99 they just built — and still pass.
      const run = generate(makeFixture({ creatorsVersion }));

      expect(run.baked).toStrictEqual({ line: null, branch: null, distTag: null });
    });

    it('fails --check when the baked tag still names a line', () => {
      const run = generate(makeFixture({ creatorsVersion: '99.99.99' }), ['--check']);

      expect(run.code).toStrictEqual(1);
      expect(run.output).toContain('still names a release line');
      expect(run.baked).toStrictEqual({ line: '0.0', branch: 'stale', distTag: 'stale' });
    });
  });

  describe('when the branch exists but the metadata has not caught up', () => {
    it('refuses rather than baking master\'s tag for a line that has been cut', () => {
      // The publish reads `origin/release-2.17` for its tag while this reads the metadata. If
      // the metadata change has not merged, the build would publish under the cut line's tag
      // while claiming master's — so this is checked rather than left to the cut ordering.
      const root = makeFixture({ cutBranchOnOrigin: 'release-2.17' });
      const run = generate(root);

      expect(run.code).toStrictEqual(1);
      expect(run.output).toContain('release-2.17 exists on origin');
      expect(run.output).toContain('Merge the metadata change');
    });

    it('is happy once the metadata knows the branch', () => {
      // an rc on the cut branch, which is the case the two signals could disagree on
      const run = generate(makeFixture({
        creatorsVersion:   '217.0.0-rc.1',
        cutBranchOnOrigin: 'release-2.17',
        branches:          {
          master:         { milestone: { version: 'v2.18.0' } },
          'release-2.17': { shell: SHELL_217 },
        }
      }));

      expect(run.code).toStrictEqual(0);
      expect(run.baked.distTag).toStrictEqual('rancher-2.17-pre-release');
    });
  });
});
