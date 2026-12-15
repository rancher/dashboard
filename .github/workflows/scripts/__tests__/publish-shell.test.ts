/* eslint-disable @typescript-eslint/no-var-requires */
// Unit tests for shell/scripts/publish-shell.sh, covering which npm dist-tag a publish lands on
// and when `latest` is allowed to follow it. They live here rather than beside the script because
// Jest ignores shell/scripts/ (see modulePathIgnorePatterns in jest.config.js).
//
// The script runs for real against a throwaway checkout, with `npm` and `curl` replaced by shims
// on PATH: `npm` records what it was asked to do instead of doing it, and `curl` returns the
// branches-metadata.json that is_ga_line would otherwise fetch from GitHub.
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const SCRIPTS = path.resolve(__dirname, '../../../../shell/scripts');

interface Fixture {
  shellVersion?: string;
  creatorsVersion?: string;
  /** the highest non-eol release branch in the metadata the script reads, i.e. the GA line */
  gaBranch?: string;
  /** write the release branches into branches-metadata.json lowest first */
  lowestLineFirst?: boolean;
  /** a line above the GA one that has reached end of life, so it must be skipped */
  eolAbove?: string;
  /** patch branch entries, which are not release lines and must not count towards the GA one */
  patchBranches?: string[];
  /** mark the line being published as retired, so nothing should point `latest` at it */
  gaBranchIsEol?: boolean;
  /** make the metadata fetch fail, the way `curl -f` does on an HTTP error */
  metadataUnreachable?: boolean;
  /** release branches that exist on origin, which is how a cut line is recognised */
  cutBranches?: string[];
  /** a shallow clone with no remote-tracking branches, which cannot answer "has it been cut?" */
  noRemoteRefs?: boolean;
}

interface Run {
  code: number;
  output: string;
  /** every command the npm shim was asked to run, plus the generator marker, in order */
  npm: string[];
}

const fixtures: string[] = [];

const makeFixture = (fixture: Fixture = {}): string => {
  const {
    shellVersion = '217.0.0',
    creatorsVersion = '217.0.0',
    gaBranch = 'release-2.17',
    lowestLineFirst = false,
    eolAbove,
    patchBranches = [],
    gaBranchIsEol = false,
    metadataUnreachable = false,
    cutBranches = [],
    noRemoteRefs = false,
  } = fixture;

  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'publish-shell-'));

  fixtures.push(root);

  const write = (rel: string, contents: string, mode?: number) => {
    const target = path.join(root, rel);

    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, contents, mode === undefined ? undefined : { mode });
  };

  // the script refuses to run without an install, and copies the components into the Shell
  fs.mkdirSync(path.join(root, 'node_modules'), { recursive: true });
  fs.mkdirSync(path.join(root, 'pkg/rancher-components/src/components'), { recursive: true });
  fs.mkdirSync(path.join(root, 'shell/scripts'), { recursive: true });

  ['publish-shell.sh', 'release-line.sh', 'record-deps.js'].forEach((file) => {
    fs.copyFileSync(path.join(SCRIPTS, file), path.join(root, 'shell/scripts', file));
  });

  // typegen runs a real build of the Shell types, and the annotations generator rewrites the
  // scaffolding template. Neither has any bearing on the tag a publish lands on, and the
  // generator has tests of its own.
  write('shell/scripts/typegen.sh', '#!/usr/bin/env bash\nexit 0\n', 0o755);
  // records that it ran, so a publish can assert the generator was invoked and in what order
  write('.github/workflows/scripts/generate-creators-annotations.js',
    "require('fs').appendFileSync(process.env.NPM_LOG, 'generate-creators-annotations\\n');");

  write('package.json', JSON.stringify({ name: 'dashboard', version: '0.0.0' }));
  write('shell/package.json', JSON.stringify({ name: '@rancher/shell', version: shellVersion }));
  write('creators/extension/package.json', JSON.stringify({ name: '@rancher/create-extension', version: creatorsVersion }));

  // stands in for master's branches-metadata.json, which is_ga_line fetches from GitHub. Key
  // order is the thing under test in one case, so it is built rather than written literally.
  const branches: Record<string, unknown> = { master: { milestone: { version: 'v2.18.0' } } };

  // a retired line above the GA one, which has to be skipped rather than taken as topmost
  if (eolAbove) {
    branches[eolAbove] = { milestone: { eol: true } };
  }

  (lowestLineFirst ? ['release-2.15', gaBranch] : [gaBranch, 'release-2.15']).forEach((line) => {
    branches[line] = { milestone: { eol: gaBranchIsEol && line === gaBranch } };
  });
  branches['release-2.10'] = { milestone: { eol: true } };

  // branches off a line rather than lines of their own. They have never been in the metadata,
  // but they exist on the repo and nothing stops one being added.
  patchBranches.forEach((branch) => {
    branches[branch] = { milestone: { } };
  });

  write('metadata.json', JSON.stringify({ branches }));

  write('bin/npm', '#!/usr/bin/env bash\necho "$*" >> "$NPM_LOG"\n', 0o755);
  write('bin/curl', metadataUnreachable
    ? '#!/usr/bin/env bash\nexit 22\n'
    : `#!/usr/bin/env bash\ncat "${ path.join(root, 'metadata.json') }"\n`, 0o755);

  // publish-shell.sh asks git whether the line's branch exists, the same way the publish gate
  // does, to tell a release-branch pre-release from one of master's
  const git = (...args: string[]) => execFileSync('git', args, {
    cwd: root, encoding: 'utf8', stdio: 'pipe'
  });

  git('init', '-q', '-b', 'master');
  git('config', 'user.email', 'tests@rancher.invalid');
  git('config', 'user.name', 'tests');
  git('commit', '-q', '--allow-empty', '-m', 'fixture');

  const head = git('rev-parse', 'HEAD').trim();

  if (!noRemoteRefs) {
    // every real checkout has at least this one
    git('update-ref', 'refs/remotes/origin/master', head);
    cutBranches.forEach((branch) => git('update-ref', `refs/remotes/origin/${ branch }`, head));
  }

  return root;
};

