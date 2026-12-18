/* eslint-disable @typescript-eslint/no-var-requires */
// Unit tests for apply-release-line-changes.js, which writes one side of a branch cut into a
// checkout. It is run as a subprocess against a fixture directory, pointed there with
// RELEASE_LINE_BASE_DIR, so these never touch the real repo.
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

const { execFileSync } = require('child_process');

const SCRIPT = path.resolve(__dirname, '../apply-release-line-changes.js');

const PLAN = {
  cut: {
    line:          '2.17',
    branch:        'release-2.17',
    releaseBranch: { shellVersion: '217.0.0', creatorsVersion: '217.0.0' },
    master:        {
      line: '2.18', shellVersion: '218.0.0-rc.1', creatorsVersion: '218.0.0-rc.1'
    }
  },
  eol: []
};

let workDir: string;
// Master's checkout, which the workflow puts beside the branch being prepared. Kept apart from
// workDir so a test can tell master's metadata from the branch's inherited copy.
let masterDir: string;

const write = (relative: string, contents: string) => {
  const file = path.join(workDir, relative);

  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, contents);
};

const read = (relative: string) => fs.readFileSync(path.join(workDir, relative), 'utf8');
const readJson = (relative: string) => JSON.parse(read(relative));

const run = (side: string, plan: unknown = PLAN) => {
  const planFile = path.join(workDir, 'plan.json');

  fs.writeFileSync(planFile, JSON.stringify(plan));

  return execFileSync('node', [SCRIPT, side, planFile], {
    encoding: 'utf8',
    env:      {
      ...process.env, RELEASE_LINE_BASE_DIR: workDir, RELEASE_LINE_MASTER_DIR: masterDir
    }
  }).trim().split('\n').filter(Boolean);
};

const runExpectingFailure = (side: string, plan: unknown = PLAN) => {
  try {
    run(side, plan);
  } catch (e: any) {
    return String(e.stderr || e.message);
  }

  throw new Error('expected the script to exit non-zero');
};

beforeEach(() => {
  workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'apply-cut-'));
  masterDir = fs.mkdtempSync(path.join(os.tmpdir(), 'apply-cut-master-'));

  write('shell/package.json', `${ JSON.stringify({ name: '@rancher/shell', version: '217.0.0-rc.1' }, null, 2) }\n`);
  write('creators/extension/package.json', `${ JSON.stringify({ name: '@rancher/create-extension', version: '217.0.0-rc.1' }, null, 2) }\n`);
  write('.github/workflows/nightly.yml',
    'jobs:\n  a:\n    uses: rancher/dashboard/.github/workflows/build-extension-charts.yml@9bf23df # creators-pkg-v3.0.12\n');
  write('.github/workflows/check-plugins.yaml',
    'name: check-plugins-build\non:\n  pull_request:\n    branches:\n      - master\nenv:\n  TEST_PERSIST_BUILD: true\n');
  write('branches-metadata.json', `${ JSON.stringify({
    branches: {
      master: {
        milestone: { version: 'v2.18.0', eol: false },
        shell:     { supportedRancher: '>= 2.17.0-0', supportedShell: '>= 217.0.0 < 220.0.0' }
      },
      'release-2.17': {
        milestone: { version: 'v2.17.0', eol: false },
        shell:     { supportedRancher: '>= 2.17.0-0', supportedShell: '>= 217.0.0 < 220.0.0' }
      }
    }
  }, null, 2) }\n`);

  // Master's copy, which knows release-2.17 exists. The branch's inherited copy above is the
  // one written before its own entry merged.
  fs.writeFileSync(path.join(masterDir, 'branches-metadata.json'), '{"branches":{}}\n');
});

afterEach(() => {
  fs.rmSync(workDir, { recursive: true, force: true });
  fs.rmSync(masterDir, { recursive: true, force: true });
});

