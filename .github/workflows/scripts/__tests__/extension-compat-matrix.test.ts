/* eslint-disable @typescript-eslint/no-var-requires */
// Unit tests for .github/workflows/scripts/extension-compat-matrix.sh, which builds the release-line
// rows of the extension compatibility test's matrix from branches-metadata.json. It is driven here
// from throwaway directories holding a copy of the script and a branches-metadata.json fixture, so
// BASE_DIR resolves to the fixture. The Rancher chart indexes and the k3s channel list are file://
// fixtures, so nothing touches the network. The last blocks check the real metadata, and the workflow
// that consumes the script's output, including its Slack message script.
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

const KUBE_RANGE = '< 1.38.0-0';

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
  chartBase: string;
}

interface RunOptions {
  withOutputFile?: boolean;
  // The kubeVersion of every derived chart index
  kubeVersion?: string;
  // Per line: the content of its derived chart index, or null to leave it missing
  charts?: Record<string, string | null>;
  // The content of the k3s channel list, or null to leave it missing
  channels?: string | null;
}

interface Row extends Record<string, string> {
  rancher_version: string;
}

interface Step {
  id?: string;
  name?: string;
  if?: string;
  run?: string;
  env?: Record<string, string>;
  with?: { script?: string };
}

interface Job {
  needs?: string | string[];
  if?: string;
  name?: string;
  outputs?: Record<string, string>;
  steps: Step[];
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

const chartEntry = (kubeVersion: string | null): string => [
  '  - annotations:',
  '      catalog.cattle.io/release-name: rancher',
  '    appVersion: v2.17-abc-head',
  ...(kubeVersion === null ? [] : [`    kubeVersion: ${ kubeVersion }`]),
  '    name: rancher',
  '    version: 2.17-abc-head'
].join('\n');

const chartIndex = (...kubeVersions: (string | null)[]): string => [
  'apiVersion: v1',
  'entries:',
  '  rancher:',
  ...kubeVersions.map(chartEntry),
  'generated: "2026-12-29T08:57:52Z"',
  ''
].join('\n');

const channelList = (channels: [string, string][]): string => JSON.stringify({ data: channels.map(([name, latest]) => ({ name, latest })) });

// v1.37 comes before v1.36, so picking by position would not pass for picking the newest
const CHANNELS = channelList([
  ['stable', 'v1.36.8+k3s1'],
  ['latest', 'v1.38.1+k3s1'],
  ['v1.37', 'v1.37.4+k3s1'],
  ['v1.36', 'v1.36.8+k3s1'],
  ['v1.38', 'v1.38.1+k3s1']
]);

// The chart repositories that fixture blocks name in helm.repo-url
const overrides = tempDir('extension-compat-overrides-');

const overrideRepo = (name: string): string => {
  fs.mkdirSync(path.join(overrides, name), { recursive: true });
  fs.writeFileSync(path.join(overrides, name, 'index.yaml'), chartIndex(KUBE_RANGE));

  return `file://${ overrides }/${ name }`;
};

const OVERRIDE_REPO = overrideRepo('release');
const OVERRIDE_REPO_218 = overrideRepo('release-2.18');

// A block with every override set. A release line's own tag: only master may use head
const compat = (changes: Compat = {}): Compat => ({
  'rancher-image': { tag: 'v2.17-head' },
  helm:            { 'repo-url': OVERRIDE_REPO },
  kube:            { version: 'v1.36.1+k3s1' },
  skip:            Object.fromEntries(FLAGS.map((flag) => [flag, false])),
  ...changes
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

const run = (metadata: string, options: RunOptions = {}): Run => {
  const {
    withOutputFile = true, kubeVersion = KUBE_RANGE, charts = {}, channels = CHANNELS
  } = options;
  const repo = makeRepo(metadata);
  const outputFile = path.join(repo, 'github-output.txt');
  const channelsFile = path.join(repo, 'channels.json');
  const chartBase = `file://${ repo }/charts`;
  const lines = [...metadata.matchAll(/(?:release-|"version":\s*"v?)(\d+\.\d+)/g)].map((match) => match[1]);

  new Set(lines).forEach((line) => {
    const index = line in charts ? charts[line] : chartIndex(kubeVersion);

    if (index !== null) {
      fs.mkdirSync(path.join(repo, `charts/release-${ line }`), { recursive: true });
      fs.writeFileSync(path.join(repo, `charts/release-${ line }/index.yaml`), index);
    }
  });

  if (channels !== null) {
    fs.writeFileSync(channelsFile, channels);
  }

  const env: NodeJS.ProcessEnv = {
    ...process.env,
    EXTENSION_COMPAT_CHART_BASE_URL:   chartBase,
    EXTENSION_COMPAT_K3S_CHANNELS_URL: `file://${ channelsFile }`
  };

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
    fileValues: fs.existsSync(outputFile) ? parse(fs.readFileSync(outputFile, 'utf8')) : null,
    chartBase
  };
};

const rowsOf = (result: Run): Row[] => JSON.parse(result.values.matrix);

const labelsOf = (result: Run): string[] => JSON.parse(result.values.labels);

const errorsOf = (result: Run): string[] => result.output.split('\n').filter((line) => line.startsWith('::error::'));

// What a run with per-line problems is judged on: the exit code, the lines that are still rows, the
// lines it dropped and why
const outcomeOf = (result: Run) => ({
  code:    result.code,
  rows:    rowsOf(result).map((row) => row.version_label),
  dropped: JSON.parse(result.fileValues?.dropped ?? '[]') as string[],
  errors:  errorsOf(result)
});

// The outcome when the only line of TODAY, 2.17, is dropped
const dropped217 = (...errors: string[]) => ({
  code: 0, rows: [], dropped: ['2.17'], errors
});

// The row of a 2.17 master with no extension-compat block, apart from helm_repo, which is in the
// temp dir of the run
const DERIVED_MASTER = {
  rancher_version:               'head',
  rancher_registry:              '',
  kube_version:                  'v1.37.4+k3s1',
  version_label:                 '2.17',
  skip_shell_api_tests:          'false',
  skip_tab_resource_detail_page: 'false',
  skip_table_hook:               'false',
  skip_about_top:                'false',
  skip_cluster_create_rke2:      'false',
  skip_resource_detail_legacy:   'true',
  skip_row_name_assert:          'false'
};

const TODAY = {
  master:         entry('v2.17.0'),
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

    describe('with patch branch entries', () => {
      const PATCH_BRANCHES: [string, string][] = [
        ['release-2.17.1', 'release-2.17'],
        ['release-2.7.patch1', 'release-2.7'],
        ['release-2.6.3-patch1', 'release-2.6']
      ];

      it.each(PATCH_BRANCHES)('makes no row of %s, next to a live release-2.17', (patch) => {
        const result = run(metadataFor({
          ...TODAY, 'release-2.17': entry('v2.17.3'), [patch]: entry('v2.17.1')
        }));

        expect(result.code).toStrictEqual(0);
        expect(rowsOf(result).map((row) => [row.version_label, row.rancher_version, row.helm_repo]))
          .toStrictEqual([['2.17', 'v2.17-head', `${ result.chartBase }/release-2.17`]]);
      });

      it('keeps the master row mid branch cut when only a patch entry names its line', () => {
        const result = run(metadataFor({ ...TODAY, 'release-2.17.1': entry('v2.17.1') }));

        expect(rowsOf(result).map((row) => [row.version_label, row.rancher_version])).toStrictEqual([['2.17', 'head']]);
      });

      it.each(PATCH_BRANCHES)('warns that the block of %s is ignored, pointing at %s', (patch, releaseBranch) => {
        const result = run(metadataFor({ ...TODAY, [patch]: withCompat('v2.17.1') }));

        expect(result.output).toContain(`::warning::branches-metadata.json ${ patch }: extension-compat is ignored, only master and release-X.Y entries make rows. Put the override on ${ releaseBranch }\n`);
        expect(result.code).toStrictEqual(0);
      });

      it('does not warn about a patch entry with no block', () => {
        const result = run(metadataFor({ ...TODAY, 'release-2.17.1': entry('v2.17.1') }));

        expect(result.output).not.toContain('::warning::');
      });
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

    it('derives every value of a master with no block', () => {
      const result = run(metadataFor({ master: entry('v2.17.0') }));

      expect(rowsOf(result)).toStrictEqual([{ ...DERIVED_MASTER, helm_repo: `${ result.chartBase }/release-2.17` }]);
    });

    it('derives the tag and chart repository of a release line with no block', () => {
      const result = run(metadataFor({ 'release-2.18': entry('v2.18.0') }));

      expect(rowsOf(result)).toStrictEqual([{
        ...DERIVED_MASTER,
        rancher_version: 'v2.18-head',
        helm_repo:       `${ result.chartBase }/release-2.18`,
        version_label:   '2.18'
      }]);
    });

    it.each([
      ['rancher-image.tag', { 'rancher-image': { tag: 'v2.17.0-rc1' } }, { rancher_version: 'v2.17.0-rc1' }],
      ['rancher-image.registry', { 'rancher-image': { registry: 'reg.example.com' } }, { rancher_registry: 'reg.example.com' }],
      ['helm.repo-url', { helm: { 'repo-url': OVERRIDE_REPO } }, { helm_repo: OVERRIDE_REPO }],
      ['kube.version', { kube: { version: 'v1.36.1+k3s1' } }, { kube_version: 'v1.36.1+k3s1' }],
      ['a single skip flag', { skip: { 'about-top': true } }, { skip_about_top: 'true' }]
    ])('takes %s from the block, and derives the rest', (_name, block: Compat, changed: Record<string, string>) => {
      const result = run(metadataFor({ master: withCompat('v2.17.0', block) }));

      expect(rowsOf(result)).toStrictEqual([{
        ...DERIVED_MASTER, helm_repo: `${ result.chartBase }/release-2.17`, ...changed
      }]);
    });

    it.each([
      ['rancher-image.tag', compat({ 'rancher-image': {} }), 'rancher_version', 'v2.17-head'],
      ['rancher-image', compat({ 'rancher-image': undefined }), 'rancher_version', 'v2.17-head'],
      ['kube.version', compat({ kube: undefined }), 'kube_version', 'v1.37.4+k3s1']
    ])('derives %s when the block leaves it out', (_name, block, key, value) => {
      const [row] = rowsOf(run(metadataFor({ ...TODAY, 'release-2.17': withCompat('v2.17.3', block) })));

      expect(row[key]).toStrictEqual(value);
    });

    it('reads the chart from an overridden helm.repo-url, not the derived one', () => {
      // No chart at the derived URL, so the row only resolves through the override
      const result = run(metadataFor({ master: withCompat('v2.17.0', { helm: { 'repo-url': OVERRIDE_REPO } }) }), { charts: { 2.17: null } });

      expect(outcomeOf(result)).toStrictEqual({
        code: 0, rows: ['2.17'], dropped: [], errors: []
      });
    });

    it('derives helm.repo-url when the block leaves it out', () => {
      const result = run(metadataFor({ ...TODAY, 'release-2.17': withCompat('v2.17.3', compat({ helm: undefined })) }));

      expect(rowsOf(result)[0].helm_repo).toStrictEqual(`${ result.chartBase }/release-2.17`);
    });

    it.each([
      ['table-hook', 'skip_table_hook', 'false'],
      ['resource-detail-legacy', 'skip_resource_detail_legacy', 'true']
    ])('gives the skip flag %s its default when the block leaves it out', (omitted, key, value) => {
      const skip = Object.fromEntries(FLAGS.filter((flag) => flag !== omitted).map((flag) => [flag, value !== 'true']));
      const [row] = rowsOf(run(metadataFor({ ...TODAY, 'release-2.17': withCompat('v2.17.3', compat({ skip })) })));

      expect(row[key]).toStrictEqual(value);
    });

    it('takes its values from the block and the line', () => {
      const [row] = rowsOf(run(metadataFor({
        'release-2.18': withCompat('v2.18.0', compat({
          'rancher-image': { tag: 'v2.18-head', registry: 'reg.example.com' },
          helm:            { 'repo-url': OVERRIDE_REPO_218 },
          kube:            { version: 'v1.37.0+k3s1' }
        }))
      })));

      expect(row).toStrictEqual({
        rancher_version:               'v2.18-head',
        rancher_registry:              'reg.example.com',
        kube_version:                  'v1.37.0+k3s1',
        helm_repo:                     OVERRIDE_REPO_218,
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

  describe('the k3s of a row', () => {
    const master = metadataFor({ master: entry('v2.17.0') });
    const pinned = (version: string) => metadataFor({ ...TODAY, 'release-2.17': withCompat('v2.17.3', { kube: { version } }) });
    const kubeOf = (result: Run): string => rowsOf(result)[0].kube_version;

    it('is the newest minor channel release the chart allows', () => {
      expect(kubeOf(run(master))).toStrictEqual('v1.37.4+k3s1');
    });

    it('is worked out per line, from each line\'s own chart', () => {
      const result = run(metadataFor({ master: entry('v2.18.0'), 'release-2.17': entry('v2.17.0') }), { charts: { 2.17: chartIndex('< 1.38.0-0'), 2.18: chartIndex('< 1.39.0-0') } });

      expect(rowsOf(result).map((row) => [row.version_label, row.kube_version])).toStrictEqual([['2.17', 'v1.37.4+k3s1'], ['2.18', 'v1.38.1+k3s1']]);
    });

    it.each([
      ['single', '\'< 1.38.0-0\''],
      ['double', '"< 1.38.0-0"']
    ])('reads a kubeVersion in %s quotes', (_name, kubeVersion) => {
      expect(kubeOf(run(master, { kubeVersion }))).toStrictEqual('v1.37.4+k3s1');
    });

    it('skips channel list entries that are not objects', () => {
      const data = [1, 'v1.38', null, ['v1.38', 'v1.38.1+k3s1'], { name: 'v1.37', latest: 'v1.37.4+k3s1' }];
      const channels = JSON.stringify({ data });
      const result = run(master, { channels });

      expect([result.code, kubeOf(result)]).toStrictEqual([0, 'v1.37.4+k3s1']);
    });

    it('is never taken from the stable, latest or testing channels', () => {
      const channels = channelList([
        ['stable', 'v1.37.9+k3s1'],
        ['latest', 'v1.37.10+k3s1'],
        ['testing', 'v1.37.11+k3s1'],
        ['v1.37', 'v1.37.4+k3s1']
      ]);

      expect(kubeOf(run(master, { channels }))).toStrictEqual('v1.37.4+k3s1');
    });

    it.each([
      '>= 1.36.0-0 < 1.38.0-0',
      '>= 1.36.0-0, < 1.38.0-0'
    ])('is picked from within the range %s', (kubeVersion) => {
      expect(kubeOf(run(master, { kubeVersion }))).toStrictEqual('v1.37.4+k3s1');
    });

    it.each([
      '>= 1.36.0-0 < 1.38.0-0',
      '>= 1.36.0-0, < 1.38.0-0'
    ])('is never below the lower bound of %s', (kubeVersion) => {
      const channels = channelList([['v1.35', 'v1.35.9+k3s1'], ['v1.38', 'v1.38.1+k3s1']]);
      const result = run(master, { kubeVersion, channels });

      expect(errorsOf(result)).toStrictEqual([`::error::master: no k3s minor channel in '${ kubeVersion }', the Rancher chart kubeVersion (${ result.chartBase }/release-2.17)`]);
    });

    describe('against a single v1.37.4+k3s1 channel', () => {
      const channels = channelList([['v1.37', 'v1.37.4+k3s1']]);

      it.each([
        '<= 1.37.4',
        '> 1.37.3',
        '>= 1.37.4',
        '= 1.37.4',
        '1.37.4'
      ])('is that channel\'s release for the range %s', (kubeVersion) => {
        expect(kubeOf(run(master, { kubeVersion, channels }))).toStrictEqual('v1.37.4+k3s1');
      });

      it.each([
        '< 1.37.4',
        '<= 1.37.3',
        '> 1.37.4',
        '= 1.37.3',
        '1.37.5'
      ])('is not found for the range %s', (kubeVersion) => {
        const result = run(master, { kubeVersion, channels });

        expect(errorsOf(result)).toStrictEqual([`::error::master: no k3s minor channel in '${ kubeVersion }', the Rancher chart kubeVersion (${ result.chartBase }/release-2.17)`]);
      });
    });

    it.each([
      ['no', null],
      ['a non-k3s', 'v1.38.9']
    ])('skips a newer channel with %s latest release', (_name, latest) => {
      const channels = JSON.stringify({ data: [{ name: 'v1.38', latest }, { name: 'v1.37', latest: 'v1.37.4+k3s1' }] });
      const result = run(master, { kubeVersion: '< 1.39.0-0', channels });

      expect([result.code, kubeOf(result)]).toStrictEqual([0, 'v1.37.4+k3s1']);
    });

    it('is the pinned one, without reading the channel list', () => {
      const result = run(pinned('v1.36.1+k3s1'), { channels: null });

      expect(result.code).toStrictEqual(0);
      expect(kubeOf(result)).toStrictEqual('v1.36.1+k3s1');
    });

    it('drops the line when the pinned one is outside the chart\'s range', () => {
      const result = run(pinned('v1.38.1+k3s1'));

      expect(outcomeOf(result)).toStrictEqual(dropped217(`::error::branches-metadata.json release-2.17: extension-compat.kube.version v1.38.1+k3s1 is outside the Rancher chart kubeVersion '${ KUBE_RANGE }' (${ result.chartBase }/release-2.17)`));
    });

    it.each([
      ['derived', master, 'v1.37.4+k3s1, newest k3s channel v1.37 the chart allows'],
      ['pinned', pinned('v1.36.1+k3s1'), 'v1.36.1+k3s1, pinned in branches-metadata.json, the chart allows']
    ])('is printed with where it came from when %s', (_name, metadata, text) => {
      expect(run(metadata).output).toContain(`2.17: k3s ${ text }`);
    });
  });

  describe('the outputs', () => {
    it('writes only matrix to GITHUB_OUTPUT, the same as stdout', () => {
      const result = run(metadataFor(TODAY));

      expect(result.fileValues).toStrictEqual({ matrix: result.values.matrix });
    });

    it('runs without GITHUB_OUTPUT set', () => {
      const result = run(metadataFor(TODAY), { withOutputFile: false });

      expect(result.code).toStrictEqual(0);
      expect(result.fileValues).toStrictEqual(null);
      expect(labelsOf(result)).toStrictEqual(['2.17']);
    });
  });

  describe('failures', () => {
    const withBlock = (block: Compat | null) => metadataFor({ ...TODAY, 'release-2.17': withCompat('v2.17.3', block) });

    it('passes a selected line with no extension-compat block', () => {
      const result = run(metadataFor({ ...TODAY, 'release-2.17': entry('v2.17.3') }));

      expect(result.code).toStrictEqual(0);
      expect(labelsOf(result)).toStrictEqual(['2.17']);
    });

    it.each([
      ['an unknown top-level field', { 'kube-version': 'v1.36.1+k3s1' }, 'extension-compat.kube-version is not a known field'],
      ['an unknown sub-field', { helm: { url: OVERRIDE_REPO } }, 'extension-compat.helm.url is not a known field'],
      ['a sub-block that is not an object', { kube: 'v1.36.1+k3s1' }, 'extension-compat.kube must be an object'],
      ['a skip that is not an object', { skip: [] }, 'extension-compat.skip must be an object'],
      ['an empty tag', { 'rancher-image': { tag: '' } }, 'extension-compat.rancher-image.tag must be a non-empty string'],
      ['an empty repo-url', { helm: { 'repo-url': '' } }, 'extension-compat.helm.repo-url must be a non-empty string'],
      ['a kube.version with no k3s suffix', { kube: { version: 'v1.36.1' } }, 'extension-compat.kube.version must be a k3s version, e.g. v1.37.4+k3s1'],
      ['a kube.version that is not a string', { kube: { version: 1.36 } }, 'extension-compat.kube.version must be a k3s version, e.g. v1.37.4+k3s1']
    ])('fails on %s', (_name, block: object, message) => {
      const result = run(metadataFor({ ...TODAY, 'release-2.17': entry('v2.17.3', { 'extension-compat': block }) }));

      expect(result.code).toStrictEqual(1);
      expect(errorsOf(result)).toStrictEqual([`::error::branches-metadata.json release-2.17: ${ message }`]);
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
      expect(output).toContain('::error::branches-metadata.json release-2.17: extension-compat must be an object');
    });

    it('fails when master has no usable milestone.version', () => {
      const { code, output } = run(metadataFor({ master: { milestone: { version: 'main' }, 'extension-compat': compat() } }));

      expect(code).toStrictEqual(1);
      expect(output).toContain('::error::branches-metadata.json master: milestone.version does not give its line');
    });

    it('drops a line whose chart index cannot be fetched, naming the URL and the override', () => {
      const result = run(metadataFor(TODAY), { charts: { 2.17: null } });

      expect(outcomeOf(result)).toStrictEqual(dropped217(expect.stringContaining(`::error::master: could not fetch the Rancher chart index ${ result.chartBase }/release-2.17/index.yaml (`)));
      expect(errorsOf(result)[0]).toContain('set extension-compat.helm.repo-url in branches-metadata.json');
    });

    it('drops a line whose rancher chart has no kubeVersion, whatever other charts have', () => {
      const index = `${ chartIndex(null).replace('generated:', `  rancher-other:\n${ chartEntry(KUBE_RANGE) }\ngenerated:`) }`;
      const result = run(metadataFor(TODAY), { charts: { 2.17: index } });

      expect(outcomeOf(result)).toStrictEqual(dropped217(`::error::master: the Rancher chart index ${ result.chartBase }/release-2.17/index.yaml has no kubeVersion for the rancher chart`));
    });

    it('drops a line whose rancher chart has two kubeVersions, listing both', () => {
      const result = run(metadataFor(TODAY), { charts: { 2.17: chartIndex('< 1.38.0-0', '< 1.37.0-0') } });

      expect(outcomeOf(result)).toStrictEqual(dropped217(`::error::master: the Rancher chart index ${ result.chartBase }/release-2.17/index.yaml lists more than one kubeVersion (< 1.37.0-0, < 1.38.0-0)`));
    });

    it.each([
      '>= 1.30 || < 1.20',
      '~1.37'
    ])('drops a line with the kubeVersion %s, which it cannot read', (kubeVersion) => {
      const result = run(metadataFor(TODAY), { kubeVersion });

      expect(outcomeOf(result)).toStrictEqual(dropped217(`::error::master: could not read the Rancher chart kubeVersion '${ kubeVersion }' (${ result.chartBase }/release-2.17/index.yaml)`));
    });

    it.each([
      ['is unreachable', null],
      ['has no data', '{}'],
      ['has data that is not an array', '{"data": {}}'],
      ['is not JSON', '<html>']
    ])('drops a derived line when the channel list %s, saying to pin kube.version', (_name, channels) => {
      const result = run(metadataFor(TODAY), { channels });

      expect(outcomeOf(result)).toStrictEqual(dropped217(expect.stringContaining('::error::master: could not read the k3s channel list file://')));
      expect(errorsOf(result)[0]).toContain('Set extension-compat.kube.version in branches-metadata.json');
    });

    it('drops a line when no channel fits the chart', () => {
      const result = run(metadataFor(TODAY), { kubeVersion: '< 1.30.0-0' });

      expect(outcomeOf(result)).toStrictEqual(dropped217(`::error::master: no k3s minor channel in '< 1.30.0-0', the Rancher chart kubeVersion (${ result.chartBase }/release-2.17)`));
    });

    it('reports every invalid block, not just the first', () => {
      const { code, output } = run(metadataFor({
        ...TODAY,
        'release-2.17': withCompat('v2.17.3', compat({ 'rancher-image': { tag: '' } })),
        'release-2.18': withCompat('v2.18.0', compat({ helm: { 'repo-url': '' } }))
      }));

      expect(code).toStrictEqual(1);
      expect(output).toContain('release-2.17: extension-compat.rancher-image.tag must be a non-empty string');
      expect(output).toContain('release-2.18: extension-compat.helm.repo-url must be a non-empty string');
    });

    it('reports every chart it cannot fetch, not just the first', () => {
      const metadata = metadataFor({ 'release-2.17': entry('v2.17.3'), 'release-2.18': entry('v2.18.0') });
      const result = run(metadata, { charts: { 2.17: null, 2.18: null } });

      expect(outcomeOf(result)).toStrictEqual({
        code:    0,
        rows:    [],
        dropped: ['2.17', '2.18'],
        errors:  [
          expect.stringContaining('::error::release-2.17: could not fetch'),
          expect.stringContaining('::error::release-2.18: could not fetch')
        ]
      });
    });

    it('makes no rows on a malformed override, even with a good line beside it', () => {
      const result = run(metadataFor({ master: entry('v2.18.0'), 'release-2.17': withCompat('v2.17.3', compat({ 'rancher-image': { tag: '' } })) }));

      expect({
        code: result.code, matrix: result.values.matrix, written: Object.keys(result.fileValues ?? {})
      }).toStrictEqual({
        code: 1, matrix: undefined, written: ['errors']
      });
    });

    it('reports an error and exits 1 when the metadata cannot be read', () => {
      const { code, output } = run('not json');

      expect(code).toStrictEqual(1);
      expect(output).toContain('::error::Could not read the release lines from branches-metadata.json');
    });

    it.each([
      ['an invalid block', withBlock(compat({ 'rancher-image': { tag: '' } }))],
      ['unreadable metadata', 'not json']
    ])('writes only the errors to GITHUB_OUTPUT on %s', (_name, metadata) => {
      const result = run(metadata);
      const messages = errorsOf(result).map((line) => line.replace('::error::', ''));

      expect(messages).toHaveLength(1);
      expect(result.fileValues).toStrictEqual({ errors: JSON.stringify(messages) });
    });
  });

  describe('a line that cannot be resolved', () => {
    // master derives its k3s; release-2.17 is below it
    const twoLines = metadataFor({ master: entry('v2.18.0'), 'release-2.17': entry('v2.17.3') });
    const masterPinnedOutside = metadataFor({ master: withCompat('v2.18.0', { kube: { version: 'v1.38.1+k3s1' } }), 'release-2.17': entry('v2.17.3') });
    const releasePinned = metadataFor({ master: entry('v2.18.0'), 'release-2.17': withCompat('v2.17.3', { kube: { version: 'v1.36.1+k3s1' } }) });

    it.each([
      ['its chart index is missing', twoLines, { charts: { 2.18: null } }],
      ['its pin is outside the chart range', masterPinnedOutside, {}]
    ])('leaves the other line a row when %s', (_name, metadata, options: RunOptions) => {
      const result = run(metadata, options);

      expect(outcomeOf(result)).toStrictEqual({
        code: 0, rows: ['2.17'], dropped: ['2.18'], errors: [expect.stringContaining('::error::')]
      });
    });

    it('is only a derived one when the channel list is unreachable, so a pinned line still runs', () => {
      const result = run(releasePinned, { channels: null });

      expect(outcomeOf(result)).toStrictEqual({
        code: 0, rows: ['2.17'], dropped: ['2.18'], errors: [expect.stringContaining('::error::master: could not read the k3s channel list')]
      });
    });

    it('writes matrix, errors and dropped to GITHUB_OUTPUT', () => {
      const result = run(twoLines, { charts: { 2.18: null } });
      const messages = errorsOf(result).map((line) => line.replace('::error::', ''));

      expect(messages).toHaveLength(1);
      expect(result.fileValues).toStrictEqual({
        matrix:  result.values.matrix,
        errors:  JSON.stringify(messages),
        dropped: '["2.18"]'
      });
    });

    it('is named in the printed list of dropped lines', () => {
      const result = run(twoLines, { charts: { 2.17: null, 2.18: null } });

      expect(result.output).toContain('Dropped release lines: 2.17, 2.18\n');
    });

    it('is not reported as there being no release line, when every line is dropped', () => {
      const result = run(metadataFor(TODAY), { charts: { 2.17: null } });

      expect(result.output).not.toContain('No supported release line');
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

    it('runs test-release-lines whenever there are rows, even after prepare-matrix failed, and skips it with none', () => {
      expect(workflow.jobs['test-release-lines'].if?.replace(/\s+/g, ' ').trim()).toStrictEqual('!cancelled() && vars.DISABLE_EXTENSION_COMPAT_TEST != \'true\' && needs.prepare-matrix.outputs.matrix != \'\' && needs.prepare-matrix.outputs.matrix != \'[]\'');
    });

    describe('the last step of prepare-matrix', () => {
      const { steps } = workflow.jobs['prepare-matrix'];
      const step = steps[steps.length - 1];

      it('is the one that runs when the script step reported errors', () => {
        expect({ name: step.name, if: step.if }).toStrictEqual({ name: 'Fail for dropped release lines', if: 'steps.matrix.outputs.errors != \'\'' });
      });

      it('fails the job', () => {
        let status = 0;

        try {
          execFileSync('bash', ['-e', '-c', step.run], { env: { ...process.env, DROPPED: '["2.18"]' }, stdio: 'pipe' });
        } catch (e: any) {
          status = e.status;
        }

        expect(status).toStrictEqual(1);
      });
    });

    it('makes test-release-lines wait for prepare-matrix', () => {
      expect(workflow.jobs['test-release-lines'].needs).toStrictEqual('prepare-matrix');
    });

    it('makes notify-slack wait for prepare-matrix, test-matrix and test-release-lines', () => {
      expect([...(workflow.jobs['notify-slack'].needs as string[])].sort()).toStrictEqual(['prepare-matrix', 'test-matrix', 'test-release-lines']);
    });

    it('gives prepare-matrix the matrix, errors and dropped outputs of its script step', () => {
      expect(workflow.jobs['prepare-matrix'].outputs).toStrictEqual({
        // eslint-disable-next-line no-template-curly-in-string
        matrix:  '${{ steps.matrix.outputs.matrix }}',
        // eslint-disable-next-line no-template-curly-in-string
        errors:  '${{ steps.matrix.outputs.errors }}',
        // eslint-disable-next-line no-template-curly-in-string
        dropped: '${{ steps.matrix.outputs.dropped }}'
      });
    });

    it('passes the result, errors, dropped lines and matrix of prepare-matrix to the Slack script', () => {
      expect(workflow.jobs['notify-slack'].steps[0].env).toStrictEqual({
        // eslint-disable-next-line no-template-curly-in-string
        PREPARE_RESULT:      '${{ needs.prepare-matrix.result }}',
        // eslint-disable-next-line no-template-curly-in-string
        PREPARE_ERRORS:      '${{ needs.prepare-matrix.outputs.errors }}',
        // eslint-disable-next-line no-template-curly-in-string
        PREPARE_DROPPED:     '${{ needs.prepare-matrix.outputs.dropped }}',
        // eslint-disable-next-line no-template-curly-in-string
        RELEASE_LINE_MATRIX: '${{ needs.prepare-matrix.outputs.matrix }}'
      });
    });
  });
});

describe('extension-compatibility-test.yml Slack message', () => {
  const workflow: Workflow = yaml.load(fs.readFileSync(WORKFLOW, 'utf8'));
  const script = workflow.jobs['notify-slack'].steps[0].with?.script;
  const AsyncFunction = Object.getPrototypeOf(async() => {}).constructor;

  const HARD_CODED = ['2.12', '2.13', '2.14', '2.15', '2.16'];
  const ROWS = [
    { version_label: '2.17', kube_version: 'v1.37.4+k3s1' },
    { version_label: '2.18', kube_version: 'v1.38.1+k3s1' }
  ];
  const GREEN: Record<string, string | null> = Object.fromEntries([...HARD_CODED, '2.17', '2.18'].map((label) => [label, 'success']));
  const HARD_CODED_GREEN = 'Hard-coded rows (2.12–2.16, retiring): 2.12 ✅  |  2.13 ✅  |  2.14 ✅  |  2.15 ✅  |  2.16 ✅';
  const PASSED = /^✅ Extension Compatibility Test — passed \(Run #7, /;
  const FAILED = /^❌ Extension Compatibility Test — failed \(Run #7, /;

  interface Scenario {
    conclusions?: Record<string, string | null>;
    result?: string;
    errors?: string;
    dropped?: string;
    matrix?: string;
  }

  const savedEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...savedEnv };
  });

  const notify = async(scenario: Scenario = {}) => {
    const {
      conclusions = GREEN, result = 'success', errors = '', dropped = '', matrix = JSON.stringify(ROWS)
    } = scenario;

    Object.assign(process.env, {
      PREPARE_RESULT:      result,
      PREPARE_ERRORS:      errors,
      PREPARE_DROPPED:     dropped,
      RELEASE_LINE_MATRIX: matrix,
      GITHUB_SERVER_URL:   'https://github.com',
      GITHUB_REPOSITORY:   'rancher/dashboard',
      GITHUB_RUN_NUMBER:   '7',
      GITHUB_REF_NAME:     'master'
    });

    let text = '';
    const jobs = Object.entries(conclusions).map(([label, conclusion]) => ({ name: `Rancher ${ label }`, conclusion }));
    const github = { paginate: jest.fn().mockResolvedValue(jobs), rest: { actions: { listJobsForWorkflowRun: jest.fn() } } };
    const context = {
      repo: { owner: 'rancher', repo: 'dashboard' }, runId: 1, sha: '0123456789abcdef'
    };
    const summary = {
      addHeading: jest.fn().mockReturnThis(),
      addRaw:     jest.fn().mockReturnThis(),
      addLink:    jest.fn().mockReturnThis(),
      addBreak:   jest.fn().mockReturnThis(),
      write:      jest.fn()
    };
    const core = {
      setOutput: jest.fn((_name: string, value: string) => {
        text = value;
      }),
      info:    jest.fn(),
      warning: jest.fn(),
      summary
    };
    // Shadows the global, so re-reading a row with no conclusion does not wait
    const immediately = (resolve: () => void) => resolve();

    await new AsyncFunction('github', 'context', 'core', 'setTimeout', script)(github, context, core, immediately);

    return { lines: text.split('\n'), core };
  };

  it('lists the hard-coded rows on their own labelled line', async() => {
    const { lines } = await notify();

    expect(lines[1]).toStrictEqual(HARD_CODED_GREEN);
  });

  it('lists the release lines on their own labelled line, each with its k3s', async() => {
    const { lines } = await notify();

    expect(lines[2]).toStrictEqual('Release lines (2.17+): 2.17 ✅ (k3s v1.37.4+k3s1)  |  2.18 ✅ (k3s v1.38.1+k3s1)');
  });

  it('reports a run with every row green as passed', async() => {
    const { lines } = await notify();

    expect(lines[0]).toMatch(PASSED);
  });

  it.each([
    ['hard-coded', '2.12'],
    ['release line', '2.18']
  ])('reports a failed %s row as a failed run', async(_name, label) => {
    const { lines } = await notify({ conclusions: { ...GREEN, [label]: 'failure' } });

    expect(lines[0]).toMatch(FAILED);
  });

  it('shows a release row with no conclusion as unknown', async() => {
    const { lines } = await notify({ conclusions: { ...GREEN, 2.18: null } });

    expect(lines[2]).toStrictEqual('Release lines (2.17+): 2.17 ✅ (k3s v1.37.4+k3s1)  |  2.18 ⚪ (k3s v1.38.1+k3s1)');
  });

  it('reports a release row with no conclusion as a failed run', async() => {
    const { lines } = await notify({ conclusions: { ...GREEN, 2.18: null } });

    expect(lines[0]).toMatch(FAILED);
  });

  it('says there are no release lines when prepare-matrix succeeded with none', async() => {
    const conclusions = Object.fromEntries(HARD_CODED.map((label) => [label, 'success']));
    const { lines } = await notify({ matrix: '[]', conclusions });

    expect(lines[2]).toStrictEqual('Release lines (2.17+): none');
  });

  describe('when prepare-matrix failed', () => {
    const failed = {
      result: 'failure', matrix: '', conclusions: Object.fromEntries(HARD_CODED.map((label) => [label, 'success']))
    };

    it('reports a failed run', async() => {
      const { lines } = await notify(failed);

      expect(lines[0]).toMatch(FAILED);
    });

    it('says the release lines did not run', async() => {
      const { lines } = await notify(failed);

      expect(lines[2]).toStrictEqual('Release lines (2.17+): not run ❌');
    });

    it('lists each of its errors', async() => {
      const { lines } = await notify({ ...failed, errors: JSON.stringify(['first problem', 'second problem']) });

      expect(lines.slice(3, 6)).toStrictEqual(['Release line matrix failure:', '• first problem', '• second problem']);
    });

    it('says no reason was recorded when it has no errors output', async() => {
      const { lines } = await notify(failed);

      expect(lines.slice(3, 5)).toStrictEqual(['Release line matrix failure:', '• no reason recorded, see the run']);
    });

    it('still reports a failed run when the errors cannot be parsed', async() => {
      const { lines } = await notify({ ...failed, errors: 'not json' });

      expect(lines[0]).toMatch(FAILED);
    });

    it.each([
      ['PREPARE_ERRORS', { errors: 'not json' }],
      ['PREPARE_DROPPED', { dropped: 'not json' }]
    ])('warns when %s cannot be parsed', async(name, unreadable) => {
      const { core } = await notify({ ...failed, ...unreadable });

      expect(core.warning).toHaveBeenCalledWith(expect.stringContaining(`Could not read ${ name }: `));
    });

    it('says the rest did not run, after the rows it has, when it names no dropped line', async() => {
      const { lines } = await notify({ result: 'failure', matrix: JSON.stringify([ROWS[0]]) });

      expect(lines[2]).toStrictEqual('Release lines (2.17+): 2.17 ✅ (k3s v1.37.4+k3s1)  |  not run ❌');
    });
  });

  describe('when prepare-matrix dropped a line', () => {
    const rowsFor = (label: string) => JSON.stringify([{ version_label: label, kube_version: 'v1.37.4+k3s1' }]);
    const greenFor = (label: string) => Object.fromEntries([...HARD_CODED, label].map((version) => [version, 'success']));

    it.each([
      ['2.17', '2.18', '2.17 ✅ (k3s v1.37.4+k3s1)  |  2.18 not run ❌'],
      ['2.18', '2.17', '2.17 not run ❌  |  2.18 ✅ (k3s v1.37.4+k3s1)'],
      ['2.100', '2.18', '2.18 not run ❌  |  2.100 ✅ (k3s v1.37.4+k3s1)']
    ])('shows %s ran and %s not run, in version order', async(ran, dropped, cells) => {
      const { lines } = await notify({
        result: 'failure', matrix: rowsFor(ran), dropped: JSON.stringify([dropped]), conclusions: greenFor(ran)
      });

      expect(lines[2]).toStrictEqual(`Release lines (2.17+): ${ cells }`);
    });
  });
});
