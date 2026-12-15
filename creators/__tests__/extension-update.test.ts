/* eslint-disable @typescript-eslint/no-var-requires */
// Unit tests for creators/extension/update/init — the command an extension author runs to repin
// `@rancher/shell`, and with a line argument to move the extension onto another Rancher line.
//
// It is spawned against a throwaway git repository holding a scaffolded-looking extension, with
// `git` and `yarn` shimmed so nothing reaches the network. The refusals are what matter here:
// this rewrites files the author owns, and the only thing protecting them is that it stops
// before writing when it cannot finish.
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const CREATORS = path.resolve(__dirname, '../extension');
const NODE_MODULES = path.resolve(__dirname, '../../node_modules');

const SHELL_VERSION = '218.0.0';

interface Options {
  /** the version of the creators build being run, which is what names the line it moves from */
  creatorsVersion?: string;
  /** leave an uncommitted change behind, so the clean-tree check has something to find */
  dirty?: boolean;
  /** make `git ls-remote` return nothing, as it would for a branch that has not been cut */
  branchMissing?: boolean;
  /** arguments after the two the creator passes through */
  args?: string[];
}

interface Run {
  code: number;
  output: string;
  /** the extension's own package.json after the run */
  appPackage: Record<string, any>;
  /** the chart annotations on the extension under pkg/ after the run */
  annotations: Record<string, string>;
}

const dirs: string[] = [];

const runUpdate = (options: Options = {}): Run => {
  const {
    creatorsVersion = '217.0.0',
    dirty = false,
    branchMissing = false,
    args = ['--update', '2.18'],
  } = options;

  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'creators-update-'));

  dirs.push(root);

  fs.cpSync(CREATORS, path.join(root, 'extension'), { recursive: true });
  fs.symlinkSync(NODE_MODULES, path.join(root, 'node_modules'), 'dir');

  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'extension/package.json'), 'utf8'));

  fs.writeFileSync(path.join(root, 'extension/package.json'), JSON.stringify({ ...pkg, version: creatorsVersion }));

  // the extension the author is updating
  const app = path.join(root, 'app');

  fs.mkdirSync(path.join(app, 'pkg/my-ext'), { recursive: true });
  fs.writeFileSync(path.join(app, 'package.json'), `${ JSON.stringify({ name: 'my-app', dependencies: { '@rancher/shell': '217.0.0' } }, null, 2) }\n`);
  fs.writeFileSync(path.join(app, 'pkg/my-ext/package.json'), `${ JSON.stringify({
    name:    'my-ext',
    rancher: {
      annotations: {
        'catalog.cattle.io/rancher-version':       '>= 2.17.0-0 < 2.20.0-0',
        'catalog.cattle.io/ui-shell-version':      '>= 217.0.0 < 220.0.0',
        'catalog.cattle.io/ui-extensions-version': '>= 217.0.0 < 220.0.0',
      }
    }
  }, null, 2) }\n`);

  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: app });
  execFileSync('git', ['config', 'user.email', 'tests@rancher.invalid'], { cwd: app });
  execFileSync('git', ['config', 'user.name', 'tests'], { cwd: app });
  execFileSync('git', ['add', '-A'], { cwd: app });
  execFileSync('git', ['commit', '-qm', 'scaffolded'], { cwd: app });

  if (dirty) {
    fs.writeFileSync(path.join(app, 'untracked.txt'), 'uncommitted\n');
  }

  // `yarn install` would reach the network; `git ls-remote` is how the move resolves the branch
  // head it repins workflows to, and returning nothing is what a not-yet-cut line looks like
  fs.mkdirSync(path.join(root, 'bin'));
  fs.writeFileSync(path.join(root, 'bin/yarn'), '#!/usr/bin/env bash\nexit 0\n', { mode: 0o755 });
  fs.writeFileSync(path.join(root, 'bin/git'), [
    '#!/usr/bin/env bash',
    ...branchMissing ? ['if [ "$1" == "ls-remote" ]; then exit 0; fi'] : [],
    'exec /usr/bin/git "$@"',
  ].join('\n'), { mode: 0o755 });

  let code = 0;
  let output = '';

  try {
    output = execFileSync('node', [path.join(root, 'extension/update/init'), SHELL_VERSION, 'rancher-2.17', ...args], {
      cwd:      app,
      encoding: 'utf8',
      env:      { ...process.env, PATH: `${ path.join(root, 'bin') }${ path.delimiter }${ process.env.PATH }` },
    });
  } catch (e: any) {
    code = e.status;
    output = `${ e.stdout ?? '' }${ e.stderr ?? '' }`;
  }

  return {
    code,
    output,
    appPackage:  JSON.parse(fs.readFileSync(path.join(app, 'package.json'), 'utf8')),
    annotations: JSON.parse(fs.readFileSync(path.join(app, 'pkg/my-ext/package.json'), 'utf8')).rancher.annotations,
  };
};

