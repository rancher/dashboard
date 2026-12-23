import { computed, ref, watch } from 'vue';
import { useStore } from 'vuex';
import type { Store } from 'vuex';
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
import {
  applyQueryExpression, fieldsFor, isNegator, parseQueryExpression, quoteIfNeeded, scanQuery
} from '@shell/utils/table-views';
import { NO_GROUPING } from '@shell/utils/table-views/views';
import { NO_MATCH, expandQuery } from '@shell/utils/table-views/query-fields';
import { FilterArgs, PaginationFilterField, PaginationParamFilter, PaginationParamProjectOrNamespace } from '@shell/types/store/pagination.types';
import type {
  TableViewColumn, TableViewField, TableViewQuery, TableViewQueryTerm, TableViewState, TableViewTerm
} from '@shell/types/table-views';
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
  // Wide enough for "Waiting for Dependency", which the design shows whole
  { ...STATE, width: 170 },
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
    formatterOpts: { addSuffix: true, wholeUnits: true },
    width:         140,
  },
];

/** A GitRepo and a HelmOp can share a name, and so an id */
const appBundleKey = (b: FleetDashboardAppBundle) => `${ b.type }/${ b.id }`;

/** App bundles matched whole, which `state:Ready` turns into. Only the filter reads it, so the box never offers it */
const APP_BUNDLE_ID: TableViewField = {
  id:        'appbundleid',
  label:     'ID',
  isLabel:   false,
  queryOnly: true,
  exact:     true,
  header:    { name: 'appbundleid', value: (row) => appBundleKey(row as FleetDashboardAppBundle) },
};

const byName = (a: FleetDashboardAppBundle, b: FleetDashboardAppBundle) => a.nameDisplay.localeCompare(b.nameDisplay);

const bySeverity = (a: FleetDashboardAppBundle, b: FleetDashboardAppBundle) => a.stateSort.localeCompare(b.stateSort) || byName(a, b);

/** `fleet-default/c-abcde` is the cluster `c-abcde` in the workspace `fleet-default` */
function splitClusterId(id: string): { namespace: string, name: string } {
  const at = id.indexOf('/');

  return at < 0 ? { namespace: '', name: id } : { namespace: id.substring(0, at), name: id.substring(at + 1) };
}

