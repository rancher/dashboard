import { computed, ref, watch } from 'vue';
import { useStore } from 'vuex';
import { useRoute, useRouter } from 'vue-router';
import type { RouteLocationRaw } from 'vue-router';
import { COUNT, FLEET } from '@shell/config/types';
import { NAME_FILTER_QUERY } from '@shell/config/query-params';
import {
  FLEET_APPLICATION_CLUSTERS_READY,
  FLEET_APPLICATION_RESOURCES_SUMMARY,
  FLEET_APPLICATION_SOURCE,
  FLEET_APPLICATION_TYPE,
  NAME,
  STATE,
} from '@shell/config/table-headers';
import { useI18n } from '@shell/composables/useI18n';
import { FLEET_DASHBOARD_VIEW } from '@shell/store/prefs';
import { checkPermissions, checkSchemasForFindAllHash } from '@shell/utils/auth';
import { fleetWorkspaceOptions, showFleetWorkspace } from '@shell/utils/fleet-workspace';
import { applyQueryExpression, fieldsFor, parseQueryExpression, quoteIfNeeded } from '@shell/utils/table-views';
import { NO_GROUPING } from '@shell/utils/table-views/views';
import { FilterArgs, PaginationFilterField, PaginationParamFilter, PaginationParamProjectOrNamespace } from '@shell/types/store/pagination.types';
import type { TableViewColumn, TableViewField, TableViewState } from '@shell/types/table-views';
import { FLEET_DASHBOARD_COLORS, FLEET_DASHBOARD_GROUP, FLEET_DASHBOARD_LAYOUT } from '@shell/components/fleet/dashboard/types';
import type {
  FleetDashboardAppBundle,
  FleetDashboardBucket,
  FleetDashboardCluster,
  FleetDashboardClusterGroup,
  FleetDashboardColor,
  FleetDashboardCount,
  FleetDashboardLayout,
  FleetDashboardNotice,
  FleetDashboardWorkspace,
} from '@shell/components/fleet/dashboard/types';

interface SavedView {
  layout?: FleetDashboardLayout;
  groupBy?: string | null;
  columns?: string[] | null;
  columnOrder?: string[] | null;
}

interface WorkspaceLike {
  id: string;
  nameDisplay?: string;
  metadata?: { annotations?: Record<string, string> };
}

type Counts = Record<string, { namespaces?: Record<string, { count?: number }> }>;

/** A filter over this many names answers 500, so the names are asked for in batches */
const NAMES_PER_REQUEST = 50;

/** The columns the List layout shows until the user picks; Type is offered under Columns */
const DEFAULT_COLUMNS = ['state', 'name', 'source', 'clustersready', 'resources', 'lastupdate'];

const CORE_COLUMNS = ['state', 'name'];

const LIST_HEADERS: TableViewColumn[] = [
  STATE,
  NAME,
  { ...FLEET_APPLICATION_TYPE, name: 'type' },
  { ...FLEET_APPLICATION_SOURCE, name: 'source' },
  { ...FLEET_APPLICATION_CLUSTERS_READY, name: 'clustersReady' },
  {
    ...FLEET_APPLICATION_RESOURCES_SUMMARY, name: 'resources', width: 140
  },
  {
    name:          'lastUpdate',
    labelKey:      'fleet.dashboard.list.lastUpdate',
    value:         'lastUpdateTime',
    sort:          ['lastUpdateTime'],
    search:        false,
    formatter:     'LiveDate',
    formatterOpts: { addSuffix: true },
    width:         140,
  },
];

const byName = (a: FleetDashboardAppBundle, b: FleetDashboardAppBundle) => a.nameDisplay.localeCompare(b.nameDisplay);

const bySeverity = (a: FleetDashboardAppBundle, b: FleetDashboardAppBundle) => a.stateSort.localeCompare(b.stateSort) || byName(a, b);

/** `fleet-default/c-abcde` is the cluster `c-abcde` in the workspace `fleet-default` */
function splitClusterId(id: string): { namespace: string, name: string } {
  const at = id.indexOf('/');

  return at < 0 ? { namespace: '', name: id } : { namespace: id.substring(0, at), name: id.substring(at + 1) };
}

