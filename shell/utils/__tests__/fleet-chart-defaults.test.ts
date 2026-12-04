import { findChartSource, fetchHelmOpChartDefaults } from '@shell/utils/fleet-chart-defaults';
import { SOURCE_TYPE } from '@shell/config/product/fleet';
import { CATALOG } from '@shell/config/types';

const repo = (name: string, url: string, enabled?: boolean) => ({ metadata: { name }, spec: { url, enabled } });

describe('utils: fleet-chart-defaults', () => {
  describe('findChartSource', () => {
    const repos = [
      repo('bitnami', 'https://charts.bitnami.com/bitnami/'),
      repo('oci-charts', 'oci://registry.example.com/charts'),
      repo('appco-a', 'oci://dp.apps.rancher.io/charts'),
      repo('appco-b', 'oci://dp.apps.rancher.io/charts'),
      repo('disabled', 'https://disabled.example.com', false),
    ];

    it.each([
      ['a repository URL and chart', SOURCE_TYPE.REPO, { repo: 'https://charts.bitnami.com/bitnami', chart: 'nginx' }, { repoName: 'bitnami', chartName: 'nginx' }],
      ['a repository URL with a trailing slash', SOURCE_TYPE.REPO, { repo: 'https://charts.bitnami.com/bitnami//', chart: 'nginx' }, { repoName: 'bitnami', chartName: 'nginx' }],
      ['an OCI chart URL', SOURCE_TYPE.OCI, { repo: 'oci://registry.example.com/charts/redis' }, { repoName: 'oci-charts', chartName: 'redis' }],
      ['an OCI repository URL and chart', SOURCE_TYPE.OCI, { repo: 'oci://dp.apps.rancher.io/charts', chart: 'redis' }, { repoName: 'appco-a', chartName: 'redis' }],
    ])('match %s', (_, sourceType, helm, expected) => {
      expect(findChartSource(sourceType, helm, repos)).toStrictEqual(expected);
    });

    it('prefer the ClusterRepo one level above an OCI chart URL', () => {
      expect(findChartSource(SOURCE_TYPE.OCI, { repo: 'oci://registry.example.com/charts/redis' }, [repo('single', 'oci://registry.example.com/charts/redis'), ...repos])).toStrictEqual({ repoName: 'oci-charts', chartName: 'redis' });
    });

    it('match an OCI chart URL that is a ClusterRepo of its own', () => {
      expect(findChartSource(SOURCE_TYPE.OCI, { repo: 'oci://registry.example.com/single/redis' }, [repo('single', 'oci://registry.example.com/single/redis')])).toStrictEqual({ repoName: 'single', chartName: 'redis' });
    });

    it('use the first ClusterRepo when several share the URL', () => {
      expect(findChartSource(SOURCE_TYPE.REPO, { repo: 'https://a.example.com', chart: 'nginx' }, [repo('a-1', 'https://a.example.com'), repo('a-2', 'https://a.example.com')])).toStrictEqual({ repoName: 'a-1', chartName: 'nginx' });
    });

    it.each([
      ['no repository URL', SOURCE_TYPE.REPO, { chart: 'nginx' }],
      ['a URL no ClusterRepo has', SOURCE_TYPE.REPO, { repo: 'https://other.example.com', chart: 'nginx' }],
      ['a disabled ClusterRepo', SOURCE_TYPE.REPO, { repo: 'https://disabled.example.com', chart: 'nginx' }],
      ['a repository URL without a chart', SOURCE_TYPE.REPO, { repo: 'https://charts.bitnami.com/bitnami' }],
    ])('return null for %s', (_, sourceType, helm) => {
      expect(findChartSource(sourceType, helm, repos)).toBeNull();
    });

    it('skip a ClusterRepo without a URL', () => {
      expect(findChartSource(SOURCE_TYPE.REPO, { repo: 'https://charts.bitnami.com/bitnami', chart: 'nginx' }, [{ metadata: { name: 'git' } }, ...repos])).toStrictEqual({ repoName: 'bitnami', chartName: 'nginx' });
    });
  });

  describe('fetchHelmOpChartDefaults', () => {
    const defaults = { replicaCount: 1 };

    const createStore = ({
      schema = {}, repos = [repo('bitnami', 'https://charts.bitnami.com/bitnami')], chart = { versions: [{ version: '1.5.0' }, { version: '1.4.2' }] }, deprecatedChart = undefined as any, info = { values: defaults } as any, fail = ''
    } = {}) => {
      const chartGetter = jest.fn((query: any) => (query.showDeprecated ? deprecatedChart : chart));
      const dispatch = jest.fn(async(action: string) => {
        if (action === fail) {
          throw new Error('failed');
        }

        if (action === 'management/findAll') {
          return repos;
        }

        if (action === 'catalog/getVersionInfo') {
          return info;
        }
      });

      return {
        dispatch,
        commit:  jest.fn(),
        chartGetter,
        getters: {
          'management/schemaFor': jest.fn(() => schema),
          'catalog/chart':        chartGetter,
        },
      };
    };

    const helm = {
      repo: 'https://charts.bitnami.com/bitnami', chart: 'nginx', version: '1.4.2'
    };

    it('return the default values of the chart version', async() => {
      const store = createStore();

      expect(await fetchHelmOpChartDefaults(store, SOURCE_TYPE.REPO, helm)).toStrictEqual(defaults);
      expect(store.getters['management/schemaFor']).toHaveBeenCalledWith(CATALOG.CLUSTER_REPO);
      expect(store.dispatch).toHaveBeenCalledWith('management/findAll', { type: CATALOG.CLUSTER_REPO });
      expect(store.dispatch).toHaveBeenCalledWith('catalog/loadRepo', { repoName: 'bitnami' });
      expect(store.chartGetter).toHaveBeenCalledWith({
        repoType: 'cluster', repoName: 'bitnami', chartName: 'nginx', includeHidden: true
      });
      expect(store.dispatch).toHaveBeenCalledWith('catalog/getVersionInfo', {
        repoType: 'cluster', repoName: 'bitnami', chartName: 'nginx', versionName: '1.4.2'
      });
    });

    it.each([
      ['the latest stable version when none is given', undefined, '1.5.0'],
      ['the latest stable version when the version is blank', '  ', '1.5.0'],
      ['an exact version', '1.4.2', '1.4.2'],
      ['an exact version with spaces around it', ' 1.0.0 ', '1.0.0'],
      ['an exact prerelease', '2.0.0-rc.1', '2.0.0-rc.1'],
      ['the highest version in a range', '~1.4.0', '1.4.2'],
      ['the highest version in a caret range', '^1.0.0', '1.5.0'],
    ])('read %s', async(_, version, expected) => {
      const store = createStore({ chart: { versions: ['2.0.0-rc.1', '1.5.0', '1.4.2', '1.0.0'].map((v) => ({ version: v })) } });

      await fetchHelmOpChartDefaults(store, SOURCE_TYPE.REPO, { ...helm, version });

      expect(store.dispatch).toHaveBeenCalledWith('catalog/getVersionInfo', {
        repoType: 'cluster', repoName: 'bitnami', chartName: 'nginx', versionName: expected
      });
    });

    it('use the latest version when none is given', async() => {
      const store = createStore();

      await fetchHelmOpChartDefaults(store, SOURCE_TYPE.REPO, { ...helm, version: '' });

      expect(store.dispatch).toHaveBeenCalledWith('catalog/getVersionInfo', {
        repoType: 'cluster', repoName: 'bitnami', chartName: 'nginx', versionName: '1.5.0'
      });
    });

    it('find a deprecated chart', async() => {
      const store = createStore({ chart: null as any, deprecatedChart: { versions: [{ version: '1.4.2' }] } });

      expect(await fetchHelmOpChartDefaults(store, SOURCE_TYPE.REPO, helm)).toStrictEqual(defaults);
      expect(store.chartGetter).toHaveBeenCalledWith({
        repoType: 'cluster', repoName: 'bitnami', chartName: 'nginx', includeHidden: true, showDeprecated: true
      });
    });

    it('read the chart from the ClusterRepo it is given', async() => {
      const store = createStore({ schema: null as any, repos: [] });

      expect(await fetchHelmOpChartDefaults(store, SOURCE_TYPE.OCI, { ...helm, repo: 'oci://dp.apps.rancher.io/charts' }, 'appco-repo')).toStrictEqual(defaults);
      expect(store.dispatch).not.toHaveBeenCalledWith('management/findAll', { type: CATALOG.CLUSTER_REPO });
      expect(store.dispatch).toHaveBeenCalledWith('catalog/getVersionInfo', {
        repoType: 'cluster', repoName: 'appco-repo', chartName: 'nginx', versionName: '1.4.2'
      });
    });

    it('return null when given a ClusterRepo but no chart', async() => {
      const store = createStore();

      expect(await fetchHelmOpChartDefaults(store, SOURCE_TYPE.OCI, { repo: 'oci://dp.apps.rancher.io/charts' }, 'appco-repo')).toBeNull();
      expect(store.dispatch).not.toHaveBeenCalledWith('catalog/loadRepo', expect.anything());
    });

    it.each([
      ['a tarball source', { sourceType: SOURCE_TYPE.TARBALL }],
      ['no repository URL', { helm: { chart: 'nginx' } }],
      ['no access to ClusterRepos', { store: { schema: null as any } }],
    ])('return null without a request for %s', async(_, { sourceType = SOURCE_TYPE.REPO, helm: h = helm, store: s = {} }: any) => {
      const store = createStore(s);

      expect(await fetchHelmOpChartDefaults(store, sourceType, h)).toBeNull();
      expect(store.dispatch).not.toHaveBeenCalledWith('management/findAll', { type: CATALOG.CLUSTER_REPO });
    });

    it.each([
      ['no ClusterRepo serves the URL', { repos: [] }],
      ['the chart is not in the ClusterRepo', { chart: null as any }],
      ['the version is not in the chart', { chart: { versions: [{ version: '9.9.9' }] } }],
      ['the version is not a version or range', { chart: { versions: [{ version: '1.4.2' }] } }, 'latest'],
      ['every version is a prerelease and none is asked for', { chart: { versions: [{ version: '2.0.0-rc.1' }] } }, ''],
      ['the version has no values', { info: {} }],
      ['the version info is empty', { info: null }],
      ['listing the ClusterRepos fails', { fail: 'management/findAll' }],
      ['loading the ClusterRepo fails', { fail: 'catalog/loadRepo' }],
      ['fetching the version fails', { fail: 'catalog/getVersionInfo' }],
    ])('return null when %s', async(_, options, version = helm.version) => {
      expect(await fetchHelmOpChartDefaults(createStore(options), SOURCE_TYPE.REPO, { ...helm, version })).toBeNull();
    });

    it('not fetch the version info when no version fits', async() => {
      const store = createStore({ chart: { versions: [] } });

      await fetchHelmOpChartDefaults(store, SOURCE_TYPE.REPO, helm);

      expect(store.dispatch).not.toHaveBeenCalledWith('catalog/getVersionInfo', expect.anything());
    });
  });
});
