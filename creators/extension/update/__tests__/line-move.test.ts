/* eslint-disable @typescript-eslint/no-var-requires */
// Unit tests for line-move.js, which moves an extension from one Rancher release line to the
// next: shifting the chart annotation ranges, and repinning the reusable workflows.
//
// latestBranchSha and moveToLine are not covered here - both reach rancher/dashboard over the
// network, so they are exercised by hand rather than in unit tests.
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

const {
  lineMinor,
  shiftShellRange,
  shiftRancherRange,
  targetAnnotations,
  updatePackageAnnotations,
  updateWorkflowPins
} = require('../line-move');

const RANCHER_VERSION = 'catalog.cattle.io/rancher-version';
const SHELL_VERSION = 'catalog.cattle.io/ui-shell-version';
const EXTENSIONS_VERSION = 'catalog.cattle.io/ui-extensions-version';

// What a 2.17 creators build bakes in, and so what a move starts from
const BAKED = {
  [RANCHER_VERSION]:    '>= 2.17.0-0',
  [EXTENSIONS_VERSION]: '>= 217.0.0 < 220.0.0',
  [SHELL_VERSION]:      '>= 217.0.0 < 220.0.0'
};

let workDir: string;

const write = (relative: string, contents: string) => {
  const file = path.join(workDir, relative);

  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, contents);

  return file;
};

const readJson = (relative: string) => JSON.parse(fs.readFileSync(path.join(workDir, relative), 'utf8'));

beforeEach(() => {
  workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'line-move-'));
});

afterEach(() => {
  fs.rmSync(workDir, { recursive: true, force: true });
});

describe('fx: lineMinor', () => {
  it('reads the minor out of a line', () => {
    expect(lineMinor('2.18')).toStrictEqual(18);
  });

  it('handles a three digit minor', () => {
    expect(lineMinor('2.100')).toStrictEqual(100);
  });

  it('rejects a full version rather than a line', () => {
    expect(lineMinor('2.18.0')).toBeNull();
  });

  it('rejects a Rancher 3 line, which this scheme cannot express', () => {
    expect(lineMinor('3.0')).toBeNull();
  });

  it('rejects nonsense', () => {
    expect(lineMinor('')).toBeNull();
    expect(lineMinor(undefined)).toBeNull();
  });
});

describe('fx: shiftShellRange', () => {
  it('shifts both bounds by one line', () => {
    expect(shiftShellRange('>= 217.0.0 < 220.0.0', 1)).toStrictEqual('>= 218.0.0 < 221.0.0');
  });

  it('shifts by more than one line', () => {
    expect(shiftShellRange('>= 217.0.0 < 220.0.0', 3)).toStrictEqual('>= 220.0.0 < 223.0.0');
  });

  it('shifts backwards', () => {
    expect(shiftShellRange('>= 217.0.0 < 220.0.0', -1)).toStrictEqual('>= 216.0.0 < 219.0.0');
  });

  it('leaves the range alone for a zero shift', () => {
    expect(shiftShellRange('>= 217.0.0 < 220.0.0', 0)).toStrictEqual('>= 217.0.0 < 220.0.0');
  });

  it('carries over into a three digit minor', () => {
    expect(shiftShellRange('>= 299.0.0 < 2102.0.0', 1)).toStrictEqual('>= 2100.0.0 < 2103.0.0');
  });

  it('does not touch the patch and minor digits', () => {
    expect(shiftShellRange('>= 217.4.2', 1)).toStrictEqual('>= 218.4.2');
  });

  it('handles an open ended range', () => {
    expect(shiftShellRange('>= 217.0.0', 1)).toStrictEqual('>= 218.0.0');
  });

  it.each([
    // only the major names a release line; a minor or patch of 200 or more must not be shifted
    ['>= 217.0.205', '>= 218.0.205'],
    ['>= 217.200.0', '>= 218.200.0'],
    ['>= 217.0.0 < 220.0.300', '>= 218.0.0 < 221.0.300'],
  ])('leaves a large minor or patch alone: %p -> %p', (range, expected) => {
    expect(shiftShellRange(range, 1)).toStrictEqual(expected);
  });

  it.each([
    ['^217.0.0', '^218.0.0'],
    ['~217.0.0', '~218.0.0'],
    ['217.0.0', '218.0.0'],
    ['>=217.0.0', '>=218.0.0'],
  ])('recognises the major after any operator: %p -> %p', (range, expected) => {
    expect(shiftShellRange(range, 1)).toStrictEqual(expected);
  });
});