/** Fleet clusters by id, read without storing them, a workspace and a batch of names at a time */
export async function readFleetClustersByName(store: Store<unknown>, ids: string[]): Promise<FleetDashboardCluster[]> {
  const byNamespace: Record<string, string[]> = {};

  ids.forEach((id) => {
    const { namespace, name } = splitClusterId(id);

    byNamespace[namespace] = byNamespace[namespace] || [];
    byNamespace[namespace].push(name);
  });

  const requests: Promise<{ data?: FleetDashboardCluster[] }>[] = [];

  Object.entries(byNamespace).forEach(([namespace, names]) => {
    for (let i = 0; i < names.length; i += NAMES_PER_REQUEST) {
      const pagination = new FilterArgs({
        filters:              PaginationParamFilter.createMultipleFields(names.slice(i, i + NAMES_PER_REQUEST).map((value) => new PaginationFilterField({ field: 'metadata.name', value }))),
        projectsOrNamespaces: [new PaginationParamProjectOrNamespace({ projectOrNamespace: [namespace] })],
      });

      requests.push(store.dispatch('management/findPage', { type: FLEET.CLUSTER, opt: { transient: true, pagination } }));
    }
  });

  const results = await Promise.allSettled(requests);

  return results.flatMap((r) => (r.status === 'fulfilled' ? r.value?.data || [] : []));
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
  const unhealthyRead = ref(false);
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

  /** The Ready bucket as a state: Fleet calls its app bundles' states by their own names, and "Not Ready" isn't one */
  const readyState = computed(() => t('fleet.dashboard.buckets.ready'));

  const isReady = (term: TableViewTerm) => term.value.trim().toLowerCase() === readyState.value.toLowerCase();

  const stateValues = computed(() => {
    const counts: Record<string, number> = {};

    appBundles.value.forEach((b) => {
      counts[b.stateDisplay] = (counts[b.stateDisplay] || 0) + 1;
    });

    return [
      { value: readyState.value, count: appBundles.value.filter((b) => !b.needsAttention).length },
      ...Object.entries(counts)
        .filter(([value]) => value.toLowerCase() !== readyState.value.toLowerCase())
        .map(([value, count]) => ({ value, count }))
        .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value)),
    ];
  });

  /**
   * A group's state terms with `state:Ready` among them, as the ids of the app bundles they pick: a state is matched as
   * part of its name, so Ready would also be "Not Ready". The others go along, as the states asked for are any of them
   */
  const expandReady = (terms: TableViewTerm[]): TableViewTerm[] => {
    if (!terms.some(isReady)) {
      return terms;
    }

    const ids = (term: TableViewTerm) => (isReady(term) ? appBundles.value.filter((b) => !b.needsAttention) : applyQueryExpression(appBundles.value, { clauses: [{ groups: [[{ ...term, negated: false }]] }] }, fields.value))
      .map(appBundleKey);
    const asked = terms.filter((term) => !term.negated);
    const picked = Array.from(new Set(asked.flatMap(ids)));
    const kept = asked.length ? (picked.length ? picked : [NO_MATCH]).map((value) => ({
      field: APP_BUNDLE_ID.id, value, negated: false
    })) : [];

    return kept.concat(terms.filter((term) => term.negated).flatMap((term) => ids(term).map((value) => ({
      field: APP_BUNDLE_ID.id, value, negated: true
    }))));
  };

  const fields = computed<TableViewField[]>(() => [
    ...fieldsFor(LIST_HEADERS, appBundles.value, t).map((field) => (field.id === STATE.name ? { ...field, expand: expandReady } : field)),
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
        // The display names where they are known, and the names Fleet gives them, each a value the box can suggest
        value: (row) => Array.from(new Set((row as FleetDashboardAppBundle).targetClusterIds.flatMap((id) => [clusterName(id), splitClusterId(id).name]))),
      },
    },
  ]);

  /** What the filter matches on: the fields, and the ids `state:Ready` turns into */
  const matchFields = computed(() => [...fields.value, APP_BUNDLE_ID]);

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

  const parsedQuery = computed(() => expandQuery(parseQueryExpression(view.value.query, fields.value), fields.value));

  const asksForReady = computed(() => parseQueryExpression(view.value.query, fields.value).clauses
    .some((clause) => clause.groups.some((group) => group.some((term) => term.field === STATE.name && !term.negated && isReady(term)))));

  const queriesClusters = computed(() => parsedQuery.value.clauses.some((clause) => clause.groups.some((group) => group.some((term) => term.field === 'cluster'))));

  const filteredAppBundles = computed(() => applyQueryExpression(appBundles.value, parsedQuery.value, matchFields.value));

  /** The cluster a query asks for when that is all it asks, so a page with no results can say which */
  const onlyCluster = computed(() => {
    const terms = parsedQuery.value.clauses.flatMap((clause) => clause.groups.flat());

    return terms.length === 1 && terms[0].field === 'cluster' && !terms[0].negated ? terms[0].value : null;
  });

  const isPick = (field: string) => (t: TableViewQueryTerm) => !t.negated && t.field?.id === field;

  /**
   * The query's terms in the clauses and groups `parseQueryExpression` reads them into, so each clause lines up with
   * one of `parsedQuery`
   */
  const queryClauses = computed(() => {
    const clauses: TableViewQueryTerm[][][] = [];
    let groups: TableViewQueryTerm[][] = [];
    let group: TableViewQueryTerm[] = [];

    const endGroup = () => {
      if (group.length) {
        groups.push(group);
        group = [];
      }
    };

    const endClause = () => {
      endGroup();

      if (groups.length) {
        clauses.push(groups);
        groups = [];
      }
    };

    scanQuery(view.value.query, fields.value).forEach((t) => {
      if (t.kind === 'term') {
        if (t.value) {
          group.push(t);
        }
      } else if (t.text.toLowerCase() === 'or') {
        endClause();
      } else if (!isNegator(t.text)) {
        endGroup();
      }
    });

    endClause();

    return clauses;
  });

  /**
   * The query without the states it picks: a workspace's badges and counts go by it, so picking a badge keeps the
   * rest. A negated state is a filter like any other and stays
   */
  const facetQuery = computed<TableViewQuery>(() => expandQuery({
    clauses: queryClauses.value.map((groups) => ({
      groups: groups.map((group) => group
        .filter((t) => !isPick('state')(t))
        .map((t) => ({
          field: t.field?.id || null, value: t.value, negated: t.negated
        })))
    }))
  }, fields.value));

  /** The values the query box suggests where the rows can't tell it, eg Ready */
  const fieldValues = computed(() => ({ [STATE.name]: stateValues.value }));

  /** What a badge leaves of each clause: everything but the workspaces and states it picks */
  const keptClauses = computed(() => queryClauses.value.map((groups) => groups
    .map((group) => group
      .filter((t) => !isPick('workspace')(t) && !isPick('state')(t))
      .map((t) => (t.negated && !t.negate ? `not ${ t.text }` : t.text))
      .join(' '))
    .filter(Boolean)
    .join(' and ')));

  /** The clauses to join by `or`: none when one is empty, as that one lets everything through */
  const orClauses = (clauses: string[]) => (clauses.some((c) => !c) ? [] : Array.from(new Set(clauses)));

  /** Whether every clause picks just this workspace and these states */
  const picks = (workspace: string, states: string[]) => {
    const wanted = states.map((s) => s.toLowerCase()).sort().join(',');

    return !!queryClauses.value.length && queryClauses.value.every((groups) => {
      const terms = groups.flat();
      const workspaces = terms.filter(isPick('workspace')).map((t) => t.value);
      const picked = terms.filter(isPick('state')).map((t) => t.value.toLowerCase()).sort().join(',');

      return workspaces.length === 1 && workspaces[0] === workspace && picked === wanted;
    });
  };

  /**
   * A badge's query: its workspace and states in each clause that lets that workspace through. One that picks
   * another workspace is left out: it adds nothing to the count, and with this workspace swapped in it would
   */
  const badgeQuery = (workspace: string, states: string[], letsThrough: boolean[]) => {
    const own = [`workspace:${ quoteIfNeeded(workspace) }`, ...states.map((s) => `state:${ quoteIfNeeded(s) }`)].join(' ');
    const rest = orClauses(keptClauses.value.filter((_, i) => letsThrough[i]));

    return rest.length ? rest.map((clause) => `${ clause } ${ own }`).join(' or ') : own;
  };

  const clusterTerms = computed(() => parsedQuery.value.clauses
    .flatMap((clause) => clause.groups.flat())
    .filter((term) => term.field === 'cluster' && !term.negated && term.value)
    .map((term) => term.value.toLowerCase()));

  const matchesClusterTerms = (id: string) => clusterTerms.value.some((value) => clusterName(id).toLowerCase().includes(value) || splitClusterId(id).name.toLowerCase().includes(value));

  /** The clusters the app bundles that need attention are not ready on */
  const affectedClusterIds = computed(() => Array.from(new Set(appBundles.value.filter((b) => b.needsAttention).flatMap((b) => b.notReadyClusterIds))));

  const listHeaders = computed(() => {
    const ids = view.value.columns || DEFAULT_COLUMNS;
    const order = view.value.columnOrder || LIST_HEADERS.map((h) => (h.name || '').toLowerCase());
    const shown = LIST_HEADERS.filter((h) => ids.includes((h.name || '').toLowerCase()));

    return shown.sort((a, b) => order.indexOf((a.name || '').toLowerCase()) - order.indexOf((b.name || '').toLowerCase()));
  });

  /** The list of what a number counts; without names, or when they are all of them, the workspace's whole list */
  function countLink(resource: string, names: string[] | null, count: number, total: number): FleetDashboardCount {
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

    if (names && count < total) {
      to.query = { [NAME_FILTER_QUERY]: names };
    }

    return {
      count, total, to
    };
  }

  /**
   * A workspace's groups. A filter that leaves nothing needing attention opens them all: they are all there is to show.
   * One that asks for Ready opens the Ready group, which a filter otherwise leaves closed
   */
  function buckets(workspace: string, bundles: FleetDashboardAppBundle[]): FleetDashboardBucket[] {
    const groups = groupsOf(workspace, bundles);

    if (!view.value.query.trim()) {
      return groups;
    }

    const openAll = !bundles.some((b) => b.needsAttention);

    return groups.map((g) => (openAll || (g.id === 'ready' && asksForReady.value) ? { ...g, openByDefault: true } : g));
  }

  function groupsOf(workspace: string, bundles: FleetDashboardAppBundle[]): FleetDashboardBucket[] {
    switch (groupBy.value) {
    case FLEET_DASHBOARD_GROUP.ATTENTION: {
      const attention = bundles.filter((b) => b.needsAttention).sort(bySeverity);
      const ready = bundles.filter((b) => !b.needsAttention).sort(byName);

      return [
        {
          id: 'attention', label: t('fleet.dashboard.buckets.attention'), appBundles: attention, openByDefault: true
        },
        {
          id: 'ready', label: t('fleet.dashboard.buckets.ready'), color: 'success' as FleetDashboardColor, appBundles: ready, openByDefault: false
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
      .filter((c) => !clusterTerms.value.length || matchesClusterTerms(c.id))
      .map((c) => ({
        clusterId:   c.id,
        clusterName: c.nameDisplay,
        to:          c.detailLocation,
        appBundles:  waiting.filter((b) => b.notReadyClusterIds.includes(c.id)).length,
        lastSeen:    c.status?.agent?.lastSeen || '',
      }))
      .filter((n) => n.appBundles > 0)
      .sort((a, b) => (Date.parse(b.lastSeen) || 0) - (Date.parse(a.lastSeen) || 0));
  }

  const workspaceSummaries = computed<FleetDashboardWorkspace[]>(() => {
    const filtering = !!view.value.query.trim();

    return workspaces.value
      .map(({ label, value: id }) => {
        const own = appBundles.value.filter((b) => b.metadata.namespace === id);
        const shown = filtering ? filteredAppBundles.value.filter((b) => b.metadata.namespace === id) : own;
        const facet = filtering ? applyQueryExpression(own, facetQuery.value, matchFields.value) : own;
        // The workspaces a clause picks decide it for all of this one's app bundles alike
        const letsThrough = facetQuery.value.clauses.map((clause) => {
          const picked = clause.groups.map((group) => group.filter((term) => term.field === 'workspace' && !term.negated));

          return applyQueryExpression(own, { clauses: [{ groups: picked }] }, fields.value).length > 0;
        });
        const attention = facet.filter((b) => b.needsAttention);
        const inWorkspace = (clusterId: string) => clusterId.startsWith(`${ id }/`);

        const badges = FLEET_DASHBOARD_COLORS
          .map((color) => {
            const states = Array.from(new Set(facet.filter((b) => b.dashboardColor === color).map((b) => b.stateDisplay)));
            const pressed = picks(id, states);

            return {
              color,
              count: facet.filter((b) => b.dashboardColor === color).length,
              // Picked again, it gives back what it took away
              query: pressed ? orClauses(keptClauses.value).join(' or ') : badgeQuery(id, states, letsThrough),
              pressed,
            };
          })
          .filter((b) => b.count);

        const clusterTotal = countIn(FLEET.CLUSTER, id);
        const groups = clusterGroups.value.filter((g) => g.metadata.namespace === id);
        const groupTotal = Math.max(countIn(FLEET.CLUSTER_GROUP, id), groups.length);
        let clusters: FleetDashboardCount;
        let groupCount: FleetDashboardCount;

        if (attention.length) {
          const affected = Array.from(new Set(attention.flatMap((b) => b.notReadyClusterIds).filter(inWorkspace)));
          const affectedNames = affected.map((c) => splitClusterId(c).name);
          // A group lists ten of the clusters it isn't ready on: past that, any of them counts
          const affectedGroups = groups.filter((g) => {
            const nonReady = g.status?.nonReadyClusters || [];

            return nonReady.some((name) => affectedNames.includes(name)) || ((g.status?.nonReadyClusterCount || 0) > nonReady.length && affected.length > 0);
          });

          clusters = { ...countLink(FLEET.CLUSTER, affected.map(clusterName), affected.length, Math.max(clusterTotal, affected.length)), clusterIds: affected };
          groupCount = countLink(FLEET.CLUSTER_GROUP, affectedGroups.map((g) => g.metadata.name), affectedGroups.length, groupTotal);
        } else {
          // Fleet names only the clusters a group isn't ready on, so with all ready the groups can't be counted
          const on = Array.from(new Set(facet.flatMap((b) => b.targetClusterIds).filter(inWorkspace)));
          const named = on.every((c) => clusterNames.value[c]);

          clusters = { ...countLink(FLEET.CLUSTER, named ? on.map(clusterName) : null, on.length, Math.max(clusterTotal, on.length)), clusterIds: on };
          groupCount = countLink(FLEET.CLUSTER_GROUP, null, 0, groupTotal);
        }

        const onClusters = clusterTerms.value.length ? Array.from(new Set(facet.flatMap((b) => b.targetClusterIds).filter(matchesClusterTerms).map(clusterName))).sort() : null;

        return {
          id,
          label,
          total:          own.length,
          appBundles:     shown,
          needsAttention: attention.length > 0,
          badges,
          clusters,
          clusterGroups:  groupCount,
          onClusters,
          buckets:        buckets(id, shown),
          notices:        notices(id, facet),
        };
      })
      .filter((ws) => !filtering || ws.appBundles.length);
  });

  const hasAppBundles = computed(() => appBundles.value.length > 0);

  const isFiltering = computed(() => !!view.value.query.trim());

  const canCreate = computed(() => permissions.value.gitRepos || permissions.value.helmOps);

  function rememberNames(clusters: FleetDashboardCluster[]) {
    clusters.forEach((c) => {
      clusterNames.value[c.id] = c.nameDisplay;
    });
  }

  async function loadUnhealthyClusters() {
    if (!store.getters['management/schemaFor'](FLEET.CLUSTER)) {
      return;
    }

    try {
      const pagination = new FilterArgs({
        filters: PaginationParamFilter.createSingleField({
          field: 'metadata.state.name', value: 'active', equals: false
        })
      });
      const res = await store.dispatch('management/findPage', { type: FLEET.CLUSTER, opt: { transient: true, pagination } });

      unhealthyClusters.value = res?.data || [];
      rememberNames(unhealthyClusters.value);
    } catch (e) {
      // The notice and the names are extras: the page works without them
      console.warn('Fleet dashboard: could not read the clusters that are not active', e); // eslint-disable-line no-console
    }

    unhealthyRead.value = true;
    await loadClusterNames(affectedClusterIds.value);
  }

  /** Display names for these clusters, read once each */
  async function loadClusterNames(ids: string[]) {
    if (!store.getters['management/schemaFor'](FLEET.CLUSTER)) {
      return;
    }

    const missing = Array.from(new Set(ids)).filter((id) => !clusterNames.value[id] && !askedForNames.has(id));

    missing.forEach((id) => askedForNames.add(id));

    if (missing.length) {
      rememberNames(await readFleetClustersByName(store, missing));
    }
  }

  // Grouping or filtering by cluster needs every cluster's display name
  watch(() => [groupBy.value === FLEET_DASHBOARD_GROUP.CLUSTER || queriesClusters.value, appBundles.value.length], ([wanted]) => {
    if (wanted && !loading.value) {
      loadClusterNames(appBundles.value.flatMap((b) => b.targetClusterIds));
    }
  });

  // A count links to its clusters by display name, so read any affected cluster the not-active read missed
  watch(() => affectedClusterIds.value.join(','), () => {
    if (!loading.value && unhealthyRead.value) {
      loadClusterNames(affectedClusterIds.value);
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

      if (groupBy.value === FLEET_DASHBOARD_GROUP.CLUSTER || queriesClusters.value) {
        loadClusterNames(appBundles.value.flatMap((b) => b.targetClusterIds));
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

  function dismissNotice(clusterIds: string[]) {
    dismissedNotices.value = [...dismissedNotices.value, ...clusterIds];
  }

  /** The clusters list matches display names, so a count reads the ones it doesn't know before opening it */
  async function openCount(workspace: string, count: FleetDashboardCount) {
    let to = count.to;

    if (count.clusterIds && count.count < count.total) {
      await loadClusterNames(count.clusterIds);
      to = countLink(FLEET.CLUSTER, count.clusterIds.map(clusterName), count.count, count.total).to;
    }

    if (to) {
      showFleetWorkspace(store, workspace);
      router.push(to);
    }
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
    onlyCluster,
    layout,
    view,
    fields,
    fieldValues,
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