describe('fx: rolledShellBlock', () => {
  // Shared with release-line-actions.js, which quotes the roll in the master pull request body.
  // A cut only ever moves master on by one line, but the shift is written in terms of a delta so
  // that it keeps whatever support window the block was published with rather than hardcoding a
  // width — these cover the arithmetic directly, since the detector refuses a bigger move.
  const { rolledShellBlock } = require('../apply-release-line-changes');

  const block = { supportedRancher: '>= 2.17.0-0', supportedShell: '>= 217.0.0 < 220.0.0' };

  it('moves both ranges on by one line', () => {
    expect(rolledShellBlock(block, '2.18')).toStrictEqual({
      from: block,
      to:   { supportedRancher: '>= 2.18.0-0', supportedShell: '>= 218.0.0 < 221.0.0' }
    });
  });

  it('shifts by the number of lines moved, keeping the window width', () => {
    expect(rolledShellBlock(block, '2.20').to).toStrictEqual({
      supportedRancher: '>= 2.20.0-0',
      supportedShell:   '>= 220.0.0 < 223.0.0'
    });
  });

  it('carries a block that has no supportedRancher', () => {
    expect(rolledShellBlock({ supportedShell: '>= 217.0.0 < 220.0.0' }, '2.18').to).toStrictEqual({ supportedShell: '>= 218.0.0 < 221.0.0' });
  });

  it.each([
    ['no block at all', undefined],
    ['a block already on the target line', { supportedShell: '>= 218.0.0 < 221.0.0' }],
    ['a pre-scheme block, which this does not know how to move', { supportedShell: '>= 3.0.0 < 4.0.0' }],
  ])('has nothing to roll for %s', (_label, shell) => {
    expect(rolledShellBlock(shell, '2.18')).toBeNull();
  });
});

describe('the release-branch side', () => {
  it('un-rcs both packages, because the release candidates happened on master', () => {
    run('release-branch');

    expect(readJson('shell/package.json').version).toStrictEqual('217.0.0');
    expect(readJson('creators/extension/package.json').version).toStrictEqual('217.0.0');
  });

  it('repoints reusable workflows at the branch, so it exercises its own copies', () => {
    run('release-branch');

    expect(read('.github/workflows/nightly.yml')).toContain('build-extension-charts.yml@release-2.17 # release-2.17');
    expect(read('.github/workflows/nightly.yml')).not.toContain('9bf23df');
  });

  it('points check-plugins at pull requests into the release branch', () => {
    run('release-branch');

    expect(read('.github/workflows/check-plugins.yaml')).toContain('- release-2.17');
    expect(read('.github/workflows/check-plugins.yaml')).not.toContain('- master');
  });

  it('reports every file it changed', () => {
    expect(run('release-branch').sort()).toStrictEqual([
      '.github/workflows/check-plugins.yaml',
      '.github/workflows/nightly.yml',
      'creators/extension/package.json',
      'shell/package.json'
    ]);
  });

  it('keeps the rest of the package.json and its trailing newline', () => {
    run('release-branch');

    expect(readJson('shell/package.json').name).toStrictEqual('@rancher/shell');
    expect(read('shell/package.json').endsWith('\n')).toBe(true);
  });

  it('leaves a workflow with no reusable reference alone', () => {
    write('.github/workflows/local.yml', 'jobs:\n  a:\n    uses: ./.github/workflows/other.yml\n');
    run('release-branch');

    expect(read('.github/workflows/local.yml')).toContain('uses: ./.github/workflows/other.yml');
  });
});

describe('the master side', () => {
  it('moves master on to the next line, so two branches never claim the same major', () => {
    run('master');

    expect(readJson('shell/package.json').version).toStrictEqual('218.0.0-rc.1');
    expect(readJson('creators/extension/package.json').version).toStrictEqual('218.0.0-rc.1');
  });

  it('rolls master\'s own shell block on to the new line', () => {
    // Rolling the milestone is not enough. Left behind, the creators generator resolves master
    // to a block describing the line that just branched, and refuses.
    run('master');

    expect(readJson('branches-metadata.json').branches.master.shell).toStrictEqual({
      supportedRancher: '>= 2.18.0-0',
      supportedShell:   '>= 218.0.0 < 221.0.0'
    });
  });

  it('keeps whatever support window the block was published with', () => {
    write('branches-metadata.json', `${ JSON.stringify({ branches: { master: { shell: { supportedRancher: '>= 2.17.0-0', supportedShell: '>= 217.0.0 < 218.0.0' } } } }, null, 2) }\n`);
    run('master');

    expect(readJson('branches-metadata.json').branches.master.shell.supportedShell).toStrictEqual('>= 218.0.0 < 219.0.0');
  });

  it('leaves the release line\'s own block alone', () => {
    run('master');

    expect(readJson('branches-metadata.json').branches['release-2.17'].shell.supportedShell).toStrictEqual('>= 217.0.0 < 220.0.0');
  });

  it('leaves a pre-scheme block alone rather than guessing how to move it', () => {
    write('branches-metadata.json', `${ JSON.stringify({ branches: { master: { shell: { supportedRancher: '>= 2.10.0', supportedShell: '>= 3.0.0 < 4.0.0' } } } }, null, 2) }\n`);
    run('master');

    expect(readJson('branches-metadata.json').branches.master.shell.supportedShell).toStrictEqual('>= 3.0.0 < 4.0.0');
  });

  it('does not touch workflow pins, which belong to the release branch', () => {
    const before = read('.github/workflows/nightly.yml');

    run('master');

    expect(read('.github/workflows/nightly.yml')).toStrictEqual(before);
    expect(read('.github/workflows/check-plugins.yaml')).toContain('- master');
  });
});

