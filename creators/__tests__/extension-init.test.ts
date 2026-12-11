/* eslint-disable @typescript-eslint/no-var-requires */
// Unit tests for how creators/extension/init resolves the @rancher/shell version to scaffold
// against. The creators package is copied into a throwaway directory so its version — which is
// what decides the release line — can be set per test, and `npm` is replaced by a shim on PATH
// so the registry is never contacted and the shape of its reply can be controlled.
//
// The shape matters: npm 12 wraps every `--json` result in an array where npm 10 and 11 return
// it directly, and getting that wrong silently pins the wrong Shell.
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const CREATORS = path.resolve(__dirname, '../extension');
const NODE_MODULES = path.resolve(__dirname, '../../node_modules');

const SHELL_LATEST = '3.0.14';
const NOOP = '#!/usr/bin/env node\nprocess.exit(0);\n';

interface Options {
  /** the version of the creators build being run, which is what names its line */
  creatorsVersion?: string;
  /** the dist-tag the publish baked into the tarball; null for a pre-scheme build with none */
  bakedTag?: string | null;
  /** dist-tags the shim reports for @rancher/shell */
  shellTags?: Record<string, string>;
  /** dist-tags the shim reports for @rancher/create-extension, for pre-scheme versions */
  creatorsTags?: Record<string, string>;
  /** npm 12 wraps `--json` output in an array; npm 10 and 11 do not */
  wrapInArray?: boolean;
  /** arguments to run init with */
  args?: string[];
}

interface Run {
  code: number;
  output: string;
  /** the tag the creator decided it was installed under */
  inferredTag: string;
  /** the @rancher/shell version it resolved */
  shellVersion: string;
}

const dirs: string[] = [];

const runInit = (options: Options = {}): Run => {
  const {
    creatorsVersion = '217.0.0',
    bakedTag = 'rancher-2.17',
    shellTags = {
      'rancher-2.17': '217.0.0', 'rancher-2.18': '218.0.0', latest: SHELL_LATEST
    },
    creatorsTags = { latest: '3.1.1' },
    wrapInArray = false,
    args = ['my-ext'],
  } = options;

  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'creators-init-'));

  dirs.push(root);

  fs.cpSync(CREATORS, path.join(root, 'extension'), { recursive: true });

  // the creator requires fs-extra and friends, which node resolves by walking up from where the
  // script sits — outside the repo there is nothing to find
  fs.symlinkSync(NODE_MODULES, path.join(root, 'node_modules'), 'dir');

  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'extension/package.json'), 'utf8'));

  fs.writeFileSync(path.join(root, 'extension/package.json'), JSON.stringify({ ...pkg, version: creatorsVersion }));

  // what generate-creators-annotations.js bakes in at publish time
  fs.writeFileSync(path.join(root, 'extension/release-line.json'), JSON.stringify({ distTag: bakedTag }));

  // the stages after the version is resolved belong to other scripts, which have tests of their own
  ['app/init', 'pkg/init', 'update/init'].forEach((script) => {
    fs.writeFileSync(path.join(root, 'extension', script), NOOP, { mode: 0o755 });
  });

  const body = (value: unknown) => JSON.stringify(wrapInArray ? [value] : value);

  fs.mkdirSync(path.join(root, 'bin'));
  fs.writeFileSync(path.join(root, 'creators-tags.json'), body(creatorsTags));
  fs.writeFileSync(path.join(root, 'shell-tags.json'), body(shellTags));
  fs.writeFileSync(path.join(root, 'bin/npm'), [
    '#!/usr/bin/env bash',
    // `npm view <pkg> version` is not --json, so it is unwrapped on every npm
    'if [ "$3" == "version" ]; then',
    `  echo "${ SHELL_LATEST }"`,
    '  exit 0',
    'fi',
    'case "$2" in',
    `  *create-extension*) cat "${ path.join(root, 'creators-tags.json') }" ;;`,
    `  *) cat "${ path.join(root, 'shell-tags.json') }" ;;`,
    'esac',
  ].join('\n'), { mode: 0o755 });

  // the folder the extension would be scaffolded into, so init stops once it has the version
  fs.mkdirSync(path.join(root, 'run/my-ext'), { recursive: true });

  const execOptions = {
    cwd:      path.join(root, 'run'),
    encoding: 'utf8',
    env:      { ...process.env, PATH: `${ path.join(root, 'bin') }${ path.delimiter }${ process.env.PATH }` },
  };

  let code = 0;
  let output = '';

  try {
    output = execFileSync('node', [path.join(root, 'extension/init'), ...args], execOptions);
  } catch (e: any) {
    code = e.status;
    output = `${ e.stdout ?? '' }${ e.stderr ?? '' }`;
  }

  return {
    code,
    output,
    inferredTag:  output.match(/Inferred tag used: (\S+)/)?.[1] ?? '',
    shellVersion: output.match(/Using version (\S+) for @rancher\/shell/)?.[1] ?? '',
  };
};

const BOTH_NPMS: [string, boolean][] = [
  ['npm 10 and 11, a plain object', false],
  ['npm 12, wrapped in an array', true],
];

afterAll(() => dirs.forEach((dir) => fs.rmSync(dir, { recursive: true, force: true })));