describe('fx: shiftRancherRange', () => {
  it('shifts the line and keeps the prerelease suffix', () => {
    expect(shiftRancherRange('>= 2.17.0-0', 1)).toStrictEqual('>= 2.18.0-0');
  });

  it('shifts both bounds when there are two', () => {
    expect(shiftRancherRange('>= 2.17.0-0 < 2.20.0-0', 1)).toStrictEqual('>= 2.18.0-0 < 2.21.0-0');
  });

  it('shifts backwards', () => {
    expect(shiftRancherRange('>= 2.17.0-0', -1)).toStrictEqual('>= 2.16.0-0');
  });

  it('leaves the range alone for a zero shift', () => {
    expect(shiftRancherRange('>= 2.17.0-0', 0)).toStrictEqual('>= 2.17.0-0');
  });
});

describe('fx: targetAnnotations', () => {
  it('derives the next line from what the creators build was published with', () => {
    expect(targetAnnotations(BAKED, '2.17', '2.18')).toStrictEqual({
      [RANCHER_VERSION]:    '>= 2.18.0-0',
      [EXTENSIONS_VERSION]: '>= 218.0.0 < 221.0.0',
      [SHELL_VERSION]:      '>= 218.0.0 < 221.0.0'
    });
  });

  it('keeps the support window the line was published with rather than assuming three', () => {
    const narrow = { ...BAKED, [SHELL_VERSION]: '>= 217.0.0 < 218.0.0' };

    expect(targetAnnotations(narrow, '2.17', '2.19')[SHELL_VERSION]).toStrictEqual('>= 219.0.0 < 220.0.0');
  });

  it('writes the retired annotation with the Shell range, so older Rancher rejects the extension', () => {
    const moved = targetAnnotations(BAKED, '2.17', '2.18');

    expect(moved[EXTENSIONS_VERSION]).toStrictEqual(moved[SHELL_VERSION]);
  });

  it('is a no-op when the target is the line it is already on', () => {
    expect(targetAnnotations(BAKED, '2.17', '2.17')).toStrictEqual(BAKED);
  });

  it('allows moving backwards', () => {
    expect(targetAnnotations(BAKED, '2.17', '2.16')[SHELL_VERSION]).toStrictEqual('>= 216.0.0 < 219.0.0');
  });

  it('refuses a target that is not a line', () => {
    expect(() => targetAnnotations(BAKED, '2.17', '2.18.0')).toThrow('both must look like 2.18');
  });

  it('refuses a source that is not a line', () => {
    expect(() => targetAnnotations(BAKED, '217.0.0', '2.18')).toThrow('both must look like 2.18');
  });
});

describe('fx: updatePackageAnnotations', () => {
  const moved = targetAnnotations(BAKED, '2.17', '2.18');

  it('rewrites the annotations on every extension under pkg/', () => {
    write('pkg/one/package.json', JSON.stringify({ name: 'one', rancher: { annotations: BAKED } }));
    write('pkg/two/package.json', JSON.stringify({ name: 'two', rancher: { annotations: BAKED } }));

    expect(updatePackageAnnotations(workDir, moved)).toStrictEqual([
      path.join('pkg', 'one', 'package.json'),
      path.join('pkg', 'two', 'package.json')
    ]);
    expect(readJson('pkg/one/package.json').rancher.annotations).toStrictEqual(moved);
    expect(readJson('pkg/two/package.json').rancher.annotations).toStrictEqual(moved);
  });

  it('keeps annotations it does not own', () => {
    write('pkg/one/package.json', JSON.stringify({
      name:    'one',
      rancher: { annotations: { ...BAKED, 'catalog.cattle.io/ui-extensions-host': 'rancher-manager' } }
    }));

    updatePackageAnnotations(workDir, moved);

    expect(readJson('pkg/one/package.json').rancher.annotations['catalog.cattle.io/ui-extensions-host']).toStrictEqual('rancher-manager');
  });

  it('keeps the rest of the package.json', () => {
    write('pkg/one/package.json', JSON.stringify({
      name: 'one', version: '1.2.0', rancher: { annotations: BAKED }, scripts: { build: 'yarn build' }
    }));

    updatePackageAnnotations(workDir, moved);

    const parsed = readJson('pkg/one/package.json');

    expect(parsed.version).toStrictEqual('1.2.0');
    expect(parsed.scripts).toStrictEqual({ build: 'yarn build' });
  });

  it('leaves a shared library under pkg/ alone, since it is not an extension', () => {
    write('pkg/shared-lib/package.json', JSON.stringify({ name: 'shared-lib', private: true }));

    expect(updatePackageAnnotations(workDir, moved)).toStrictEqual([]);
    expect(readJson('pkg/shared-lib/package.json').rancher).toBeUndefined();
  });

  it('copes with a pkg folder that has no package.json in it', () => {
    fs.mkdirSync(path.join(workDir, 'pkg', 'empty'), { recursive: true });

    expect(updatePackageAnnotations(workDir, moved)).toStrictEqual([]);
  });

  it('copes with no pkg folder at all', () => {
    expect(updatePackageAnnotations(workDir, moved)).toStrictEqual([]);
  });
});

