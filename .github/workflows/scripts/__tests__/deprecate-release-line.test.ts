/* eslint-disable @typescript-eslint/no-var-requires */
// Unit tests for deprecate-release-line.js. `npm deprecate` writes straight to the public
// registry and has no transactional undo, so these cover the refusals rather than the happy
// path — what the script will not do matters more than what it will.
//
// The two refusals that need the registry (a range matching nothing, and `latest` falling inside
// the range) have their decision logic tested here; the lookups themselves are not mocked.
import { SCHEME_FROM_MINOR, validateTarget, versionsOutsideLine, latestIsInRange } from '../deprecate-release-line';

describe('the 2.17 floor', () => {
  it('agrees with the detector about where the scheme starts', () => {
    const actions = require('../release-line-actions');

    expect(SCHEME_FROM_MINOR).toStrictEqual(actions.SCHEME_FROM_MINOR);
  });

  it.each([['2.16'], ['2.15'], ['2.11'], ['2.10']])('refuses %p, which predates the scheme', (line) => {
    expect(() => validateTarget(line, '216.x')).toThrow('predates the release-line versioning scheme');
  });

  it('explains why, rather than just refusing', () => {
    expect(() => validateTarget('2.16', '216.x')).toThrow('shared with every other pre-scheme line');
  });

  it('cannot be opted out of by passing the matching range', () => {
    expect(() => validateTarget('2.16', '216.x')).toThrow();
  });
});

describe('fx: validateTarget', () => {
  it.each([
    ['2.17', '217.x', '217'],
    ['2.18', '218.x', '218'],
    ['2.100', '2100.x', '2100'],
  ])('accepts %p with its own range and returns the major', (line, range, expected) => {
    expect(validateTarget(line, range)).toStrictEqual(expected);
  });

  it('refuses a range belonging to another line', () => {
    expect(() => validateTarget('2.17', '218.x')).toThrow('is not "217.x"');
  });

  it('refuses the pre-scheme 3.x range outright', () => {
    expect(() => validateTarget('2.17', '3.x')).toThrow('is not "217.x"');
  });

  it('refuses a range wide enough to reach other lines', () => {
    expect(() => validateTarget('2.17', '>= 217.0.0')).toThrow('is not "217.x"');
  });

  it('refuses a bare major with no range', () => {
    expect(() => validateTarget('2.17', '217')).toThrow('is not "217.x"');
  });

  it.each([['master'], ['release-2.17'], ['2.17.0'], ['3.0'], ['']])('refuses %p as a line', (line) => {
    expect(() => validateTarget(line, '217.x')).toThrow('does not name a Rancher release line');
  });
});

describe('fx: versionsOutsideLine', () => {
  it('passes a list entirely on the line', () => {
    expect(versionsOutsideLine(['217.0.0', '217.0.1', '217.1.0'], '217')).toStrictEqual([]);
  });

  it('catches a version from another line', () => {
    expect(versionsOutsideLine(['217.0.1', '218.0.0'], '217')).toStrictEqual(['218.0.0']);
  });

  it('catches a pre-scheme version', () => {
    expect(versionsOutsideLine(['3.0.16'], '217')).toStrictEqual(['3.0.16']);
  });

  it('treats a prerelease on the line as on the line, since a retirement takes its RCs too', () => {
    expect(versionsOutsideLine(['217.0.0-rc.1'], '217')).toStrictEqual([]);
  });
});

describe('fx: latestIsInRange', () => {
  it('refuses when latest is on the line being retired', () => {
    expect(latestIsInRange('217.0.4', '217')).toBe(true);
  });

  it('allows when latest has already moved on', () => {
    expect(latestIsInRange('218.0.1', '217')).toBe(false);
  });

  it('allows when latest is still a pre-scheme version', () => {
    expect(latestIsInRange('3.0.14', '217')).toBe(false);
  });

  it('allows when there is no latest at all', () => {
    expect(latestIsInRange(undefined, '217')).toBe(false);
  });
});