describe('creators/extension/init', () => {
  describe('resolving the Shell for the line the creators build belongs to', () => {
    it.each(BOTH_NPMS)('takes the line\'s Shell on %s', (_label, wrapInArray) => {
      const run = runInit({ wrapInArray });

      expect(run.inferredTag).toStrictEqual('rancher-2.17');
      expect(run.shellVersion).toStrictEqual('217.0.0');
    });

    it.each(BOTH_NPMS)('takes the pre-release Shell for a pre-release creators on %s', (_label, wrapInArray) => {
      const run = runInit({
        creatorsVersion: '218.0.0-rc.1',
        bakedTag:        'latest-pre-release',
        shellTags:       { 'latest-pre-release': '218.0.0-rc.3', latest: SHELL_LATEST },
        wrapInArray,
      });

      expect(run.inferredTag).toStrictEqual('latest-pre-release');
      expect(run.shellVersion).toStrictEqual('218.0.0-rc.3');
    });

    it.each(BOTH_NPMS)('takes the line\'s own pre-release Shell for a build from a cut release branch, on %s', (_label, wrapInArray) => {
      // The case the baked tag exists for: 217.0.0-rc.1 is master's before the 2.17 cut and the
      // release branch's after, so the version cannot say which tag it went to. Deriving it here
      // would send a release-branch build to master's `latest-pre-release` and the wrong Shell.
      const run = runInit({
        creatorsVersion: '217.1.0-rc.1',
        bakedTag:        'rancher-2.17-pre-release',
        shellTags:       {
          'rancher-2.17-pre-release': '217.1.0-rc.2', 'latest-pre-release': '218.0.0-rc.1', latest: SHELL_LATEST
        },
        wrapInArray,
      });

      expect(run.inferredTag).toStrictEqual('rancher-2.17-pre-release');
      expect(run.shellVersion).toStrictEqual('217.1.0-rc.2');
    });

    it.each(BOTH_NPMS)('refuses rather than falling back to latest when the line has no Shell, on %s', (_label, wrapInArray) => {
      const run = runInit({ shellTags: { latest: SHELL_LATEST }, wrapInArray });

      expect(run.code).toStrictEqual(1);
      expect(run.output).toContain('has no "rancher-2.17" release');
      expect(run.shellVersion).toStrictEqual('');
    });
  });

  describe('moving an extension to another line with --update', () => {
    it.each(BOTH_NPMS)('takes the target line\'s Shell, not its own, on %s', (_label, wrapInArray) => {
      const run = runInit({ args: ['--update', '2.18'], wrapInArray });

      expect(run.inferredTag).toStrictEqual('rancher-2.17');
      expect(run.shellVersion).toStrictEqual('218.0.0');
    });

    it('refuses when the target line has no Shell published yet', () => {
      const run = runInit({ args: ['--update', '2.19'] });

      expect(run.code).toStrictEqual(1);
      expect(run.output).toContain('has no "rancher-2.19" release');
    });

    it.each([
      ['v2.18'],
      ['2.18.0'],
      ['release-2.18'],
      ['2'],
    ])('refuses %p rather than quietly updating in place', (target) => {
      // Ignoring it would refresh the current line and exit 0, which is indistinguishable from
      // a move that worked
      const run = runInit({ args: ['--update', target] });

      expect(run.code).toStrictEqual(1);
      expect(run.output).toContain(`"${ target }" is not a Rancher line`);
    });

    it('still accepts --update with no target, which refreshes the current line', () => {
      const run = runInit({ args: ['--update'] });

      expect(run.inferredTag).toStrictEqual('rancher-2.17');
      expect(run.shellVersion).toStrictEqual('217.0.0');
    });

    it('still accepts --update followed by another flag', () => {
      const run = runInit({ args: ['--update', '-f'] });

      expect(run.inferredTag).toStrictEqual('rancher-2.17');
      expect(run.shellVersion).toStrictEqual('217.0.0');
    });
  });

  describe('versions from before the release-line scheme', () => {
    it.each(BOTH_NPMS)('matches the creators version against npm the old way, on %s', (_label, wrapInArray) => {
      const run = runInit({
        creatorsVersion: '3.1.1',
        bakedTag:        null,
        creatorsTags:    { 'legacy-v2': '3.1.1', latest: '3.2.0' },
        shellTags:       { 'legacy-v2': '2.0.3', latest: SHELL_LATEST },
        wrapInArray,
      });

      expect(run.inferredTag).toStrictEqual('legacy-v2');
      expect(run.shellVersion).toStrictEqual('2.0.3');
    });

    it.each(BOTH_NPMS)('falls back to the latest Shell when no tag matches, on %s', (_label, wrapInArray) => {
      // No release line is involved, so there is nothing to get wrong by taking `latest`
      const run = runInit({
        creatorsVersion: '3.1.1',
        bakedTag:        null,
        creatorsTags:    { latest: '3.2.0' },
        shellTags:       { 'rancher-2.17': '217.0.0' },
        wrapInArray,
      });

      expect(run.inferredTag).toStrictEqual('latest');
      expect(run.shellVersion).toStrictEqual(SHELL_LATEST);
    });
  });
});