describe('re-baking the creators package', () => {
  // The creators package commits files generated from branches-metadata.json, and the nightly
  // validates them with `--check`. A side that bumped the versions without re-baking leaves the
  // nightly red with nothing saying why. A stand-in generator is enough to prove the wiring:
  // what it bakes is the generator's own business and has its own tests.
  const GENERATOR = '.github/workflows/scripts/generate-creators-annotations.js';

  const stubGenerator = () => write(GENERATOR, [
    '#!/usr/bin/env node',
    'const fs = require("fs");',
    'fs.writeFileSync("creators/extension/release-line.json", JSON.stringify(process.argv.slice(2)));',
    'console.log("  updated creators/extension/release-line.json");',
    'console.log("  updated creators/extension/pkg/pkg.package.json");',
    ''
  ].join('\n'));

  it('reports the files it re-baked, so they reach the pull request body', () => {
    stubGenerator();

    const changed = run('master');

    expect(changed).toContain('creators/extension/release-line.json');
    expect(changed).toContain('creators/extension/pkg/pkg.package.json');
    expect(changed).toContain('shell/package.json');
  });

  it('reads the working copy on master, where the shell block was just rolled', () => {
    stubGenerator();
    run('master');

    expect(readJson('creators/extension/release-line.json')).toStrictEqual(['--local']);
  });

  it('reads master\'s metadata on the release branch, whose inherited copy predates its entry', () => {
    // From master's checkout rather than fetched: raw.githubusercontent serves
    // branches-metadata.json with `max-age=300` and a cut runs within a minute of the push that
    // added the entry, so a fetch can still be serving the copy from before it.
    stubGenerator();
    run('release-branch');

    expect(readJson('creators/extension/release-line.json')).toStrictEqual([
      '--metadata', path.join(masterDir, 'branches-metadata.json')
    ]);
  });

  it('never reads the release branch\'s own copy, which does not know the branch exists', () => {
    stubGenerator();
    run('release-branch');

    expect(readJson('creators/extension/release-line.json')).not.toContain('--local');
  });

  it('skips a branch cut from before the generator existed', () => {
    // No generator in the checkout is a skip rather than a failure — the file only arrives
    // with the creators versioning work, and older branches will never have it.
    expect(() => run('master')).not.toThrow();
    expect(fs.existsSync(path.join(workDir, 'creators/extension/release-line.json'))).toBe(false);
  });

  it('fails the side when the generator refuses, rather than opening a half-baked pull request', () => {
    write(GENERATOR, '#!/usr/bin/env node\nconsole.error("no shell block for 2.18");\nprocess.exit(1);\n');

    expect(runExpectingFailure('master')).toContain('no shell block for 2.18');
  });
});

describe('refusals', () => {
  it('refuses a plan with no branch cut in it', () => {
    expect(runExpectingFailure('master', { cut: null, eol: [] })).toContain('no branch cut');
  });

  it('refuses an unknown side', () => {
    expect(runExpectingFailure('somewhere-else')).toContain('unknown side');
  });

  it('is a no-op when the branch is already in the state the plan wants', () => {
    // The branch may have been un-rc'd by hand, or this may be a re-run. Either way the branch
    // is where the plan wants it, so this succeeds and reports no files for the caller to skip.
    run('master');

    expect(run('master')).toStrictEqual([]);
  });

  it('is a no-op on a release branch that was already un-rcd by hand', () => {
    run('release-branch');

    expect(run('release-branch')).toStrictEqual([]);
  });

  it('is not confused by files that do not exist on this branch', () => {
    fs.rmSync(path.join(workDir, '.github/workflows/check-plugins.yaml'));

    expect(run('release-branch')).not.toContain('.github/workflows/check-plugins.yaml');
  });
});
