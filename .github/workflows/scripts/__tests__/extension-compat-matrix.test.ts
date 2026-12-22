/* eslint-disable @typescript-eslint/no-var-requires */
// Unit tests for .github/workflows/scripts/extension-compat-matrix.sh, which builds the release-line
// rows of the extension compatibility test's matrix from branches-metadata.json. It is driven here
// from throwaway directories holding a copy of the script and a branches-metadata.json fixture, so
// BASE_DIR resolves to the fixture. The last block checks the real metadata and the workflow that
// consumes the script's output.
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const yaml = require('js-yaml');

const REPO_ROOT = path.resolve(__dirname, '../../../..');
const SCRIPT = path.join(REPO_ROOT, '.github/workflows/scripts/extension-compat-matrix.sh');
const WORKFLOW = path.join(REPO_ROOT, '.github/workflows/extension-compatibility-test.yml');
const METADATA = path.join(REPO_ROOT, 'branches-metadata.json');

const FLAGS = ['shell-api-tests', 'tab-resource-detail-page', 'table-hook', 'about-top', 'cluster-create-rke2', 'resource-detail-legacy', 'row-name-assert'];

interface Compat {
  'rancher-image'?: { tag?: unknown; registry?: unknown };
  helm?: { 'repo-url'?: unknown };
  kube?: { version?: unknown };
  skip?: Record<string, unknown>;
}

interface Entry {
  milestone: { version?: string; eol?: boolean };
  // unknown, so a fixture can hold a block that is not an object
  'extension-compat'?: unknown;
}

interface Run {
  code: number;
  output: string;
  values: Record<string, string>;
  fileValues: Record<string, string> | null;
}

interface Row extends Record<string, string> {
  rancher_version: string;
}

interface Job {
  needs?: string | string[];
  if?: string;
  name?: string;
  steps: unknown[];
  strategy?: { matrix: { include: unknown } };
}

interface Workflow {
  jobs: Record<string, Job>;
}

const dirs: string[] = [];

const tempDir = (prefix: string): string => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));

  dirs.push(dir);

  return dir;
};

// A release line's own tag: only master may use head
const compat = (overrides: Compat = {}): Compat => ({
  'rancher-image': { tag: 'v2.17-head' },
  helm:            { 'repo-url': 'https://charts.example.com/release' },
  kube:            { version: 'v1.36.1+k3s1' },
  skip:            Object.fromEntries(FLAGS.map((flag) => [flag, false])),
  ...overrides
});

const entry = (version: string, extra: Partial<Entry> & { eol?: boolean } = {}): Entry => {
  const { eol, ...rest } = extra;

  return {
    milestone: { version, ...(eol === undefined ? {} : { eol }) },
    ...rest
  };
};

const withCompat = (version: string, block: Compat | null = compat(), eol?: boolean): Entry => entry(version, { eol, 'extension-compat': block });

const metadataFor = (branches: Record<string, Entry>): string => JSON.stringify({ branches });

const makeRepo = (metadata: string): string => {
  const repo = tempDir('extension-compat-matrix-');

  fs.mkdirSync(path.join(repo, '.github/workflows/scripts'), { recursive: true });
  fs.copyFileSync(SCRIPT, path.join(repo, '.github/workflows/scripts/extension-compat-matrix.sh'));
  fs.writeFileSync(path.join(repo, 'branches-metadata.json'), metadata);

  return repo;
};

const parse = (text: string): Record<string, string> => {
  const values: Record<string, string> = {};

  text.split('\n').forEach((line) => {
    const match = line.match(/^(\w+)=(.*)$/);

    if (match) {
      values[match[1]] = match[2];
    }
  });

  return values;
};

const run = (metadata: string, withOutputFile = true): Run => {
  const repo = makeRepo(metadata);
  const outputFile = path.join(repo, 'github-output.txt');
  const env = { ...process.env };

  delete env.GITHUB_OUTPUT;

  if (withOutputFile) {
    env.GITHUB_OUTPUT = outputFile;
  }

  const script = path.join(repo, '.github/workflows/scripts/extension-compat-matrix.sh');

  let code = 0;
  let output: string;

  try {
    output = execFileSync('bash', [script], {
      cwd: repo, encoding: 'utf8', env
    });
  } catch (e: any) {
    code = e.status;
    output = `${ e.stdout ?? '' }${ e.stderr ?? '' }`;
  }

  return {
    code,
    output,
    values:     parse(output),
    fileValues: fs.existsSync(outputFile) ? parse(fs.readFileSync(outputFile, 'utf8')) : null
  };
};