const publish = (root: string, tag: string, { toNpm = true, dryRun = false } = {}): Run => {
  const npmLog = path.join(root, 'npm.log');

  fs.writeFileSync(npmLog, '');

  const options = {
    cwd:      root,
    encoding: 'utf8',
    env:      {
      ...process.env,
      PATH:         `${ path.join(root, 'bin') }${ path.delimiter }${ process.env.PATH }`,
      NPM_LOG:      npmLog,
      NPM_REGISTRY: 'http://127.0.0.1:4873',
      TAG:          tag,
      DRY_RUN:      dryRun ? 'true' : '',
    },
  };
  const args = [path.join(root, 'shell/scripts/publish-shell.sh'), ...toNpm ? ['--npm'] : []];

  let code = 0;
  let output = '';

  try {
    output = execFileSync('bash', args, options);
  } catch (e: any) {
    code = e.status;
    output = `${ e.stdout ?? '' }${ e.stderr ?? '' }`;
  }

  return {
    code, output, npm: fs.readFileSync(npmLog, 'utf8').split('\n').filter(Boolean)
  };
};

const publishCall = (run: Run): string => run.npm.find((call) => call.startsWith('publish')) ?? '';
const latestMoves = (run: Run): string[] => run.npm.filter((call) => call.startsWith('dist-tag add'));

afterAll(() => fixtures.forEach((root) => fs.rmSync(root, { recursive: true, force: true })));

