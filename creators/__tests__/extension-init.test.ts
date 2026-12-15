/* eslint-disable @typescript-eslint/no-var-requires */
// Unit tests for how creators/extension/init resolves the @rancher/shell version to scaffold
// against. The real script is run with `npm` replaced by a shim on PATH, so the registry is never
// contacted and the shape of the response can be controlled — npm 12 wraps every `--json` result
// in an array where npm 10 and 11 return it directly, and getting that wrong silently pins the
// wrong Shell.
//
// The script is run in a directory that already contains the extension's folder, so it aborts
// right after resolving the version rather than going on to scaffold anything.
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const INIT = path.resolve(__dirname, '../extension/init');
const CREATORS_VERSION = require('../extension/package.json').version;

const SHELL_LATEST = '3.0.14';

interface Options {
  /** dist-tags the shim reports for @rancher/create-extension */
  creatorsTags?: Record<string, string>;
  /** dist-tags the shim reports for @rancher/shell */
  shellTags?: Record<string, string>;
  /** npm 12 wraps `--json` output in an array; npm 10 and 11 do not */
  wrapInArray?: boolean;
}

interface Run {
  code: number;
  output: string;
  /** the tag the creator decided it was installed under */
  inferredTag: string;
  /** the @rancher/shell version it resolved for that tag */
  shellVersion: string;
}

const dirs: string[] = [];

const runInit = (options: Options = {}): Run => {
  const {
    creatorsTags = { 'rancher-2.17': CREATORS_VERSION, latest: '3.1.1' },
    shellTags = { 'rancher-2.17': '217.0.0', latest: SHELL_LATEST },
    wrapInArray = false,
  } = options;

  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'creators-init-'));

  dirs.push(root);

  // the folder the extension would be scaffolded into, so init aborts once it has the version
  fs.mkdirSync(path.join(root, 'my-ext'));
  fs.mkdirSync(path.join(root, 'bin'));

  const body = (value: unknown) => JSON.stringify(wrapInArray ? [value] : value);

  fs.writeFileSync(path.join(root, 'creators-tags.json'), body(creatorsTags));
  fs.writeFileSync(path.join(root, 'shell-tags.json'), body(shellTags));
  fs.writeFileSync(path.join(root, 'bin/npm'), [
    '#!/usr/bin/env bash',
    // `npm view <pkg> version` is not --json and is unwrapped on every npm
    'if [ "$3" == "version" ]; then',
    `  echo "${ SHELL_LATEST }"`,
    '  exit 0',
    'fi',
    'case "$2" in',
    `  *create-extension*) cat "${ path.join(root, 'creators-tags.json') }" ;;`,
    `  *) cat "${ path.join(root, 'shell-tags.json') }" ;;`,
    'esac',
  ].join('\n'), { mode: 0o755 });

  const execOptions = {
    cwd:      root,
    encoding: 'utf8',
    env:      { ...process.env, PATH: `${ path.join(root, 'bin') }${ path.delimiter }${ process.env.PATH }` },
  };

  let code = 0;
  let output = '';

  try {
    output = execFileSync('node', [INIT, 'my-ext'], execOptions);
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

afterAll(() => dirs.forEach((dir) => fs.rmSync(dir, { recursive: true, force: true })));

describe('creators/extension/init', () => {
  describe('resolving the Shell version for the line it was installed from', () => {
    it.each([
      ['npm 10 and 11, a plain object', false],
      ['npm 12, wrapped in an array', true],
    ])('works on %s', (_label, wrapInArray) => {
      const run = runInit({ wrapInArray });

      expect(run.inferredTag).toStrictEqual('rancher-2.17');
      expect(run.shellVersion).toStrictEqual('217.0.0');
    });

    it('refuses rather than falling back to latest when the Shell has no tag for the line', () => {
      const run = runInit({ shellTags: { latest: SHELL_LATEST } });

      expect(run.code).toStrictEqual(1);
      expect(run.output).toContain("has no 'rancher-2.17' tag");
      expect(run.output).not.toContain(`Using version ${ SHELL_LATEST }`);
    });

    it('still refuses on npm 12, where the unwrap is what lets the check see the tag at all', () => {
      const run = runInit({ shellTags: { latest: SHELL_LATEST }, wrapInArray: true });

      expect(run.code).toStrictEqual(1);
      expect(run.output).toContain("has no 'rancher-2.17' tag");
    });
  });

  describe('when no release line is involved', () => {
    it.each([
      ['npm 10 and 11', false],
      ['npm 12', true],
    ])('falls back to the latest Shell on %s', (_label, wrapInArray) => {
      // No tag matches the installed creators version, so it infers `latest` and takes whatever
      // Shell that points at — the behaviour for anyone not on a release line
      const run = runInit({
        creatorsTags: { latest: '3.1.1' }, shellTags: { 'rancher-2.17': '217.0.0' }, wrapInArray
      });

      expect(run.inferredTag).toStrictEqual('latest');
      expect(run.shellVersion).toStrictEqual(SHELL_LATEST);
    });
  });
});