const rowsOf = (result: Run): Row[] => JSON.parse(result.values.matrix);

const labelsOf = (result: Run): string[] => JSON.parse(result.values.labels);

const TODAY = {
  master:         withCompat('v2.17.0', compat({ 'rancher-image': { tag: 'head' } })),
  'release-2.16': entry('v2.16.2'),
  'release-2.15': entry('v2.15.6'),
  'release-2.14': entry('v2.14.10'),
  'release-2.13': entry('v2.13.14'),
  'release-2.12': entry('v2.12.18'),
  'release-2.11': entry('v2.11.19', { eol: true })
};

afterAll(() => dirs.forEach((dir) => fs.rmSync(dir, { recursive: true, force: true })));

describe('extension-compat-matrix.sh', () => {
  describe('with the metadata as it is today', () => {
    it('gives one row, labelled 2.17', () => {
      const result = run(metadataFor(TODAY));

      expect(labelsOf(result)).toStrictEqual(['2.17']);
      expect(rowsOf(result)).toHaveLength(1);
    });

    it('exits 0', () => {
      expect(run(metadataFor(TODAY)).code).toStrictEqual(0);
    });
  });

  describe('choosing the lines', () => {
    it('never makes a row of release-2.16, below the floor, even with a valid block', () => {
      const result = run(metadataFor({ ...TODAY, 'release-2.16': withCompat('v2.16.2') }));

      expect(labelsOf(result)).toStrictEqual(['2.17']);
    });

    it('makes rows of release-2.17 and release-2.18 alongside master', () => {
      const result = run(metadataFor({
        master:         withCompat('v2.19.0'),
        'release-2.18': withCompat('v2.18.1'),
        'release-2.17': withCompat('v2.17.3'),
        'release-2.16': entry('v2.16.2')
      }));

      expect(labelsOf(result)).toStrictEqual(['2.17', '2.18', '2.19']);
    });

    it('drops an end of life line from 2.17 on', () => {
      // master is past 2.17, so only the end of life filter can drop release-2.17
      const result = run(metadataFor({
        master:         withCompat('v2.18.0'),
        'release-2.17': withCompat('v2.17.3', compat(), true)
      }));

      expect(labelsOf(result)).toStrictEqual(['2.18']);
    });

    it('does not fail on an end of life line from 2.17 on that has no block', () => {
      const result = run(metadataFor({ ...TODAY, 'release-2.17': entry('v2.17.3', { eol: true }) }));

      expect(result.code).toStrictEqual(0);
    });

    it.each([
      ['v2.18.0', '2.18'],
      ['2.19.4', '2.19'],
      ['v2.100.0-alpha1', '2.100']
    ])('takes the line of master from milestone.version %s', (version, label) => {
      const result = run(metadataFor({ master: withCompat(version) }));

      expect(labelsOf(result)).toStrictEqual([label]);
    });

    it('orders the rows by version, not alphabetically', () => {
      const result = run(metadataFor({
        'release-2.100': withCompat('v2.100.0'),
        'release-2.18':  withCompat('v2.18.0'),
        master:          withCompat('v2.17.0')
      }));

      expect(labelsOf(result)).toStrictEqual(['2.17', '2.18', '2.100']);
    });

    it('ignores keys that are not master or release-X.Y', () => {
      const result = run(metadataFor({
        ...TODAY,
        'release-2.20':    withCompat('v2.20.0'),
        'release-2.18.1':  entry('v2.18.1'),
        'release-next':    entry('v2.30.0'),
        'feature/compat':  entry('v2.31.0'),
        'my-release-2.19': entry('v2.19.0'),
        'release-2.19-rc': entry('v2.19.0')
      }));

      expect(labelsOf(result)).toStrictEqual(['2.17', '2.20']);
      expect(result.code).toStrictEqual(0);
    });

    describe('mid branch cut, with master still on the line just cut', () => {
      const midCut = {
        ...TODAY,
        'release-2.17': withCompat('v2.17.0', compat({ 'rancher-image': { tag: 'v2.17-head' } }))
      };

      it('gives one row for the line', () => {
        expect(labelsOf(run(metadataFor(midCut)))).toStrictEqual(['2.17']);
      });

      it('takes that row from the release branch', () => {
        const [row] = rowsOf(run(metadataFor(midCut)));

        expect(row.rancher_version).toStrictEqual('v2.17-head');
      });

      it('does not need a block on master', () => {
        const result = run(metadataFor({ ...midCut, master: entry('v2.17.0') }));

        expect(result.code).toStrictEqual(0);
      });
    });

    describe('with no line from 2.17 on', () => {
      const result = run(metadataFor({ master: entry('v2.16.9'), 'release-2.15': entry('v2.15.6') }));

      it('gives empty matrix and labels', () => {
        expect(result.values.matrix).toStrictEqual('[]');
        expect(result.values.labels).toStrictEqual('[]');
      });

      it('exits 0', () => {
        expect(result.code).toStrictEqual(0);
      });

      it('says there are no release-line rows', () => {
        expect(result.output).toContain('the matrix has no release-line rows');
      });
    });
  });

  describe('a row', () => {
    const legacyKeys = (): string[] => {
      const workflow: Workflow = yaml.load(fs.readFileSync(WORKFLOW, 'utf8'));
      const include = workflow.jobs['test-matrix'].strategy?.matrix.include as Row[];

      return Object.keys(include[0]).sort();
    };

    it('has exactly the keys of the legacy rows', () => {
      const [row] = rowsOf(run(metadataFor(TODAY)));

      expect(Object.keys(row).sort()).toStrictEqual(legacyKeys());
    });

    it('takes its values from the block and the line', () => {
      const [row] = rowsOf(run(metadataFor({
        'release-2.18': withCompat('v2.18.0', compat({
          'rancher-image': { tag: 'v2.18-head', registry: 'reg.example.com' },
          helm:            { 'repo-url': 'https://charts.example.com/release-2.18' },
          kube:            { version: 'v1.37.0+k3s1' }
        }))
      })));

      expect(row).toStrictEqual({
        rancher_version:               'v2.18-head',
        rancher_registry:              'reg.example.com',
        kube_version:                  'v1.37.0+k3s1',
        helm_repo:                     'https://charts.example.com/release-2.18',
        version_label:                 '2.18',
        skip_shell_api_tests:          'false',
        skip_tab_resource_detail_page: 'false',
        skip_table_hook:               'false',
        skip_about_top:                'false',
        skip_cluster_create_rke2:      'false',
        skip_resource_detail_legacy:   'false',
        skip_row_name_assert:          'false'
      });
    });

    it('turns every skip flag into the string "true" or "false"', () => {
      const skip = Object.fromEntries(FLAGS.map((flag, i) => [flag, i % 2 === 0]));
      const [row] = rowsOf(run(metadataFor({ master: withCompat('v2.17.0', compat({ skip })) })));
      const skips = Object.fromEntries(Object.entries(row).filter(([key]) => key.startsWith('skip_')));

      expect(skips).toStrictEqual({
        skip_shell_api_tests:          'true',
        skip_tab_resource_detail_page: 'false',
        skip_table_hook:               'true',
        skip_about_top:                'false',
        skip_cluster_create_rke2:      'true',
        skip_resource_detail_legacy:   'false',
        skip_row_name_assert:          'true'
      });
    });

    it('has an empty registry when the block has none', () => {
      const [row] = rowsOf(run(metadataFor(TODAY)));

      expect(row.rancher_registry).toStrictEqual('');
    });

    it('passes a registry through when the block has one', () => {
      const block = compat({ 'rancher-image': { tag: 'head', registry: 'stgregistry.suse.com' } });
      const [row] = rowsOf(run(metadataFor({ master: withCompat('v2.17.0', block) })));

      expect(row.rancher_registry).toStrictEqual('stgregistry.suse.com');
    });

    it('lists the version labels of the rows, in order, as the labels output', () => {
      const result = run(metadataFor({
        master:         withCompat('v2.19.0'),
        'release-2.18': withCompat('v2.18.0'),
        'release-2.17': withCompat('v2.17.0')
      }));

      expect(labelsOf(result)).toStrictEqual(rowsOf(result).map((row) => row.version_label));
      expect(labelsOf(result)).toStrictEqual(['2.17', '2.18', '2.19']);
    });
  });

  describe('the outputs', () => {
    it('writes matrix and labels to GITHUB_OUTPUT, the same as stdout', () => {
      const result = run(metadataFor(TODAY));

      expect(result.fileValues).toStrictEqual({ matrix: result.values.matrix, labels: result.values.labels });
    });

    it('runs without GITHUB_OUTPUT set', () => {
      const result = run(metadataFor(TODAY), false);

      expect(result.code).toStrictEqual(0);
      expect(result.fileValues).toStrictEqual(null);
      expect(labelsOf(result)).toStrictEqual(['2.17']);
    });
  });

  describe('failures', () => {
    const withBlock = (block: Compat | null) => metadataFor({ ...TODAY, 'release-2.17': withCompat('v2.17.3', block) });

    const without = (key: 'rancher-image' | 'helm' | 'kube'): Compat => {
      const block = compat();

      delete block[key];

      return block;
    };

    it('fails a selected line with no extension-compat block', () => {
      const { code, output } = run(metadataFor({ ...TODAY, 'release-2.17': entry('v2.17.3') }));

      expect(code).toStrictEqual(1);
      expect(output).toContain('::error::branches-metadata.json release-2.17: has no extension-compat block');
    });

    it.each([
      ['rancher-image.tag', compat({ 'rancher-image': {} }), 'extension-compat.rancher-image.tag is missing'],
      ['rancher-image', without('rancher-image'), 'extension-compat.rancher-image.tag is missing'],
      ['an empty rancher-image.tag', compat({ 'rancher-image': { tag: '' } }), 'extension-compat.rancher-image.tag is missing'],
      ['helm.repo-url', without('helm'), 'extension-compat.helm.repo-url is missing'],
      ['kube.version', without('kube'), 'extension-compat.kube.version is missing']
    ])('fails when %s is missing', (_name, block, message) => {
      const { code, output } = run(withBlock(block));

      expect(code).toStrictEqual(1);
      expect(output).toContain(`::error::branches-metadata.json release-2.17: ${ message }`);
    });

    it('fails when a skip flag is missing', () => {
      const skip = Object.fromEntries(FLAGS.filter((flag) => flag !== 'table-hook').map((flag) => [flag, false]));
      const { code, output } = run(withBlock(compat({ skip })));

      expect(code).toStrictEqual(1);
      expect(output).toContain('::error::branches-metadata.json release-2.17: extension-compat.skip.table-hook must be true or false');
    });

    it('fails when a skip flag is not a boolean', () => {
      const skip = { ...compat().skip, 'about-top': 'false' };
      const { code, output } = run(withBlock(compat({ skip })));

      expect(code).toStrictEqual(1);
      expect(output).toContain('::error::branches-metadata.json release-2.17: extension-compat.skip.about-top must be true or false');
    });

    it('fails on an unknown skip flag', () => {
      const skip = { ...compat().skip, 'shell-api-test': true };
      const { code, output } = run(withBlock(compat({ skip })));

      expect(code).toStrictEqual(1);
      expect(output).toContain('::error::branches-metadata.json release-2.17: extension-compat.skip.shell-api-test is not a known skip flag');
    });

    it('fails when the registry is not a string', () => {
      const { code, output } = run(withBlock(compat({ 'rancher-image': { tag: 'v2.17-head', registry: 5 } })));

      expect(code).toStrictEqual(1);
      expect(output).toContain('::error::branches-metadata.json release-2.17: extension-compat.rancher-image.registry must be a string');
    });

    it('fails a release line whose image tag is head, as when its block was copied from master', () => {
      const { code, output } = run(withBlock(compat({ 'rancher-image': { tag: 'head' } })));

      expect(code).toStrictEqual(1);
      expect(output).toContain('::error::branches-metadata.json release-2.17: extension-compat.rancher-image.tag is head, which is the image for master');
    });

    it('allows head as the image tag of master', () => {
      const { code } = run(metadataFor({ master: withCompat('v2.17.0', compat({ 'rancher-image': { tag: 'head' } })) }));

      expect(code).toStrictEqual(0);
    });

    it.each([
      ['false', false],
      ['an array', []]
    ])('names the branch when its block is %s', (_name, block) => {
      const { code, output } = run(metadataFor({ ...TODAY, 'release-2.17': entry('v2.17.3', { 'extension-compat': block }) }));

      expect(code).toStrictEqual(1);
      expect(output).toContain('::error::branches-metadata.json release-2.17: has no extension-compat block');
    });

    it('fails when master has no usable milestone.version', () => {
      const { code, output } = run(metadataFor({ master: { milestone: { version: 'main' }, 'extension-compat': compat() } }));

      expect(code).toStrictEqual(1);
      expect(output).toContain('::error::branches-metadata.json master: milestone.version does not give its line');
    });

    it('reports every problem, not just the first', () => {
      const { code, output } = run(metadataFor({
        ...TODAY,
        'release-2.17': entry('v2.17.3'),
        'release-2.18': withCompat('v2.18.0', without('kube'))
      }));

      expect(code).toStrictEqual(1);
      expect(output).toContain('release-2.17: has no extension-compat block');
      expect(output).toContain('release-2.18: extension-compat.kube.version is missing');
    });

    it('reports an error and exits 1 when the metadata cannot be read', () => {
      const { code, output } = run('not json');

      expect(code).toStrictEqual(1);
      expect(output).toContain('::error::Could not read the release lines from branches-metadata.json');
    });

    it.each([
      ['a missing block', metadataFor({ ...TODAY, 'release-2.17': entry('v2.17.3') })],
      ['unreadable metadata', 'not json']
    ])('writes nothing to GITHUB_OUTPUT on %s', (_name, metadata) => {
      const { fileValues } = run(metadata);

      expect(fileValues).toStrictEqual(null);
    });
  });

  describe('the real files', () => {
    const workflow: Workflow = yaml.load(fs.readFileSync(WORKFLOW, 'utf8'));
    const legacyRows = workflow.jobs['test-matrix'].strategy?.matrix.include as Row[];

    it('passes the script with the repo\'s own branches-metadata.json', () => {
      expect(run(fs.readFileSync(METADATA, 'utf8')).code).toStrictEqual(0);
    });

    it('gives at least one row, each with every legacy row key, from the repo\'s own branches-metadata.json', () => {
      const rows = rowsOf(run(fs.readFileSync(METADATA, 'utf8')));
      const keys = Object.keys(legacyRows[0]).sort();

      expect(rows.length).toBeGreaterThan(0);
      expect(rows.map((row) => Object.keys(row).sort())).toStrictEqual(rows.map(() => keys));
    });

    it('runs the same steps in test-release-lines as in test-matrix', () => {
      expect(workflow.jobs['test-release-lines'].steps).toStrictEqual(workflow.jobs['test-matrix'].steps);
    });

    describe('the matrix keys the shared steps use', () => {
      const shared = JSON.stringify([workflow.jobs['test-matrix'].steps, workflow.jobs['test-release-lines'].name]);
      const used = [...new Set([...shared.matchAll(/matrix\.(\w+)/g)].map((match) => match[1]))];

      it('are keys of the rows the script emits', () => {
        const [row] = rowsOf(run(fs.readFileSync(METADATA, 'utf8')));

        expect(used.filter((key) => !(key in row))).toStrictEqual([]);
      });

      it('are keys of every legacy test-matrix row', () => {
        expect(legacyRows.filter((row) => used.some((key) => !(key in row)))).toStrictEqual([]);
      });

      it('include the version label and every skip flag', () => {
        expect(used).toStrictEqual(expect.arrayContaining(['version_label', 'rancher_version', ...FLAGS.map((flag) => `skip_${ flag.replace(/-/g, '_') }`)]));
      });
    });

    it('takes the include of test-release-lines from the output of prepare-matrix', () => {
      // eslint-disable-next-line no-template-curly-in-string
      expect(workflow.jobs['test-release-lines'].strategy?.matrix.include).toStrictEqual('${{ fromJSON(needs.prepare-matrix.outputs.matrix) }}');
    });

    it('skips test-release-lines when the matrix is empty', () => {
      expect(workflow.jobs['test-release-lines'].if?.replace(/\s+/g, ' ').trim()).toStrictEqual('vars.DISABLE_EXTENSION_COMPAT_TEST != \'true\' && needs.prepare-matrix.outputs.matrix != \'[]\'');
    });

    it('makes test-release-lines wait for prepare-matrix', () => {
      expect(workflow.jobs['test-release-lines'].needs).toStrictEqual('prepare-matrix');
    });

    it('makes notify-slack wait for prepare-matrix, test-matrix and test-release-lines', () => {
      expect([...(workflow.jobs['notify-slack'].needs as string[])].sort()).toStrictEqual(['prepare-matrix', 'test-matrix', 'test-release-lines']);
    });
  });
});