describe('publish-shell.sh', () => {
  describe('the tag a publish lands on', () => {
    it('publishes a Shell release under its own line', () => {
      const run = publish(makeFixture(), 'shell-pkg-v217.0.0');

      expect(run.code).toStrictEqual(0);
      expect(publishCall(run)).toContain('--tag rancher-2.17');
    });

    it('bakes the release line into the creators package before publishing it', () => {
      // the generator writes the dist-tag, chart annotations and workflow pins into the tarball,
      // so it has to run before npm sees the package, not after
      const run = publish(makeFixture(), 'creators-pkg-v217.0.0');

      expect(run.code).toStrictEqual(0);
      expect(run.npm[0]).toStrictEqual('generate-creators-annotations');
      expect(run.npm.findIndex((c: string) => c.startsWith('publish'))).toBeGreaterThan(0);
    });

    it('does not run the creators generator when publishing the Shell', () => {
      const run = publish(makeFixture(), 'shell-pkg-v217.0.0');

      expect(run.code).toStrictEqual(0);
      expect(run.npm).not.toContain('generate-creators-annotations');
    });

    it('publishes the creators package the same way', () => {
      const run = publish(makeFixture(), 'creators-pkg-v217.0.0');

      expect(run.code).toStrictEqual(0);
      expect(publishCall(run)).toContain('--tag rancher-2.17');
      // the promotion reads the package name from the folder it published, so creators has to
      // take `latest` on the GA line too rather than quietly being left behind
      expect(latestMoves(run)).toStrictEqual(['dist-tag add @rancher/create-extension@217.0.0 latest --registry https://registry.npmjs.org']);
    });

    it('publishes a pre-release from master under latest-pre-release', () => {
      const run = publish(makeFixture({ shellVersion: '218.0.0-rc.1' }), 'shell-pkg-v218.0.0-rc.1');

      expect(run.code).toStrictEqual(0);
      expect(publishCall(run)).toContain('--tag latest-pre-release');
    });

    it('publishes a pre-release from a cut release branch under that line\'s own tag', () => {
      const run = publish(
        makeFixture({ shellVersion: '217.1.0-rc.1', cutBranches: ['release-2.17'] }),
        'shell-pkg-v217.1.0-rc.1'
      );

      expect(run.code).toStrictEqual(0);
      expect(publishCall(run)).toContain('--tag rancher-2.17-pre-release');
    });

    it('refuses a pre-release when the clone cannot say whether the line is cut', () => {
      const run = publish(
        makeFixture({ shellVersion: '217.1.0-rc.1', noRemoteRefs: true }),
        'shell-pkg-v217.1.0-rc.1'
      );

      expect(run.code).toStrictEqual(1);
      expect(run.output).toContain('no remote-tracking branches');
      expect(run.npm).toStrictEqual([]);
    });

    it('still publishes a stable version from a clone with no remote refs, which needs no such answer', () => {
      const run = publish(makeFixture({ noRemoteRefs: true }), 'shell-pkg-v217.0.0');

      expect(run.code).toStrictEqual(0);
      expect(publishCall(run)).toContain('--tag rancher-2.17');
    });

    it('keeps master and a cut release branch off each other\'s pre-release tag', () => {
      // after the 2.17 cut both sides publish release candidates at the same time
      const fromBranch = publish(
        makeFixture({ shellVersion: '217.1.0-rc.1', cutBranches: ['release-2.17'] }),
        'shell-pkg-v217.1.0-rc.1'
      );
      const fromMaster = publish(
        makeFixture({ shellVersion: '218.0.0-rc.1', cutBranches: ['release-2.17'] }),
        'shell-pkg-v218.0.0-rc.1'
      );

      expect(publishCall(fromBranch)).toContain('--tag rancher-2.17-pre-release');
      expect(publishCall(fromMaster)).toContain('--tag latest-pre-release');
    });
  });

  describe('pointing `latest` at the GA line', () => {
    it('moves latest when a release is published from the GA line', () => {
      const run = publish(makeFixture(), 'shell-pkg-v217.0.0');

      expect(run.output).toContain('2.17 is the GA line');
      expect(latestMoves(run)).toStrictEqual(['dist-tag add @rancher/shell@217.0.0 latest --registry https://registry.npmjs.org']);
    });

    it('does not move latest for a pre-release, even on the GA line', () => {
      // A release branch is allowed to publish a release candidate — only master is stopped from
      // doing so — and `latest` is what a plain `yarn add @rancher/shell` resolves to.
      const run = publish(makeFixture({ shellVersion: '217.1.0-rc.1' }), 'shell-pkg-v217.1.0-rc.1');

      expect(run.code).toStrictEqual(0);
      expect(publishCall(run)).toContain('--tag latest-pre-release');
      expect(latestMoves(run)).toStrictEqual([]);
    });

    it('does not move latest from a line that is not the GA one', () => {
      const run = publish(makeFixture({ gaBranch: 'release-2.18' }), 'shell-pkg-v217.0.0');

      expect(run.code).toStrictEqual(0);
      expect(publishCall(run)).toContain('--tag rancher-2.17');
      expect(latestMoves(run)).toStrictEqual([]);
    });

    it('does not move latest on a dry run', () => {
      const run = publish(makeFixture(), 'shell-pkg-v217.0.0', { dryRun: true });

      expect(run.code).toStrictEqual(0);
      expect(publishCall(run)).toContain('--dry-run');
      expect(latestMoves(run)).toStrictEqual([]);
    });

    it('does not move latest when publishing to a local registry', () => {
      const run = publish(makeFixture(), 'shell-pkg-v217.0.0', { toNpm: false });

      expect(run.code).toStrictEqual(0);
      expect(publishCall(run)).toContain('--registry http://127.0.0.1:4873');
      expect(latestMoves(run)).toStrictEqual([]);
    });

    it('takes the highest line as GA, not the first one written in the metadata', () => {
      // Entries are added to branches-metadata.json by hand at a branch cut, so `latest` must
      // not depend on whether the new line was inserted at the top or appended at the bottom.
      const run = publish(makeFixture({ lowestLineFirst: true }), 'shell-pkg-v217.0.0');

      expect(run.code).toStrictEqual(0);
      expect(run.output).toContain('2.17 is the GA line');
      expect(latestMoves(run)).toHaveLength(1);
    });

    it('skips a retired line, even though it sorts above the GA one', () => {
      // `release-2.18` is the highest line in the metadata but is end of life, so 2.17 is still
      // GA. Without the eol filter `latest` would be pointed at a line nobody should install.
      const run = publish(makeFixture({ eolAbove: 'release-2.18' }), 'shell-pkg-v217.0.0');

      expect(run.code).toStrictEqual(0);
      expect(run.output).toContain('2.17 is the GA line');
      expect(latestMoves(run)).toHaveLength(1);
    });

    it('ignores a patch release branch that sorts above the GA line', () => {
      // `release-2.17.1` is a branch off 2.17, not a line of its own. Counted as one it outranks
      // `release-2.17` (17.1 > 17), so 2.17 stops being GA and `latest` never moves again.
      const run = publish(makeFixture({ patchBranches: ['release-2.17.1'] }), 'shell-pkg-v217.0.0');

      expect(run.code).toStrictEqual(0);
      expect(run.output).toContain('2.17 is the GA line');
      expect(latestMoves(run)).toStrictEqual(['dist-tag add @rancher/shell@217.0.0 latest --registry https://registry.npmjs.org']);
    });

    it('ignores a patch release branch whose name cannot be read as a number', () => {
      // `release-2.7.patch1` is the shape that breaks the sort rather than skewing it: jq fails
      // on `tonumber`, and the publish then exits 1 with a message about unreadable metadata
      // when the package is already on npm.
      const run = publish(makeFixture({ patchBranches: ['release-2.7.patch1'] }), 'shell-pkg-v217.0.0');

      expect(run.code).toStrictEqual(0);
      expect(run.output).not.toContain('Could not read master\'s branches-metadata.json');
      expect(run.output).toContain('2.17 is the GA line');
      expect(latestMoves(run)).toStrictEqual(['dist-tag add @rancher/shell@217.0.0 latest --registry https://registry.npmjs.org']);
    });

    it('does not move latest onto a line that has itself been retired', () => {
      // 2.17 is the highest line in the metadata, so without the eol filter it would be read as
      // GA and take `latest`. Being retired is the only thing stopping it.
      const run = publish(makeFixture({ gaBranchIsEol: true }), 'shell-pkg-v217.0.0');

      expect(run.code).toStrictEqual(0);
      expect(run.output).not.toContain('is the GA line');
      expect(latestMoves(run)).toStrictEqual([]);
    });

    it('fails loudly when it cannot tell whether the line is GA', () => {
      // The publish itself has already succeeded at this point, so going green here would leave
      // `latest` on the previous line with nothing to say so.
      const run = publish(makeFixture({ metadataUnreachable: true }), 'shell-pkg-v217.0.0');

      expect(run.code).toStrictEqual(1);
      expect(run.output).toContain('Could not read master\'s branches-metadata.json');
      expect(run.output).toContain('npm dist-tag add @rancher/shell@217.0.0 latest');
      expect(publishCall(run)).toContain('--tag rancher-2.17');
      expect(latestMoves(run)).toStrictEqual([]);
    });

    it('stays quiet and green when the metadata is readable and the line is simply not GA', () => {
      const run = publish(makeFixture({ gaBranch: 'release-2.18' }), 'shell-pkg-v217.0.0');

      expect(run.code).toStrictEqual(0);
      expect(run.output).not.toContain('Could not read');
      expect(latestMoves(run)).toStrictEqual([]);
    });
  });

  describe('versions that name no release line', () => {
    it.each([
      // the legacy 3.x Shell, a pre-scheme pre-release, and the throwaway version the workflows
      // use when publishing to a local registry
      ['3.0.17'],
      ['3.0.17-rc.1'],
      ['99.99.99'],
    ])('refuses to publish %p to the public registry', (version) => {
      const run = publish(makeFixture({ shellVersion: version }), `shell-pkg-v${ version }`);

      expect(run.code).toStrictEqual(1);
      expect(run.output).toContain('it names no release line');
      expect(run.npm).toStrictEqual([]);
    });

    it('still publishes them to a local registry, which is what the workflow tests do', () => {
      const run = publish(makeFixture({ shellVersion: '99.99.99' }), 'shell-pkg-v99.99.99', { toNpm: false });

      expect(run.code).toStrictEqual(0);
      expect(publishCall(run)).toContain('--registry http://127.0.0.1:4873');
      expect(latestMoves(run)).toStrictEqual([]);
    });
  });

  describe('the tag it is given', () => {
    it('refuses to run without a TAG', () => {
      const run = publish(makeFixture(), '');

      expect(run.code).toStrictEqual(1);
      expect(run.output).toContain('You need to set the TAG variable first');
    });

    it('refuses a tag naming a package it does not publish', () => {
      const run = publish(makeFixture(), 'rancher-components-pkg-v217.0.0');

      expect(run.code).toStrictEqual(1);
      expect(run.output).toContain('something went wrong with the tagging name');
      expect(run.npm).toStrictEqual([]);
    });
  });
});