afterAll(() => dirs.forEach((dir) => fs.rmSync(dir, { recursive: true, force: true })));

describe('creators/extension/update/init', () => {
  describe('a move that cannot finish leaves the extension untouched', () => {
    it('does not repin @rancher/shell when the target line has no branch', () => {
      // The pin is written after the move for exactly this reason. Writing it first would
      // leave the extension on the new Shell with its annotations still on the old line.
      const run = runUpdate({ branchMissing: true });

      expect(run.code).toStrictEqual(1);
      expect(run.appPackage.dependencies['@rancher/shell']).toStrictEqual('217.0.0');
    });

    it('does not rewrite the chart annotations either', () => {
      const run = runUpdate({ branchMissing: true });

      expect(run.annotations['catalog.cattle.io/ui-shell-version']).toStrictEqual('>= 217.0.0 < 220.0.0');
      expect(run.annotations['catalog.cattle.io/rancher-version']).toStrictEqual('>= 2.17.0-0 < 2.20.0-0');
    });

    it('says the move failed rather than reporting success', () => {
      const run = runUpdate({ branchMissing: true });

      expect(run.output).toContain('Failed to move the extension to 2.18');
    });
  });

  describe('refusing a malformed target line', () => {
    it.each([
      ['v2.18'],
      ['2.18.0'],
      ['release-2.18'],
    ])('refuses %p and changes nothing', (target) => {
      const run = runUpdate({ args: ['--update', target] });

      expect(run.code).toStrictEqual(1);
      expect(run.output).toContain('is not a Rancher line');
      expect(run.appPackage.dependencies['@rancher/shell']).toStrictEqual('217.0.0');
      expect(run.annotations['catalog.cattle.io/ui-shell-version']).toStrictEqual('>= 217.0.0 < 220.0.0');
    });
  });

  describe('refusing to run on a dirty tree', () => {
    it('changes nothing, because the diff is the only thing protecting the author', () => {
      const run = runUpdate({ dirty: true });

      expect(run.code).toStrictEqual(1);
      expect(run.output).toContain('not clean');
      expect(run.appPackage.dependencies['@rancher/shell']).toStrictEqual('217.0.0');
      expect(run.annotations['catalog.cattle.io/ui-shell-version']).toStrictEqual('>= 217.0.0 < 220.0.0');
    });

    it('runs anyway with -f, for someone who means it', () => {
      const run = runUpdate({ dirty: true, args: ['--update', '-f'] });

      expect(run.code).toStrictEqual(0);
      expect(run.appPackage.dependencies['@rancher/shell']).toStrictEqual(SHELL_VERSION);
    });
  });

  describe('a plain refresh, with no target line', () => {
    it('repins @rancher/shell and leaves the annotations alone', () => {
      const run = runUpdate({ args: ['--update'] });

      expect(run.code).toStrictEqual(0);
      expect(run.appPackage.dependencies['@rancher/shell']).toStrictEqual(SHELL_VERSION);
      expect(run.annotations['catalog.cattle.io/ui-shell-version']).toStrictEqual('>= 217.0.0 < 220.0.0');
    });
  });
});