export function useFleetDashboard() {
  const store = useStore();
  const route = useRoute();
  const router = useRouter();
  const { t } = useI18n(store);

  const loading = ref(true);
  const fetchError = ref(false);
  const permissions = ref({
    workspaces: false, gitRepos: false, helmOps: false
  });
  const fleetWorkspaces = ref<WorkspaceLike[]>([]);
  const loaded = ref({
    gitRepos: false, helmOps: false, clusterGroups: false
  });

  /** Fleet clusters that are not active, which include the ones not reporting */
  const unhealthyClusters = ref<FleetDashboardCluster[]>([]);
  /** Display names of Fleet clusters, by id, as far as they have been read */
  const clusterNames = ref<Record<string, string>>({});
  const askedForNames = new Set<string>();
  const dismissedNotices = ref<string[]>([]);

  const saved: SavedView = store.getters['prefs/get'](FLEET_DASHBOARD_VIEW) || {};

  const layout = ref<FleetDashboardLayout>(saved.layout === FLEET_DASHBOARD_LAYOUT.LIST ? FLEET_DASHBOARD_LAYOUT.LIST : FLEET_DASHBOARD_LAYOUT.CARDS);
  const view = ref<TableViewState>({
    query:          '',
    columns:        saved.columns || null,
    columnOrder:    saved.columnOrder || null,
    labelColumns:   [],
    groupBy:        saved.groupBy || null,
    sort:           null,
    sortDescending: false,
  });

  // Each one on its own, so a change of query, which replaces the view, saves nothing
  watch([layout, () => view.value.groupBy, () => view.value.columns, () => view.value.columnOrder], () => {
    const value: SavedView = {
      layout:      layout.value,
      groupBy:     view.value.groupBy,
      columns:     view.value.columns,
      columnOrder: view.value.columnOrder,
    };

    store.dispatch('prefs/set', { key: FLEET_DASHBOARD_VIEW, value });
  });

  const all = <T>(type: string): T[] => store.getters['management/all'](type) || [];

  const appBundles = computed<FleetDashboardAppBundle[]>(() => [
    ...(loaded.value.gitRepos ? all<FleetDashboardAppBundle>(FLEET.GIT_REPO) : []),
    ...(loaded.value.helmOps ? all<FleetDashboardAppBundle>(FLEET.HELM_OP) : []),
  ]);

  const clusterGroups = computed<FleetDashboardClusterGroup[]>(() => (loaded.value.clusterGroups ? all<FleetDashboardClusterGroup>(FLEET.CLUSTER_GROUP) : []));

  const workspaces = computed(() => fleetWorkspaceOptions(fleetWorkspaces.value, store.state.allNamespaces || []));

  const counts = computed<Counts>(() => all<{ counts: Counts }>(COUNT)[0]?.counts || {});

  const countIn = (type: string, workspace: string) => counts.value[type]?.namespaces?.[workspace]?.count || 0;

  const clusterName = (id: string) => clusterNames.value[id] || splitClusterId(id).name;

  const fields = computed<TableViewField[]>(() => [
    ...fieldsFor(LIST_HEADERS, appBundles.value, t),
    {
      id:        'workspace',
      label:     t('fleet.dashboard.fields.workspace'),
      isLabel:   false,
      queryOnly: true,
      header:    { name: 'workspace', value: 'metadata.namespace' },
    },
    {
      id:        'cluster',
      label:     t('fleet.dashboard.fields.cluster'),
      isLabel:   false,
      queryOnly: true,
      header:    {
        name:  'cluster',
        // The display names where they are known, and the names Fleet gives them
        value: (row) => (row as FleetDashboardAppBundle).targetClusterIds.flatMap((id) => [clusterName(id), splitClusterId(id).name]).join(' '),
      },
    },
  ]);

  const groupFields = computed<TableViewField[]>(() => [
    {
      id: FLEET_DASHBOARD_GROUP.ATTENTION, label: t('fleet.dashboard.groupBy.attention'), isLabel: false
    },
    {
      id: FLEET_DASHBOARD_GROUP.STATE, label: t('fleet.dashboard.groupBy.state'), isLabel: false
    },
    {
      id: FLEET_DASHBOARD_GROUP.CLUSTER, label: t('fleet.dashboard.groupBy.cluster'), isLabel: false
    },
  ]);

  const groupBy = computed(() => {
    if (view.value.groupBy === NO_GROUPING) {
      return null;
    }

    return view.value.groupBy || FLEET_DASHBOARD_GROUP.ATTENTION;
  });

  const parsedQuery = computed(() => parseQueryExpression(view.value.query, fields.value));

  const queriesClusters = computed(() => parsedQuery.value.clauses.some((clause) => clause.groups.some((group) => group.some((term) => term.field === 'cluster'))));

  const filteredAppBundles = computed(() => applyQueryExpression(appBundles.value, parsedQuery.value, fields.value));

  const listHeaders = computed(() => {
    const ids = view.value.columns || DEFAULT_COLUMNS;
    const order = view.value.columnOrder || LIST_HEADERS.map((h) => (h.name || '').toLowerCase());
    const shown = LIST_HEADERS.filter((h) => ids.includes((h.name || '').toLowerCase()));

    return shown.sort((a, b) => order.indexOf((a.name || '').toLowerCase()) - order.indexOf((b.name || '').toLowerCase()));
  });

  /** The list of what a number counts. The whole workspace needs no filter */
  function countLink(resource: string, names: string[], count: number, total: number): FleetDashboardCount {
    if (!count) {
      return {
        count, total, to: null
      };
    }

    const to: RouteLocationRaw = {
      name:   'c-cluster-product-resource',
      params: {
        cluster: route.params.cluster as string, product: 'fleet', resource
      },
    };

    if (count < total) {
      to.query = { [NAME_FILTER_QUERY]: names };
    }

    return {
      count, total, to
    };
  }

  function buckets(workspace: string, bundles: FleetDashboardAppBundle[]): FleetDashboardBucket[] {
    switch (groupBy.value) {
    case FLEET_DASHBOARD_GROUP.ATTENTION: {
      const attention = bundles.filter((b) => b.needsAttention).sort(bySeverity);
      const ready = bundles.filter((b) => !b.needsAttention).sort(byName);

      return [
        {
          id: 'attention', label: t('fleet.dashboard.buckets.attention'), appBundles: attention, openByDefault: true
        },
        {
          // Closed, unless a filter leaves nothing else to show
          id: 'ready', label: t('fleet.dashboard.buckets.ready'), color: 'success' as FleetDashboardColor, appBundles: ready, openByDefault: !attention.length && !!view.value.query.trim()
        },
      ].filter((b) => b.appBundles.length);
    }
    case FLEET_DASHBOARD_GROUP.STATE: {
      const byState: Record<string, FleetDashboardAppBundle[]> = {};

      bundles.forEach((b) => {
        byState[b.stateDisplay] = byState[b.stateDisplay] || [];
        byState[b.stateDisplay].push(b);
      });

      return Object.values(byState)
        .sort((a, b) => a[0].stateSort.localeCompare(b[0].stateSort))
        .map((list) => ({
          id:            `state-${ list[0].stateDisplay }`,
          label:         list[0].stateDisplay,
          color:         list[0].dashboardColor,
          appBundles:    list.sort(byName),
          openByDefault: list[0].needsAttention,
        }));
    }
    case FLEET_DASHBOARD_GROUP.CLUSTER: {
      const byCluster: Record<string, FleetDashboardAppBundle[]> = {};
      const none: FleetDashboardAppBundle[] = [];

      bundles.forEach((b) => {
        if (!b.targetClusterIds.length) {
          none.push(b);
        }

        b.targetClusterIds.forEach((id) => {
          byCluster[id] = byCluster[id] || [];
          byCluster[id].push(b);
        });
      });

      const out: FleetDashboardBucket[] = Object.entries(byCluster)
        .map(([id, list]) => ({
          id:            `cluster-${ id }`,
          label:         id.startsWith(`${ workspace }/`) ? clusterName(id) : `${ splitClusterId(id).namespace }/${ clusterName(id) }`,
          appBundles:    list.sort(bySeverity),
          openByDefault: list.some((b) => b.notReadyClusterIds.includes(id)),
        }))
        .sort((a, b) => (a.label || '').localeCompare(b.label || ''));

      if (none.length) {
        out.push({
          id: 'cluster-none', label: t('fleet.dashboard.buckets.noCluster'), appBundles: none.sort(byName), openByDefault: false
        });
      }

      return out;
    }
    default:
      return bundles.length ? [{
        id: 'all', label: null, appBundles: [...bundles].sort(bySeverity), openByDefault: true
      }] : [];
    }
  }

  function notices(workspace: string, bundles: FleetDashboardAppBundle[]): FleetDashboardNotice[] {
    const waiting = bundles.filter((b) => b.needsAttention);

    return unhealthyClusters.value
      .filter((c) => c.metadata.namespace === workspace && c.isNotReporting && !dismissedNotices.value.includes(c.id))
      .map((c) => ({
        clusterId:   c.id,
        clusterName: c.nameDisplay,
        to:          c.detailLocation,
        appBundles:  waiting.filter((b) => b.notReadyClusterIds.includes(c.id)).length,
      }))
      .filter((n) => n.appBundles > 0);
  }

  const workspaceSummaries = computed<FleetDashboardWorkspace[]>(() => {
    const filtering = !!view.value.query.trim();

    return workspaces.value
      .map(({ label, value: id }) => {
        const own = appBundles.value.filter((b) => b.metadata.namespace === id);
        const shown = filtering ? filteredAppBundles.value.filter((b) => b.metadata.namespace === id) : own;
        const attention = shown.filter((b) => b.needsAttention);
        const inWorkspace = (clusterId: string) => clusterId.startsWith(`${ id }/`);

        const badges = FLEET_DASHBOARD_COLORS
          .map((color) => {
            const states = Array.from(new Set(shown.filter((b) => b.dashboardColor === color).map((b) => b.stateDisplay)));

            return {
              color,
              count: shown.filter((b) => b.dashboardColor === color).length,
              query: [`workspace:${ quoteIfNeeded(id) }`, ...states.map((s) => `state:${ quoteIfNeeded(s) }`)].join(' '),
            };
          })
          .filter((b) => b.count);

        // Needing attention, a workspace counts what is affected; all ready, what its app bundles are on
        const clusterIds = Array.from(new Set((attention.length ? attention.flatMap((b) => b.notReadyClusterIds) : shown.flatMap((b) => b.targetClusterIds)).filter(inWorkspace)));
        const clusterTotal = Math.max(countIn(FLEET.CLUSTER, id), clusterIds.length);
        const groups = clusterGroups.value.filter((g) => g.metadata.namespace === id);
        const affectedNames = clusterIds.map((c) => splitClusterId(c).name);
        // A group lists ten of the clusters it isn't ready on: past that, any of them counts
        const affectedGroups = attention.length ? groups.filter((g) => {
          const nonReady = g.status?.nonReadyClusters || [];
          const count = g.status?.nonReadyClusterCount || 0;

          return nonReady.some((name) => affectedNames.includes(name)) || (count > nonReady.length && clusterIds.length > 0);
        }) : groups.filter((g) => (g.status?.clusterCount || 0) > 0);

        return {
          id,
          label,
          total:          own.length,
          appBundles:     shown,
          needsAttention: attention.length > 0,
          badges,
          clusters:       countLink(FLEET.CLUSTER, clusterIds.map(clusterName), clusterIds.length, clusterTotal),
          clusterGroups:  countLink(FLEET.CLUSTER_GROUP, affectedGroups.map((g) => g.metadata.name), affectedGroups.length, Math.max(countIn(FLEET.CLUSTER_GROUP, id), groups.length)),
          buckets:        buckets(id, shown),
          notices:        notices(id, shown),
        };
      })
      .filter((ws) => !filtering || ws.appBundles.length);
  });

  const hasAppBundles = computed(() => appBundles.value.length > 0);

  const isFiltering = computed(() => !!view.value.query.trim());

  const canCreate = computed(() => permissions.value.gitRepos || permissions.value.helmOps);

  async function readClusters(filters: PaginationParamFilter | PaginationParamFilter[], namespace?: string): Promise<FleetDashboardCluster[]> {
    const pagination = new FilterArgs({
      filters,
      projectsOrNamespaces: namespace ? [new PaginationParamProjectOrNamespace({ projectOrNamespace: [namespace] })] : [],
    });
    const res = await store.dispatch('management/findPage', { type: FLEET.CLUSTER, opt: { transient: true, pagination } });
    const clusters: FleetDashboardCluster[] = res?.data || [];

    clusters.forEach((c) => {
      clusterNames.value[c.id] = c.nameDisplay;
    });

    return clusters;
  }

  async function loadUnhealthyClusters() {
    if (!store.getters['management/schemaFor'](FLEET.CLUSTER)) {
      return;
    }

    try {
      unhealthyClusters.value = await readClusters(PaginationParamFilter.createSingleField({
        field: 'metadata.state.name', value: 'active', equals: false
      }));
    } catch (e) {
      // The notice and the names are extras: the page works without them
      console.warn('Fleet dashboard: could not read the clusters that are not active', e); // eslint-disable-line no-console
    }
  }

  /** Grouping or filtering by cluster shows names, so read the ones not known yet */
  async function loadClusterNames() {
    if (!store.getters['management/schemaFor'](FLEET.CLUSTER)) {
      return;
    }

    const byNamespace: Record<string, string[]> = {};

    appBundles.value.flatMap((b) => b.targetClusterIds).forEach((id) => {
      if (clusterNames.value[id] || askedForNames.has(id)) {
        return;
      }
      askedForNames.add(id);

      const { namespace, name } = splitClusterId(id);

      byNamespace[namespace] = byNamespace[namespace] || [];
      byNamespace[namespace].push(name);
    });

    const requests: Promise<FleetDashboardCluster[]>[] = [];

    Object.entries(byNamespace).forEach(([namespace, names]) => {
      for (let i = 0; i < names.length; i += NAMES_PER_REQUEST) {
        const fieldsForNames = names.slice(i, i + NAMES_PER_REQUEST).map((value) => new PaginationFilterField({ field: 'metadata.name', value }));

        requests.push(readClusters(PaginationParamFilter.createMultipleFields(fieldsForNames), namespace));
      }
    });

    await Promise.allSettled(requests);
  }

  watch(() => [groupBy.value === FLEET_DASHBOARD_GROUP.CLUSTER || queriesClusters.value, appBundles.value.length], ([wanted]) => {
    if (wanted && !loading.value) {
      loadClusterNames();
    }
  });

  async function load() {
    loading.value = true;
    fetchError.value = false;

    try {
      const hash = await checkSchemasForFindAllHash({
        fleetWorkspaces: {
          inStoreType:     'management',
          type:            FLEET.WORKSPACE,
          schemaValidator: (schema: { links?: { collection?: string } }) => !!schema?.links?.collection,
        },
        clusterGroups: { inStoreType: 'management', type: FLEET.CLUSTER_GROUP },
        gitRepos:      { inStoreType: 'management', type: FLEET.GIT_REPO },
        helmOps:       { inStoreType: 'management', type: FLEET.HELM_OP },
      }, store);

      fleetWorkspaces.value = hash.fleetWorkspaces || [];
      loaded.value = {
        gitRepos: !!hash.gitRepos, helmOps: !!hash.helmOps, clusterGroups: !!hash.clusterGroups
      };
    } catch (e) {
      fetchError.value = true;
    }

    try {
      const allowed: Record<string, boolean> = await checkPermissions({
        workspaces: { type: FLEET.WORKSPACE },
        gitRepos:   { type: FLEET.GIT_REPO, schemaValidator: (schema: { resourceMethods: string[] }) => schema.resourceMethods.includes('PUT') },
        helmOps:    { type: FLEET.HELM_OP, schemaValidator: (schema: { resourceMethods: string[] }) => schema.resourceMethods.includes('PUT') },
      }, store.getters);

      permissions.value = {
        workspaces: !!allowed.workspaces, gitRepos: !!allowed.gitRepos, helmOps: !!allowed.helmOps
      };
    } catch (e) {
      console.error(e); // eslint-disable-line no-console
    }

    loading.value = false;

    if (!fetchError.value) {
      loadUnhealthyClusters();

      if (groupBy.value === FLEET_DASHBOARD_GROUP.CLUSTER) {
        loadClusterNames();
      }
    }
  }

  function setQuery(query: string) {
    view.value = { ...view.value, query };
  }

  function updateView(neu: TableViewState) {
    view.value = neu;
  }

  function resetView() {
    layout.value = FLEET_DASHBOARD_LAYOUT.CARDS;
  }

  function dismissNotice(clusterId: string) {
    dismissedNotices.value = [...dismissedNotices.value, clusterId];
  }

  function openCount(workspace: string, to: RouteLocationRaw) {
    showFleetWorkspace(store, workspace);
    router.push(to);
  }

  function createAppBundle(workspace: string) {
    showFleetWorkspace(store, workspace);
    router.push({ name: 'c-cluster-fleet-application-create', params: { cluster: route.params.cluster } });
  }

  return {
    loading,
    fetchError,
    permissions,
    canCreate,
    workspaces,
    workspaceSummaries,
    hasAppBundles,
    isFiltering,
    layout,
    view,
    fields,
    groupFields,
    groupBy,
    listHeaders,
    appBundles,
    defaultColumns: DEFAULT_COLUMNS,
    coreColumns:    CORE_COLUMNS,
    load,
    setQuery,
    updateView,
    resetView,
    dismissNotice,
    openCount,
    createAppBundle,
  };
}