// The paths that reach the registry, driven end to end against a shimmed `npm` on PATH. The
// script is run as a subprocess so the shim is the only npm it can see — nothing here can touch
// the real registry even if a refusal were removed.
describe('the registry paths, with npm shimmed', () => {
  const fs = require('fs');
  const os = require('os');
  const path = require('path');
  const { execFileSync } = require('child_process');

  const SCRIPT = path.resolve(__dirname, '../deprecate-release-line.js');
  const dirs: string[] = [];

  interface Registry {
    /** every version the package has published */
    versions?: string[];
    /** what `npm view pkg@<range> version` resolves to — npm excludes prereleases here */
    rangeResolves?: string[];
    distTags?: Record<string, string> | null;
    /** dist-tags for @rancher/create-extension only, when the two packages differ */
    creatorsDistTags?: Record<string, string> | null;
    /** npm 12 wraps every --json result in an array */
    wrapInArray?: boolean;
  }

  const run = (args: string[], registry: Registry = {}, extraEnv: Record<string, string> = {}) => {
    const {
      versions = ['3.0.14', '217.0.0-rc.1', '217.0.0', '217.1.0'],
      rangeResolves = ['217.0.0', '217.1.0'],
      distTags = { latest: '218.0.0', 'rancher-2.17': '217.1.0' },
      creatorsDistTags = distTags,
      wrapInArray = false,
    } = registry;

    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'deprecate-'));

    dirs.push(root);

    const body = (value: unknown) => JSON.stringify(wrapInArray ? [value] : value);

    fs.writeFileSync(path.join(root, 'versions.json'), JSON.stringify(wrapInArray ? [versions] : versions));
    fs.writeFileSync(path.join(root, 'range.json'), JSON.stringify(wrapInArray ? [rangeResolves] : rangeResolves));
    fs.writeFileSync(path.join(root, 'dist-tags.json'), distTags === null ? 'null' : body(distTags));
    fs.writeFileSync(path.join(root, 'creators-dist-tags.json'), creatorsDistTags === null ? 'null' : body(creatorsDistTags));
    fs.mkdirSync(path.join(root, 'bin'));
    fs.writeFileSync(path.join(root, 'bin/npm'), [
      '#!/usr/bin/env bash',
      'echo "npm $*" >> "$NPM_LOG"',
      'case "$1 $3" in',
      `  "view versions") cat "${ path.join(root, 'versions.json') }" ;;`,
      // the two packages can disagree, which is what makes the ordering matter
      '  "view dist-tags")',
      `    case "$2" in *create-extension*) cat "${ path.join(root, 'creators-dist-tags.json') }" ;; *) cat "${ path.join(root, 'dist-tags.json') }" ;; esac`,
      '    ;;',
      // `npm view pkg@range version`, which is the only call carrying an @range
      `  "view version") cat "${ path.join(root, 'range.json') }" ;;`,
      'esac',
      'exit 0',
    ].join('\n'), { mode: 0o755 });

    const npmLog = path.join(root, 'npm.log');

    fs.writeFileSync(npmLog, '');

    let code = 0;
    let output = '';

    try {
      output = execFileSync('node', [SCRIPT, ...args], {
        encoding: 'utf8',
        env:      {
          ...process.env, PATH: `${ path.join(root, 'bin') }${ path.delimiter }${ process.env.PATH }`, NPM_LOG: npmLog, ...extraEnv
        },
      });
    } catch (e: any) {
      code = e.status;
      output = `${ e.stdout ?? '' }${ e.stderr ?? '' }`;
    }

    const calls = fs.readFileSync(npmLog, 'utf8').split('\n').filter(Boolean);

    return {
      code, output, calls, deprecations: calls.filter((c: string) => c.startsWith('npm deprecate'))
    };
  };

  afterAll(() => dirs.forEach((dir) => fs.rmSync(dir, { recursive: true, force: true })));

  describe('--verify, which is what CI runs', () => {
    it('never calls npm deprecate at all, so it needs no credentials', () => {
      const result = run(['2.17', '217.x', '--verify']);

      expect(result.code).toStrictEqual(0);
      expect(result.deprecations).toStrictEqual([]);
      expect(result.calls.every((c: string) => c.startsWith('npm view'))).toBe(true);
    });

    it('prints the command an operator has to run, for both packages', () => {
      const result = run(['2.17', '217.x', '--verify']);

      expect(result.output).toContain('Every check passed for 2.17');
      expect(result.output).toContain('npm deprecate "@rancher/shell@217.x"');
      expect(result.output).toContain('npm deprecate "@rancher/create-extension@217.x"');
    });

    it('still applies every refusal, so a line that cannot be retired is caught early', () => {
      const result = run(['2.17', '217.x', '--verify'], { distTags: { latest: '217.1.0' } });

      expect(result.code).toStrictEqual(1);
      expect(result.output).toContain('still looks like the GA line');
    });

    describe('the commands file the job summary is built from', () => {
      // This file is the only way the command reaches whoever retires the line. If the write
      // broke, the summary would say nothing can be deprecated for a line that can.
      const commandsFile = () => {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'deprecate-commands-'));

        dirs.push(dir);

        return path.join(dir, 'deprecate-commands.txt');
      };

      it('writes the command for every package', () => {
        const file = commandsFile();

        run(['2.17', '217.x', '--verify'], {}, { DEPRECATE_COMMANDS_FILE: file });

        const written = fs.readFileSync(file, 'utf8');

        expect(written).toContain('npm deprecate "@rancher/shell@217.x"');
        expect(written).toContain('npm deprecate "@rancher/create-extension@217.x"');
        expect(written.endsWith('\n')).toBe(true);
      });

      it('appends, because more than one line can retire in a single change', () => {
        const file = commandsFile();

        run(['2.17', '217.x', '--verify'], {}, { DEPRECATE_COMMANDS_FILE: file });
        run(['2.18', '218.x', '--verify'], {
          versions: ['218.0.0'], rangeResolves: ['218.0.0'], distTags: { latest: '219.0.0' }
        }, { DEPRECATE_COMMANDS_FILE: file });

        const lines = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean);

        expect(lines).toHaveLength(4);
        expect(lines.filter((l: string) => l.includes('@217.x'))).toHaveLength(2);
        expect(lines.filter((l: string) => l.includes('@218.x'))).toHaveLength(2);
      });

      it('writes nothing when the line was refused', () => {
        const file = commandsFile();

        run(['2.17', '217.x', '--verify'], { distTags: { latest: '217.1.0' } }, { DEPRECATE_COMMANDS_FILE: file });

        expect(fs.existsSync(file)).toBe(false);
      });
    });
  });

  describe('--execute and --dry-run wiring', () => {
    it('passes --dry-run to npm when --execute is not given', () => {
      const result = run(['2.17', '217.x']);

      expect(result.code).toStrictEqual(0);
      expect(result.output).toContain('Dry run — would deprecate');
      expect(result.deprecations).toHaveLength(2);
      result.deprecations.forEach((call: string) => expect(call).toContain('--dry-run'));
    });

    it('drops --dry-run only when --execute is given', () => {
      const result = run(['2.17', '217.x', '--execute']);

      expect(result.code).toStrictEqual(0);
      expect(result.output).toContain('Deprecating 2.17');
      expect(result.deprecations).toHaveLength(2);
      result.deprecations.forEach((call: string) => expect(call).not.toContain('--dry-run'));
    });

    it('covers both published packages', () => {
      const result = run(['2.17', '217.x', '--execute']);

      expect(result.deprecations.some((c: string) => c.includes('@rancher/shell@217.x'))).toBe(true);
      expect(result.deprecations.some((c: string) => c.includes('@rancher/create-extension@217.x'))).toBe(true);
    });
  });

  describe('what it reports it will deprecate', () => {
    it('lists the release candidates too, because deprecate matches them and npm view does not', () => {
      const result = run(['2.17', '217.x']);

      expect(result.output).toContain('217.0.0-rc.1');
      expect(result.output).toContain('3 version(s) on 2.17');
    });

    it('leaves other lines out of the list', () => {
      const result = run(['2.17', '217.x']);

      expect(result.output).not.toContain('3.0.14');
    });
  });

  describe('refusals that need the registry', () => {
    it('refuses when the line has published nothing', () => {
      const result = run(['2.17', '217.x'], { versions: ['3.0.14'] });

      expect(result.code).toStrictEqual(1);
      expect(result.output).toContain('matched no published version');
      expect(result.deprecations).toStrictEqual([]);
    });

    it('refuses when npm resolves the range outside the line', () => {
      const result = run(['2.17', '217.x'], { rangeResolves: ['217.0.0', '218.0.0'] });

      expect(result.code).toStrictEqual(1);
      expect(result.output).toContain('resolved to versions outside 2.17');
      expect(result.deprecations).toStrictEqual([]);
    });

    it('refuses when latest is still on the line being retired', () => {
      const result = run(['2.17', '217.x'], { distTags: { latest: '217.1.0' } });

      expect(result.code).toStrictEqual(1);
      expect(result.output).toContain('still looks like the GA line');
      expect(result.deprecations).toStrictEqual([]);
    });

    it('refuses when latest cannot be read at all, rather than treating it as out of range', () => {
      const result = run(['2.17', '217.x'], { distTags: null });

      expect(result.code).toStrictEqual(1);
      expect(result.output).toContain('could not read @rancher/shell@latest');
      expect(result.deprecations).toStrictEqual([]);
    });
  });

  describe('checking every package before writing any of them', () => {
    it('deprecates nothing when the second package fails its checks', () => {
      // `npm deprecate` has no transactional undo. Checking and writing one package at a time
      // would leave @rancher/shell deprecated and the retirement half-applied.
      const result = run(['2.17', '217.x', '--execute'], { creatorsDistTags: { latest: '217.1.0' } });

      expect(result.code).toStrictEqual(1);
      expect(result.output).toContain('still looks like the GA line');
      expect(result.deprecations).toStrictEqual([]);
    });

    it('still deprecates both when both pass', () => {
      const result = run(['2.17', '217.x', '--execute']);

      expect(result.deprecations).toHaveLength(2);
    });

    it('reports the first package before refusing on the second, so the log says why', () => {
      const result = run(['2.17', '217.x', '--execute'], { creatorsDistTags: { latest: '217.1.0' } });

      expect(result.output).toContain('@rancher/shell: 3 version(s) on 2.17');
      expect(result.output).toContain('@rancher/create-extension@latest is 217.1.0');
    });
  });

  describe('on npm 12, where every --json result is wrapped in an array', () => {
    it('still reads latest, so the GA refusal keeps working', () => {
      const result = run(['2.17', '217.x'], { distTags: { latest: '217.1.0' }, wrapInArray: true });

      expect(result.code).toStrictEqual(1);
      expect(result.output).toContain('still looks like the GA line');
      expect(result.deprecations).toStrictEqual([]);
    });

    it('still deprecates normally when the refusals pass', () => {
      const result = run(['2.17', '217.x', '--execute'], { wrapInArray: true });

      expect(result.code).toStrictEqual(0);
      expect(result.deprecations).toHaveLength(2);
    });
  });
});