describe('fx: updateWorkflowPins', () => {
  const SHA = 'ec921fe6363025247b41701bcbcbfead65d212b6';
  const pinned = (ref: string) => `jobs:\n  charts:\n    uses: rancher/dashboard/.github/workflows/build-extension-charts.yml@${ ref }\n`;

  it('repins a reusable workflow and records the branch it came from', () => {
    write('.github/workflows/build-extension-charts.yml', pinned('master'));

    expect(updateWorkflowPins(workDir, 'release-2.18', SHA)).toStrictEqual([
      path.join('.github', 'workflows', 'build-extension-charts.yml')
    ]);
    expect(fs.readFileSync(path.join(workDir, '.github/workflows/build-extension-charts.yml'), 'utf8'))
      .toContain(`build-extension-charts.yml@${ SHA } # release-2.18`);
  });

  it('replaces an existing SHA pin and its trailing comment', () => {
    write('.github/workflows/build-extension-charts.yml',
      `${ pinned('9bf23dff6650116673346447bcf0b088e0edb27f # creators-pkg-v3.0.12').trimEnd() }\n`);

    updateWorkflowPins(workDir, 'release-2.18', SHA);

    const after = fs.readFileSync(path.join(workDir, '.github/workflows/build-extension-charts.yml'), 'utf8');

    expect(after).toContain(`@${ SHA } # release-2.18`);
    expect(after).not.toContain('creators-pkg-v3.0.12');
  });

  it('leaves the extension\'s own workflows alone', () => {
    write('.github/workflows/build-test.yaml', 'jobs:\n  test:\n    uses: ./.github/workflows/shared.yaml\n');

    expect(updateWorkflowPins(workDir, 'release-2.18', SHA)).toStrictEqual([]);
    expect(fs.readFileSync(path.join(workDir, '.github/workflows/build-test.yaml'), 'utf8'))
      .toContain('uses: ./.github/workflows/shared.yaml');
  });

  it('repins every reusable workflow an extension happens to have', () => {
    write('.github/workflows/build-extension-charts.yml', pinned('master'));
    write('.github/workflows/build-extension-catalog.yml',
      'jobs:\n  catalog:\n    uses: rancher/dashboard/.github/workflows/build-extension-catalog.yml@master\n');

    expect(updateWorkflowPins(workDir, 'release-2.18', SHA)).toStrictEqual([
      path.join('.github', 'workflows', 'build-extension-catalog.yml'),
      path.join('.github', 'workflows', 'build-extension-charts.yml')
    ]);
  });

  it('repins more than one reference in the same file', () => {
    write('.github/workflows/all.yml', `${ pinned('master') }    uses: rancher/dashboard/.github/workflows/build-extension-catalog.yml@master\n`);

    updateWorkflowPins(workDir, 'release-2.18', SHA);

    const after = fs.readFileSync(path.join(workDir, '.github/workflows/all.yml'), 'utf8');

    expect(after.match(new RegExp(`@${ SHA } # release-2.18`, 'g'))).toHaveLength(2);
  });

  it('ignores files that are not workflows', () => {
    write('.github/workflows/notes.md', 'uses: rancher/dashboard/.github/workflows/build-extension-charts.yml@master\n');

    expect(updateWorkflowPins(workDir, 'release-2.18', SHA)).toStrictEqual([]);
  });

  it('copes with an extension that has no workflows at all', () => {
    expect(updateWorkflowPins(workDir, 'release-2.18', SHA)).toStrictEqual([]);
  });
});
