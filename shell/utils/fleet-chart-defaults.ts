import semver from 'semver';
import { CATALOG } from '@shell/config/types';
import { CATALOG as CATALOG_ANNOTATIONS } from '@shell/config/labels-annotations';
import { SOURCE_TYPE } from '@shell/config/product/fleet';
import type { VuexStore } from '@shell/types/store/vuex';

interface HelmSource {
  repo?: string;
  chart?: string;
  version?: string;
}

interface ClusterRepo {
  metadata: { name: string };
  spec?: { url?: string; enabled?: boolean };
}

interface ChartSource {
  repoName: string;
  chartName: string;
}

const normalizeUrl = (url = '') => url.trim().replace(/\/+$/, '');

/**
 * The ClusterRepo and chart a HelmOp's Helm source points at, matched on the repository URL.
 * An OCI source can name the chart as the last part of its URL instead.
 */
export function findChartSource(sourceType: string, helm: HelmSource, repos: ClusterRepo[]): ChartSource | null {
  const repoUrl = normalizeUrl(helm.repo);
  const candidates: { url: string, chartName: string }[] = [];

  if (!repoUrl) {
    return null;
  }

  if (helm.chart) {
    candidates.push({ url: repoUrl, chartName: helm.chart });
  } else if (sourceType === SOURCE_TYPE.OCI) {
    const chartName = repoUrl.slice(repoUrl.lastIndexOf('/') + 1);

    candidates.push({ url: repoUrl.slice(0, repoUrl.lastIndexOf('/')), chartName }, { url: repoUrl, chartName });
  }

  const enabledRepos = repos.filter((r) => r.spec?.enabled !== false);

  for (const { url, chartName } of candidates) {
    const match = enabledRepos.find((r) => normalizeUrl(r.spec?.url) === url);

    if (match) {
      return { repoName: match.metadata.name, chartName };
    }
  }

  return null;
}

/**
 * A chart of a ClusterRepo, loading the ClusterRepo's index first. Deprecated charts are found too.
 */
export async function findCatalogChart(store: VuexStore, repoName: string, chartName: string) {
  await store.dispatch('catalog/loadRepo', { repoName });

  const chartQuery = {
    repoType: 'cluster', repoName, chartName, includeHidden: true
  };

  return store.getters['catalog/chart'](chartQuery) || store.getters['catalog/chart']({ ...chartQuery, showDeprecated: true });
}

/**
 * The default values of the chart a HelmOp deploys, read through the ClusterRepo that serves it:
 * `repoName` when given, or else the ClusterRepo with the HelmOp's repository URL. The version is the
 * one Helm picks for the HelmOp's `version`: that version, the highest in a semver range, or the latest
 * stable one when it is empty. Null when there is no such ClusterRepo, the chart or version is not in
 * it, or a request fails.
 */
export async function fetchHelmOpChartDefaults(store: VuexStore, sourceType: string, helm: HelmSource, repoName = ''): Promise<object | null> {
  if (sourceType === SOURCE_TYPE.TARBALL || !helm.repo) {
    return null;
  }

  try {
    let source: ChartSource | null = repoName && helm.chart ? { repoName, chartName: helm.chart } : null;

    if (!repoName) {
      if (!store.getters[`${ CATALOG_ANNOTATIONS._MANAGEMENT }/schemaFor`](CATALOG.CLUSTER_REPO)) {
        return null;
      }

      source = findChartSource(sourceType, helm, await store.dispatch(`${ CATALOG_ANNOTATIONS._MANAGEMENT }/findAll`, { type: CATALOG.CLUSTER_REPO }));
    }

    if (!source) {
      return null;
    }

    const chart = await findCatalogChart(store, source.repoName, source.chartName);
    const version = semver.maxSatisfying((chart?.versions || []).map((v: { version: string }) => v.version), helm.version || '');

    if (!version) {
      return null;
    }

    const info = await store.dispatch('catalog/getVersionInfo', {
      repoType: 'cluster', repoName: source.repoName, chartName: source.chartName, versionName: version
    });

    return info?.values || null;
  } catch (e) {
    return null;
  }
}
