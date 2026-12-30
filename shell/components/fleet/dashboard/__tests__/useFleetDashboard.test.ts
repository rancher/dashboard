import { defineComponent, h, nextTick } from 'vue';
import { flushPromises, mount } from '@vue/test-utils';
import { createStore, Store } from 'vuex';
import { COUNT, FLEET } from '@shell/config/types';
import { FLEET_DASHBOARD_VIEW, WORKSPACES as WORKSPACES_PREF } from '@shell/store/prefs';
import { checkPermissions, checkSchemasForFindAllHash } from '@shell/utils/auth';
import { stateDisplay, stateSort } from '@shell/plugins/dashboard-store/resource-class';
import { NO_GROUPING } from '@shell/utils/table-views/views';
import { valuesInUse } from '@shell/utils/table-views/fields';
import type { TableViewField } from '@shell/types/table-views';
import { FilterArgs, PaginationFilterField, PaginationParamFilter, PaginationParamProjectOrNamespace } from '@shell/types/store/pagination.types';
import { useFleetDashboard } from '@shell/components/fleet/dashboard/useFleetDashboard';
import type {
  FleetDashboardAppBundle, FleetDashboardCluster, FleetDashboardClusterGroup, FleetDashboardColor, FleetDashboardWorkspace
} from '@shell/components/fleet/dashboard/types';

const mockRoute = { params: { cluster: 'local' }, query: {} };
const mockRouter = { push: jest.fn() };

jest.mock('vue-router', () => ({
  ...jest.requireActual('vue-router'),
  useRoute:  () => mockRoute,
  useRouter: () => mockRouter,
}));

jest.mock('@shell/utils/auth', () => ({
  checkSchemasForFindAllHash: jest.fn(),
  checkPermissions:           jest.fn(),
}));

type Dashboard = ReturnType<typeof useFleetDashboard>;

const STATE_OF: Record<FleetDashboardColor, string> = {
  error: 'errapplied', warning: 'modified', info: 'waitapplied', success: 'active'
};

interface BundleOptions {
  workspace?: string;
  color?: FleetDashboardColor;
  state?: string;
  clusters?: string[];
  notReady?: string[];
  type?: string;
}

function appBundle(name: string, {
  workspace = 'fleet-default', color = 'success', state, clusters = [], notReady = [], type = FLEET.GIT_REPO
}: BundleOptions = {}): FleetDashboardAppBundle {
  const display = stateDisplay(state || STATE_OF[color]);

  return {
    id:                 `${ workspace }/${ name }`,
    _key:               `${ type }/${ workspace }/${ name }`,
    type,
    kind:               'GitRepo',
    nameDisplay:        name,
    namespace:          workspace,
    metadata:           { name, namespace: workspace },
    state:              state || STATE_OF[color],
    stateDisplay:       display,
    stateBackground:    `bg-${ color }`,
    stateSort:          stateSort(`text-${ color }`, display),
    stateDescription:   '',
    dashboardColor:     color,
    dashboardIcon:      'icon icon-git',
    needsAttention:     color !== 'success',
    targetClusterIds:   clusters,
    notReadyClusterIds: notReady,
    source:             {
      value: '', display: '', showLink: false
    },
    detailLocation: { name: 'app-bundle' },
    goToEdit:       jest.fn(),
  };
}

function cluster(name: string, {
  workspace = 'fleet-default', display = name, notReporting = false, lastSeen = ''
} = {}): FleetDashboardCluster {
  return {
    id:             `${ workspace }/${ name }`,
    nameDisplay:    display,
    metadata:       { name, namespace: workspace },
    isNotReporting: notReporting,
    detailLocation: { name: 'c-cluster-fleet-cluster', params: { id: name } },
    ...(lastSeen ? { status: { agent: { lastSeen } } } : {}),
  };
}

function clusterGroup(name: string, status: FleetDashboardClusterGroup['status'], workspace = 'fleet-default'): FleetDashboardClusterGroup {
  return {
    id: `${ workspace }/${ name }`, metadata: { name, namespace: workspace }, status
  };
}

interface Setup {
  appBundles?: FleetDashboardAppBundle[];
  clusterGroups?: FleetDashboardClusterGroup[];
  /** Answers to the read of the clusters that are not active */
  unhealthy?: FleetDashboardCluster[];
  /** Answers to the reads of clusters by name */
  clusters?: FleetDashboardCluster[];
  counts?: Record<string, { namespaces: Record<string, { count: number }> }>;
  prefs?: Record<string, unknown>;
  fails?: boolean;
  /** The clusters can't be read, eg without the permission */
  clustersFail?: boolean;
  permissions?: Record<string, boolean>;
}

const WORKSPACES = [{ id: 'fleet-default', nameDisplay: 'fleet-default' }, { id: 'fleet-local', nameDisplay: 'fleet-local' }];

function makeStore(setup: Setup): Store<{ all: Record<string, unknown[]>, allNamespaces: unknown[] }> {
  const all: Record<string, unknown[]> = {
    [FLEET.GIT_REPO]:      (setup.appBundles || []).filter((b) => b.type === FLEET.GIT_REPO),
    [FLEET.HELM_OP]:       (setup.appBundles || []).filter((b) => b.type === FLEET.HELM_OP),
    [FLEET.CLUSTER_GROUP]: setup.clusterGroups || [],
    [COUNT]:               [{ counts: setup.counts || {} }],
  };

  return createStore({
    state:   { all, allNamespaces: [] },
    getters: {
      'management/all':       (state) => (type: string) => state.all[type],
      'management/schemaFor': () => (type: string) => ({ id: type }),
      'prefs/get':            () => (key: string) => (key === FLEET_DASHBOARD_VIEW ? setup.prefs : undefined),
      'i18n/t':               () => (key: string) => key,
    },
    mutations: { updateWorkspace: jest.fn() },
    actions:   {
      'prefs/set':           jest.fn(),
      'management/findPage': (_ctx, { opt }: { opt: { pagination: FilterArgs } }) => {
        if (setup.clustersFail) {
          return Promise.reject(new Error('403'));
        }

        const [filter] = opt.pagination.filters;

        if (filter.fields[0].field === 'metadata.state.name') {
          return { data: setup.unhealthy || [] };
        }

        const names = filter.fields.map((f) => f.value);
        const namespace = opt.pagination.projectsOrNamespaces[0]?.fields[0]?.value;

        return { data: (setup.clusters || []).filter((c) => c.metadata.namespace === namespace && names.includes(c.metadata.name)) };
      },
    },
  });
}

async function run(setup: Setup = {}) {
  const store = makeStore(setup);
  const dispatch = jest.spyOn(store, 'dispatch');
  const commit = jest.spyOn(store, 'commit');
  let dashboard: Dashboard | undefined;

  if (setup.fails) {
    (checkSchemasForFindAllHash as jest.Mock).mockRejectedValue(new Error('500'));
  } else {
    (checkSchemasForFindAllHash as jest.Mock).mockResolvedValue({
      fleetWorkspaces: WORKSPACES,
      gitRepos:        store.state.all[FLEET.GIT_REPO],
      helmOps:         store.state.all[FLEET.HELM_OP],
      clusterGroups:   store.state.all[FLEET.CLUSTER_GROUP],
    });
  }
  (checkPermissions as jest.Mock).mockResolvedValue(setup.permissions || {
    workspaces: true, gitRepos: true, helmOps: false
  });

  mount(defineComponent({
    setup() {
      dashboard = useFleetDashboard();

      return () => h('div');
    }
  }), { global: { plugins: [store] } });

  await (dashboard as Dashboard).load();
  await flushPromises();

  return {
    dashboard: dashboard as Dashboard, store, dispatch, commit
  };
}

const workspaceOf = (dashboard: Dashboard, id = 'fleet-default') => dashboard.workspaceSummaries.value.find((ws) => ws.id === id) as FleetDashboardWorkspace;

const bucketsOf = (dashboard: Dashboard, id = 'fleet-default') => workspaceOf(dashboard, id).buckets.map((b) => ({
  id: b.id, label: b.label, appBundles: b.appBundles.map((a) => a.nameDisplay), openByDefault: b.openByDefault
}));

const groupBy = async(dashboard: Dashboard, value: string | null) => {
  dashboard.updateView({ ...dashboard.view.value, groupBy: value });
  await flushPromises();
};

const query = async(dashboard: Dashboard, value: string) => {
  dashboard.setQuery(value);
  await flushPromises();
};

/** The reads of clusters by name, as `namespace: names` */
const nameReads = (dispatch: jest.SpyInstance) => dispatch.mock.calls
  .filter(([action, payload]) => action === 'management/findPage' && payload.opt.pagination.filters[0].fields[0].field === 'metadata.name')
  .map(([, payload]) => `${ payload.opt.pagination.projectsOrNamespaces[0].fields[0].value }: ${ payload.opt.pagination.filters[0].fields.map((f: PaginationFilterField) => f.value).join(',') }`);

describe('composable: useFleetDashboard', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('loading', () => {
    it('should read the workspaces and the app bundles, then stop loading', async() => {
      const { dashboard } = await run({ appBundles: [appBundle('a')] });

      expect(dashboard.loading.value).toBe(false);
      expect(dashboard.fetchError.value).toBe(false);
      expect(dashboard.workspaces.value).toStrictEqual([{ label: 'fleet-default', value: 'fleet-default' }, { label: 'fleet-local', value: 'fleet-local' }]);
      expect(dashboard.hasAppBundles.value).toBe(true);
    });

    it('should say the read failed, and read nothing more', async() => {
      const { dashboard, dispatch } = await run({ fails: true });

      expect(dashboard.fetchError.value).toBe(true);
      expect(dashboard.loading.value).toBe(false);
      expect(dashboard.hasAppBundles.value).toBe(false);
      expect(dispatch).not.toHaveBeenCalledWith('management/findPage', expect.anything());
    });

    it('should ask for the clusters that are not active, for the notices', async() => {
      const { dispatch } = await run();

      expect(dispatch).toHaveBeenCalledWith('management/findPage', {
        type: FLEET.CLUSTER,
        opt:  {
          transient:  true,
          pagination: new FilterArgs({
            filters: PaginationParamFilter.createSingleField({
              field: 'metadata.state.name', value: 'active', equals: false
            }),
            projectsOrNamespaces: [],
          }),
        },
      });
    });

    it.each([
      ['a GitRepo', {
        workspaces: true, gitRepos: true, helmOps: false
      }, true],
      ['a HelmOp', {
        workspaces: false, gitRepos: false, helmOps: true
      }, true],
      ['neither', {
        workspaces: true, gitRepos: false, helmOps: false
      }, false],
    ])('should let the user create when they can edit %s', async(_, permissions, canCreate) => {
      const { dashboard } = await run({ permissions });

      expect(dashboard.canCreate.value).toBe(canCreate);
      expect(dashboard.permissions.value).toStrictEqual(permissions);
    });
  });

  describe('grouped by attention, as it comes', () => {
    it('should put the app bundles that need attention first, worst first and open, and the ready ones after, closed', async() => {
      const { dashboard } = await run({
        appBundles: [
          appBundle('ready-b'),
          appBundle('modified', { color: 'warning' }),
          appBundle('ready-a'),
          appBundle('failed', { color: 'error' }),
        ]
      });

      expect(dashboard.groupBy.value).toBe('attention');
      expect(bucketsOf(dashboard)).toStrictEqual([
        {
          id: 'attention', label: 'fleet.dashboard.buckets.attention', appBundles: ['failed', 'modified'], openByDefault: true
        },
        {
          id: 'ready', label: 'fleet.dashboard.buckets.ready', appBundles: ['ready-a', 'ready-b'], openByDefault: false
        },
      ]);
    });

    it.each([
      ['all ready', [appBundle('a'), appBundle('b')], ['ready']],
      ['all needing attention', [appBundle('a', { color: 'info' })], ['attention']],
      ['none', [], []],
    ])('should leave out an empty group when %s', async(_, appBundles, ids) => {
      const { dashboard } = await run({ appBundles });

      expect(workspaceOf(dashboard).buckets.map((b) => b.id)).toStrictEqual(ids);
    });

    it('should open the ready ones when a filter leaves nothing else', async() => {
      const { dashboard } = await run({ appBundles: [appBundle('failed', { color: 'error' }), appBundle('web')] });

      await query(dashboard, 'name:web');

      expect(bucketsOf(dashboard)).toStrictEqual([{
        id: 'ready', label: 'fleet.dashboard.buckets.ready', appBundles: ['web'], openByDefault: true
      }]);
    });
  });

  describe('a filter that leaves only ready ones, in the other groupings', () => {
    it.each([
      ['state', 'state-Active'],
      ['cluster', 'cluster-fleet-default/c-2'],
    ])('should open the ready ones, grouped by %s, when a filter leaves nothing else', async(grouping, id) => {
      const { dashboard } = await run({
        appBundles: [appBundle('failed', {
          color: 'error', clusters: ['fleet-default/c-1'], notReady: ['fleet-default/c-1']
        }), appBundle('web', { clusters: ['fleet-default/c-2'] })]
      });

      await groupBy(dashboard, grouping);

      expect(bucketsOf(dashboard).find((b) => b.id === id)?.openByDefault).toBe(false);

      await query(dashboard, 'name:web');

      expect(bucketsOf(dashboard).map((b) => [b.id, b.openByDefault])).toStrictEqual([[id, true]]);
    });
  });

  describe('badges', () => {
    it('should count the app bundles of each colour, worst first, each with the query that shows them', async() => {
      const { dashboard } = await run({
        appBundles: [
          appBundle('ok'),
          appBundle('modified', { color: 'warning' }),
          appBundle('not-ready', { color: 'warning', state: 'notready' }),
          appBundle('failed', { color: 'error' }),
          appBundle('elsewhere', { workspace: 'fleet-local', color: 'info' }),
        ]
      });

      expect(workspaceOf(dashboard).badges).toStrictEqual([
        {
          color: 'error', count: 1, query: 'workspace:fleet-default state:"Err Applied"', pressed: false
        },
        {
          color: 'warning', count: 2, query: 'workspace:fleet-default state:Modified state:"Not Ready"', pressed: false
        },
        {
          color: 'success', count: 1, query: 'workspace:fleet-default state:Active', pressed: false
        },
      ]);
    });

    it('should count only what a filter lets through', async() => {
      const { dashboard } = await run({ appBundles: [appBundle('ok'), appBundle('failed', { color: 'error' })] });

      await query(dashboard, 'name:ok');

      expect(workspaceOf(dashboard).badges).toStrictEqual([{
        color: 'success', count: 1, query: 'name:ok workspace:fleet-default state:Active', pressed: false
      }]);
    });

    it('should keep the rest of the query when a badge is picked, and give it back when picked again', async() => {
      const { dashboard } = await run({
        appBundles: [
          appBundle('test-a', { color: 'info' }),
          appBundle('test-b', { color: 'info', state: 'waitingfordependency' }),
          appBundle('other', { color: 'info' }),
        ]
      });
      const info = () => workspaceOf(dashboard).badges.find((b) => b.color === 'info');

      await query(dashboard, 'name:test');
      expect(info()).toStrictEqual({
        color: 'info', count: 2, query: 'name:test workspace:fleet-default state:"Wait Applied" state:"Waiting for Dependency"', pressed: false
      });

      await query(dashboard, info()?.query || '');
      expect(workspaceOf(dashboard).appBundles.map((b) => b.nameDisplay).sort()).toStrictEqual(['test-a', 'test-b']);
      expect(info()).toStrictEqual({
        color: 'info', count: 2, query: 'name:test', pressed: true
      });

      await query(dashboard, info()?.query || '');
      expect(dashboard.view.value.query).toBe('name:test');
    });

    it.each([
      ['at the start', 'state:Active and name:web', 'name:web workspace:fleet-default state:Active', ['web', 'web-shop']],
      ['between two others', 'name:web and state:Active and name:shop', 'name:web and name:shop workspace:fleet-default state:Active', ['web-shop']],
      ['as the workspace', 'name:web and workspace:fleet-default and name:shop', 'name:web and name:shop workspace:fleet-default state:Active', ['web-shop']],
    ])('should keep each `and` that joins what is left when it takes a term out %s', async(_, text, expected, cards) => {
      const { dashboard } = await run({ appBundles: [appBundle('web-shop'), appBundle('web'), appBundle('failed', { color: 'error' })] });

      await query(dashboard, text);

      const badges = workspaceOf(dashboard).badges;

      expect(badges.map((b) => b.query)).toContain(expected);

      await query(dashboard, expected);
      expect(workspaceOf(dashboard).appBundles.map((b) => b.nameDisplay).sort()).toStrictEqual(cards);
      expect(badges[0].count).toBe(cards.length);
      expect(workspaceOf(dashboard).badges[0].pressed).toBe(true);

      await query(dashboard, workspaceOf(dashboard).badges[0].query);
      expect(dashboard.view.value.query).toBe(expected.replace(' workspace:fleet-default state:Active', ''));
    });

    it('should put its workspace and states in every clause of an `or`, showing what it counts', async() => {
      const { dashboard } = await run({
        appBundles: [
          appBundle('shop-a', { color: 'error' }),
          appBundle('shop-b', { color: 'info' }),
          appBundle('test-a', { color: 'warning' }),
          appBundle('other', { color: 'error' }),
        ]
      });
      const badge = (color: string) => workspaceOf(dashboard).badges.find((b) => b.color === color);

      await query(dashboard, 'name:shop or name:test');
      expect(badge('error')).toStrictEqual({
        color: 'error', count: 1, query: 'name:shop workspace:fleet-default state:"Err Applied" or name:test workspace:fleet-default state:"Err Applied"', pressed: false
      });

      await query(dashboard, badge('error')?.query || '');
      expect(workspaceOf(dashboard).appBundles.map((b) => b.nameDisplay)).toStrictEqual(['shop-a']);
      expect(badge('error')?.pressed).toBe(true);

      await query(dashboard, badge('error')?.query || '');
      expect(dashboard.view.value.query).toBe('name:shop or name:test');
    });

    it('should leave out a clause that picks another workspace', async() => {
      const { dashboard } = await run({
        appBundles: [
          appBundle('shop-a', { color: 'error' }),
          appBundle('other', { color: 'error' }),
          appBundle('local-app', { workspace: 'fleet-local', color: 'error' }),
        ]
      });
      const badge = (id?: string) => workspaceOf(dashboard, id).badges.find((b) => b.color === 'error');

      await query(dashboard, 'workspace:fleet-local or name:shop');
      expect(badge()).toStrictEqual({
        color: 'error', count: 1, query: 'name:shop workspace:fleet-default state:"Err Applied"', pressed: false
      });
      // There the first clause lets everything through
      expect(badge('fleet-local')?.query).toBe('workspace:fleet-local state:"Err Applied"');

      await query(dashboard, badge()?.query || '');
      expect(workspaceOf(dashboard).appBundles.map((b) => b.nameDisplay)).toStrictEqual(['shop-a']);
      expect(badge()).toStrictEqual({
        color: 'error', count: 1, query: 'name:shop', pressed: true
      });
    });

    it('should keep a clause that finds nothing in its workspace, so picking the badge again gives it back', async() => {
      const { dashboard } = await run({
        appBundles: [
          appBundle('shop-a', { color: 'error' }),
          appBundle('zz-local', { workspace: 'fleet-local', color: 'error' }),
        ]
      });
      const badge = () => workspaceOf(dashboard).badges.find((b) => b.color === 'error');

      await query(dashboard, 'name:shop or name:zz');
      expect(badge()).toStrictEqual({
        color: 'error', count: 1, query: 'name:shop workspace:fleet-default state:"Err Applied" or name:zz workspace:fleet-default state:"Err Applied"', pressed: false
      });

      await query(dashboard, badge()?.query || '');
      expect(workspaceOf(dashboard).appBundles.map((b) => b.nameDisplay)).toStrictEqual(['shop-a']);
      expect(badge()?.pressed).toBe(true);

      await query(dashboard, badge()?.query || '');
      expect(dashboard.view.value.query).toBe('name:shop or name:zz');
    });

    it('should keep a clause that leaves out its own workspace, and give it back when picked again', async() => {
      const { dashboard } = await run({
        appBundles: [
          appBundle('shop-a', { color: 'error' }),
          appBundle('other', { color: 'error' }),
          appBundle('local-app', { workspace: 'fleet-local', color: 'error' }),
        ]
      });
      const badge = () => workspaceOf(dashboard).badges.find((b) => b.color === 'error');

      await query(dashboard, '-workspace:fleet-default or name:shop');
      expect(badge()).toStrictEqual({
        color: 'error', count: 1, query: '-workspace:fleet-default workspace:fleet-default state:"Err Applied" or name:shop workspace:fleet-default state:"Err Applied"', pressed: false
      });

      await query(dashboard, badge()?.query || '');
      expect(workspaceOf(dashboard).appBundles.map((b) => b.nameDisplay)).toStrictEqual(['shop-a']);
      expect(badge()?.pressed).toBe(true);

      await query(dashboard, badge()?.query || '');
      expect(dashboard.view.value.query).toBe('-workspace:fleet-default or name:shop');
    });

    it.each(['name:shop or', 'or name:shop'])('should read `%s` as the filter does, with no clause either side of the `or`', async(text) => {
      const { dashboard } = await run({ appBundles: [appBundle('shop-a', { color: 'error' }), appBundle('other', { color: 'error' })] });

      await query(dashboard, text);

      expect(workspaceOf(dashboard).badges.map((b) => `${ b.count } ${ b.query }`)).toStrictEqual(['1 name:shop workspace:fleet-default state:"Err Applied"']);
    });

    it('should count a negated state as a filter, so no badge shows what it leaves out', async() => {
      const { dashboard } = await run({ appBundles: [appBundle('ok-1'), appBundle('ok-2'), appBundle('failed', { color: 'error' })] });

      await query(dashboard, 'not state:Active');

      const badges = workspaceOf(dashboard).badges;

      expect(badges.map((b) => `${ b.color }:${ b.count }`)).toStrictEqual(['error:1']);

      await query(dashboard, badges[0].query);
      expect(dashboard.view.value.query).toBe('not state:Active workspace:fleet-default state:"Err Applied"');
      expect(workspaceOf(dashboard).appBundles.map((b) => b.nameDisplay)).toStrictEqual(['failed']);
      expect(workspaceOf(dashboard).badges[0].pressed).toBe(true);
    });

    it('should keep every badge and its counts when one is picked, marking that one pressed', async() => {
      const { dashboard } = await run({
        counts:     { [FLEET.CLUSTER]: { namespaces: { 'fleet-default': { count: 3 } } } },
        appBundles: [
          appBundle('ok', { clusters: ['fleet-default/c-3'] }),
          appBundle('failed', {
            color: 'error', clusters: ['fleet-default/c-1'], notReady: ['fleet-default/c-1']
          }),
          appBundle('waiting', {
            color: 'info', clusters: ['fleet-default/c-2'], notReady: ['fleet-default/c-2']
          }),
        ]
      });

      await query(dashboard, 'workspace:fleet-default state:"Err Applied"');

      const ws = workspaceOf(dashboard);

      expect(ws.badges.map((b) => ({
        color: b.color, count: b.count, pressed: b.pressed
      }))).toStrictEqual([
        {
          color: 'error', count: 1, pressed: true
        },
        {
          color: 'info', count: 1, pressed: false
        },
        {
          color: 'success', count: 1, pressed: false
        },
      ]);
      expect(ws.clusters.count).toBe(2);
      expect(ws.appBundles.map((b) => b.nameDisplay)).toStrictEqual(['failed']);
    });
  });

  describe('the clusters count', () => {
    const counts = { [FLEET.CLUSTER]: { namespaces: { 'fleet-default': { count: 3 } } } };
    const list = (query?: Record<string, string[]>) => ({
      name:   'c-cluster-product-resource',
      params: {
        cluster: 'local', product: 'fleet', resource: FLEET.CLUSTER
      },
      ...(query ? { query } : {}),
    });

    it('should count the clusters the app bundles needing attention are not ready on, linking to them by display name', async() => {
      const { dashboard } = await run({
        counts,
        unhealthy:  [cluster('c-1', { display: 'prod-1' })],
        appBundles: [
          appBundle('failed', {
            color: 'error', clusters: ['fleet-default/c-1', 'fleet-default/c-2'], notReady: ['fleet-default/c-1']
          }),
          appBundle('ok', { clusters: ['fleet-default/c-3'] }),
        ],
      });

      expect(workspaceOf(dashboard).clusters).toStrictEqual({
        count: 1, total: 3, to: list({ nameFilter: ['prod-1'] }), clusterIds: ['fleet-default/c-1']
      });
    });

    it('should read the display name of an affected cluster the not-active read missed, and link to it by that', async() => {
      const { dashboard, dispatch } = await run({
        counts,
        clusters:   [cluster('c-1', { display: 'edge-1' })],
        appBundles: [appBundle('failed', {
          color: 'error', clusters: ['fleet-default/c-1'], notReady: ['fleet-default/c-1']
        })],
      });

      expect(nameReads(dispatch)).toStrictEqual(['fleet-default: c-1']);
      expect(workspaceOf(dashboard).clusters.to).toStrictEqual(list({ nameFilter: ['edge-1'] }));
    });

    it('should name a cluster by its Fleet name when its display name can\'t be read', async() => {
      const { dashboard } = await run({
        counts,
        appBundles: [appBundle('failed', {
          color: 'error', clusters: ['fleet-default/c-1'], notReady: ['fleet-default/c-1']
        })],
      });

      expect(workspaceOf(dashboard).clusters.to).toStrictEqual(list({ nameFilter: ['c-1'] }));
    });

    it('should read no names while all is ready, linking to the workspace\'s list until they are known', async() => {
      const { dashboard, dispatch } = await run({ counts, appBundles: [appBundle('ok', { clusters: ['fleet-default/c-1', 'fleet-default/c-2'] })] });

      expect(nameReads(dispatch)).toStrictEqual([]);
      expect(workspaceOf(dashboard).clusters).toStrictEqual({
        count: 2, total: 3, to: list(), clusterIds: ['fleet-default/c-1', 'fleet-default/c-2']
      });
    });

    it('should open the clusters a count stands for, reading their display names first', async() => {
      const { dashboard, dispatch } = await run({
        counts,
        clusters:   [cluster('c-1', { display: 'prod-1' }), cluster('c-2', { display: 'prod-2' })],
        appBundles: [appBundle('ok', { clusters: ['fleet-default/c-1', 'fleet-default/c-2'] })],
      });

      await dashboard.openCount('fleet-default', workspaceOf(dashboard).clusters);

      expect(nameReads(dispatch)).toStrictEqual(['fleet-default: c-1,c-2']);
      expect(mockRouter.push).toHaveBeenCalledWith(list({ nameFilter: ['prod-1', 'prod-2'] }));
      expect(workspaceOf(dashboard).clusters.to).toStrictEqual(list({ nameFilter: ['prod-1', 'prod-2'] }));
    });

    it('should link to the whole list when every cluster counts', async() => {
      const { dashboard } = await run({
        counts:     { [FLEET.CLUSTER]: { namespaces: { 'fleet-default': { count: 2 } } } },
        appBundles: [appBundle('a', { clusters: ['fleet-default/c-1'] }), appBundle('b', { clusters: ['fleet-default/c-1', 'fleet-default/c-2'] })],
      });

      expect(workspaceOf(dashboard).clusters).toStrictEqual({
        count: 2, total: 2, to: list(), clusterIds: ['fleet-default/c-1', 'fleet-default/c-2']
      });
    });

    it('should leave out clusters of other workspaces', async() => {
      const { dashboard } = await run({ appBundles: [appBundle('a', { clusters: ['fleet-default/c-1', 'other/c-9'] })] });

      expect(workspaceOf(dashboard).clusters).toStrictEqual({
        count: 1, total: 1, to: list(), clusterIds: ['fleet-default/c-1']
      });
    });

    it('should link nowhere when there are none', async() => {
      const { dashboard } = await run({ counts, appBundles: [appBundle('a')] });

      expect(workspaceOf(dashboard).clusters).toStrictEqual({
        count: 0, total: 3, to: null, clusterIds: []
      });
    });
  });

  describe('the cluster groups count', () => {
    const groupsList = (nameFilter: string[]) => ({
      name:   'c-cluster-product-resource',
      params: {
        cluster: 'local', product: 'fleet', resource: FLEET.CLUSTER_GROUP
      },
      query: { nameFilter },
    });

    it('should count the groups holding a cluster an app bundle is not ready on, from the ten each lists', async() => {
      const { dashboard } = await run({
        appBundles: [appBundle('failed', {
          color: 'error', clusters: ['fleet-default/c-1'], notReady: ['fleet-default/c-1']
        })],
        clusterGroups: [
          clusterGroup('holds-it', {
            clusterCount: 2, nonReadyClusterCount: 1, nonReadyClusters: ['c-1']
          }),
          clusterGroup('others', {
            clusterCount: 2, nonReadyClusterCount: 1, nonReadyClusters: ['c-9']
          }),
          clusterGroup('elsewhere', {
            clusterCount: 1, nonReadyClusterCount: 1, nonReadyClusters: ['c-1']
          }, 'fleet-local'),
        ],
      });

      expect(workspaceOf(dashboard).clusterGroups).toStrictEqual({
        count: 1, total: 2, to: groupsList(['holds-it'])
      });
    });

    it('should count a group whose list was cut short, as the cluster may be past the ten it names', async() => {
      const ten = Array.from({ length: 10 }, (_, i) => `other-${ i }`);
      const { dashboard } = await run({
        appBundles: [appBundle('failed', {
          color: 'error', clusters: ['fleet-default/c-1'], notReady: ['fleet-default/c-1']
        })],
        clusterGroups: [
          clusterGroup('big', {
            clusterCount: 20, nonReadyClusterCount: 12, nonReadyClusters: ten
          }),
          clusterGroup('complete', {
            clusterCount: 20, nonReadyClusterCount: 10, nonReadyClusters: ten
          }),
        ],
      });

      expect(workspaceOf(dashboard).clusterGroups).toStrictEqual({
        count: 1, total: 2, to: groupsList(['big'])
      });
    });

    it('should count no groups when nothing needs attention, as Fleet names only the clusters a group isn\'t ready on', async() => {
      const { dashboard } = await run({
        counts:        { [FLEET.CLUSTER_GROUP]: { namespaces: { 'fleet-default': { count: 3 } } } },
        appBundles:    [appBundle('ok', { clusters: ['fleet-default/c-1'] })],
        clusterGroups: [clusterGroup('used', { clusterCount: 1 }), clusterGroup('empty', { clusterCount: 0 })],
      });

      expect(workspaceOf(dashboard).clusterGroups).toStrictEqual({
        count: 0, total: 3, to: null
      });
    });
  });

  describe('the query', () => {
    it('should leave out a workspace it finds nothing in', async() => {
      const { dashboard } = await run({ appBundles: [appBundle('web'), appBundle('local-app', { workspace: 'fleet-local' })] });

      expect(dashboard.workspaceSummaries.value.map((ws) => ws.id)).toStrictEqual(['fleet-default', 'fleet-local']);

      await query(dashboard, 'name:local-app');

      expect(dashboard.isFiltering.value).toBe(true);
      expect(dashboard.workspaceSummaries.value.map((ws) => ({
        id: ws.id, total: ws.total, shown: ws.appBundles.length
      }))).toStrictEqual([{
        id: 'fleet-local', total: 1, shown: 1
      }]);
    });

    it('should keep a workspace with no app bundles while nothing is filtered', async() => {
      const { dashboard } = await run({ appBundles: [appBundle('web')] });

      expect(workspaceOf(dashboard, 'fleet-local')).toStrictEqual(expect.objectContaining({
        total: 0, appBundles: [], needsAttention: false, badges: [], buckets: []
      }));
    });

    it('should filter by workspace, as the badges do', async() => {
      const { dashboard } = await run({ appBundles: [appBundle('web'), appBundle('local-app', { workspace: 'fleet-local' })] });

      await query(dashboard, 'workspace:fleet-default state:Active');

      expect(dashboard.workspaceSummaries.value.map((ws) => ws.id)).toStrictEqual(['fleet-default']);
    });

    it.each([
      ['its display name', 'cluster:prod', ['on-prod']],
      ['the name Fleet gives it', 'cluster:c-2', ['on-staging']],
    ])('should match a cluster by %s', async(_, text, expected) => {
      const { dashboard, dispatch } = await run({
        clusters:   [cluster('c-1', { display: 'prod-1' }), cluster('c-2', { display: 'staging' })],
        appBundles: [appBundle('on-prod', { clusters: ['fleet-default/c-1'] }), appBundle('on-staging', { clusters: ['fleet-default/c-2'] })],
      });

      expect(nameReads(dispatch)).toStrictEqual([]);

      await query(dashboard, text);

      expect(nameReads(dispatch)).toStrictEqual(['fleet-default: c-1,c-2']);
      expect(workspaceOf(dashboard).appBundles.map((b) => b.nameDisplay)).toStrictEqual(expected);
    });

    it('should name the clusters a cluster filter matches, and nothing without one', async() => {
      const { dashboard } = await run({
        clusters:   [cluster('c-1', { display: 'prod-1' }), cluster('c-2', { display: 'prod-2' }), cluster('c-3', { display: 'staging' })],
        appBundles: [appBundle('wide', { clusters: ['fleet-default/c-1', 'fleet-default/c-2', 'fleet-default/c-3'] })],
      });

      expect(workspaceOf(dashboard).onClusters).toBeNull();

      await query(dashboard, 'cluster:prod');

      expect(workspaceOf(dashboard).onClusters).toStrictEqual(['prod-1', 'prod-2']);
    });

    it('should suggest each cluster on its own, by both its names', async() => {
      const { dashboard } = await run({
        clusters:   [cluster('c-1', { display: 'prod-1' }), cluster('c-2', { display: 'staging' })],
        appBundles: [appBundle('wide', { clusters: ['fleet-default/c-1', 'fleet-default/c-2'] }), appBundle('narrow', { clusters: ['fleet-default/c-1'] })],
      });

      await query(dashboard, 'cluster:prod');

      const field = dashboard.fields.value.find((f) => f.id === 'cluster');

      expect(valuesInUse(dashboard.appBundles.value, field as TableViewField)).toStrictEqual([
        { value: 'c-1', count: 2 }, { value: 'prod-1', count: 2 }, { value: 'c-2', count: 1 }, { value: 'staging', count: 1 },
      ]);
    });

    it.each([
      ['', null],
      ['cluster:prod-eu', 'prod-eu'],
      ['-cluster:prod-eu', null],
      ['cluster:prod-eu state:Active', null],
      ['cluster:prod-eu or cluster:staging', null],
    ])('should know the one cluster the query %p asks for', async(text, expected) => {
      const { dashboard } = await run({ appBundles: [appBundle('web')] });

      await query(dashboard, text);

      expect(dashboard.onlyCluster.value).toBe(expected);
    });

    it('should not ask for the cluster names again', async() => {
      const { dashboard, dispatch } = await run({
        clusters:   [cluster('c-1', { display: 'prod-1' })],
        appBundles: [appBundle('on-prod', { clusters: ['fleet-default/c-1'] })],
      });

      await query(dashboard, 'cluster:prod');
      await query(dashboard, 'cluster:prod-1');

      expect(nameReads(dispatch)).toStrictEqual(['fleet-default: c-1']);
    });
  });

  describe('the Ready state', () => {
    // The word as the tests' i18n gives it: the key
    const READY = 'fleet.dashboard.buckets.ready';
    const notReady = { ...appBundle('stuck', { color: 'warning', state: 'notready' }), stateDisplay: `Not ${ READY }` };
    const appBundles = [
      appBundle('web'),
      // States Fleet names after the word itself, ready and not
      { ...appBundle('shop', { state: 'ready' }), stateDisplay: READY },
      notReady,
      appBundle('edited', { color: 'warning' }),
    ];
    const shown = (dashboard: Dashboard) => dashboard.workspaceSummaries.value.flatMap((ws) => ws.appBundles.map((b) => b.nameDisplay)).sort();

    it('should offer Ready first in the filter box, counting the ready app bundles, then each other state by its count', async() => {
      const { dashboard } = await run({ appBundles });

      expect(dashboard.fieldValues.value).toStrictEqual({
        state: [
          { value: READY, count: 2 },
          { value: 'Active', count: 1 },
          { value: 'Modified', count: 1 },
          { value: `Not ${ READY }`, count: 1 },
        ]
      });
    });

    it.each([
      ['the ready ones, whatever Fleet calls their state, and not the one Not Ready', `state:${ READY }`, ['shop', 'web']],
      ['any of them with another state', `state:${ READY } state:Modified`, ['edited', 'shop', 'web']],
      ['the rest when left out', `-state:${ READY }`, ['edited', 'stuck']],
      ['what it lets through of another field', `state:${ READY } name:s`, ['shop']],
      ['a state that is not the whole word as part of a name, as before', 'state:buckets', ['shop', 'stuck']],
    ])('should show %s', async(_, text, expected) => {
      const { dashboard } = await run({ appBundles });

      await query(dashboard, text);

      expect(shown(dashboard)).toStrictEqual(expected);
    });

    it.each([
      [`state:${ READY } or state:Modified`, true],
      ['state:Modified or name:web', false],
      [`-state:${ READY } or name:web`, false],
    ])('should open the Ready group under %p only when the filter asks for Ready', async(text, open) => {
      const { dashboard } = await run({ appBundles });

      await query(dashboard, text);

      expect(workspaceOf(dashboard).buckets.map((b) => [b.id, b.openByDefault])).toStrictEqual([['attention', true], ['ready', open]]);
    });

    it('should tell a GitRepo and a HelmOp of the same name apart', async() => {
      const { dashboard } = await run({
        appBundles:  [appBundle('shop'), appBundle('shop', { color: 'error', type: FLEET.HELM_OP })],
        permissions: {
          workspaces: true, gitRepos: true, helmOps: true
        },
      });

      await query(dashboard, `state:${ READY }`);

      expect(workspaceOf(dashboard).appBundles.map((b) => b.type)).toStrictEqual([FLEET.GIT_REPO]);
    });

    it('should show nothing when nothing is ready', async() => {
      const { dashboard } = await run({ appBundles: [notReady, appBundle('edited', { color: 'warning' })] });

      await query(dashboard, `state:${ READY }`);

      expect(shown(dashboard)).toStrictEqual([]);
    });

    it('should count no ready badge when Ready is left out', async() => {
      const { dashboard } = await run({ appBundles });

      await query(dashboard, `-state:${ READY }`);

      expect(workspaceOf(dashboard).badges.map((b) => [b.color, b.count])).toStrictEqual([['warning', 2]]);
    });
  });

  describe('grouped by state', () => {
    it('should give each state a group, worst first, open when it needs attention', async() => {
      const { dashboard } = await run({
        appBundles: [
          appBundle('ok-b'),
          appBundle('ok-a'),
          appBundle('modified', { color: 'warning' }),
          appBundle('failed', { color: 'error' }),
        ]
      });

      await groupBy(dashboard, 'state');

      expect(workspaceOf(dashboard).buckets.map((b) => ({
        id: b.id, label: b.label, color: b.color, appBundles: b.appBundles.map((a) => a.nameDisplay), openByDefault: b.openByDefault
      }))).toStrictEqual([
        {
          id: 'state-Err Applied', label: 'Err Applied', color: 'error', appBundles: ['failed'], openByDefault: true
        },
        {
          id: 'state-Modified', label: 'Modified', color: 'warning', appBundles: ['modified'], openByDefault: true
        },
        {
          id: 'state-Active', label: 'Active', color: 'success', appBundles: ['ok-a', 'ok-b'], openByDefault: false
        },
      ]);
    });
  });

  describe('grouped by cluster', () => {
    const appBundles = [
      appBundle('failed', {
        color: 'error', clusters: ['fleet-default/c-1', 'fleet-default/c-2'], notReady: ['fleet-default/c-2']
      }),
      appBundle('ok', { clusters: ['fleet-default/c-1', 'other/c-9'] }),
      appBundle('nowhere'),
    ];
    const clusters = [cluster('c-1', { display: 'prod' }), cluster('c-2', { display: 'beta' }), cluster('c-9', { workspace: 'other', display: 'remote' })];

    it('should ask for the names of the clusters the app bundles are on, each workspace apart', async() => {
      const { dashboard, dispatch } = await run({ appBundles, clusters });

      await groupBy(dashboard, 'cluster');

      // The affected cluster is read on loading, the others once grouped
      expect(nameReads(dispatch)).toStrictEqual(['fleet-default: c-2', 'fleet-default: c-1', 'other: c-9']);
      expect(dispatch).toHaveBeenCalledWith('management/findPage', {
        type: FLEET.CLUSTER,
        opt:  {
          transient:  true,
          pagination: new FilterArgs({
            filters:              PaginationParamFilter.createMultipleFields([new PaginationFilterField({ field: 'metadata.name', value: 'c-9' })]),
            projectsOrNamespaces: [new PaginationParamProjectOrNamespace({ projectOrNamespace: ['other'] })],
          }),
        },
      });
    });

    it('should ask for the names in batches of 50', async() => {
      const many = Array.from({ length: 51 }, (_, i) => `fleet-default/c-${ i }`);
      const { dashboard, dispatch } = await run({ appBundles: [appBundle('wide', { clusters: many })] });

      await groupBy(dashboard, 'cluster');

      expect(nameReads(dispatch).map((read) => read.split(',').length)).toStrictEqual([50, 1]);
    });

    it('should give each cluster a group by its name, its workspace\'s own unprefixed, and the app bundles on none last', async() => {
      const { dashboard } = await run({ appBundles, clusters });

      await groupBy(dashboard, 'cluster');

      expect(bucketsOf(dashboard)).toStrictEqual([
        {
          id: 'cluster-fleet-default/c-2', label: 'beta', appBundles: ['failed'], openByDefault: true
        },
        {
          id: 'cluster-other/c-9', label: 'other/remote', appBundles: ['ok'], openByDefault: false
        },
        {
          id: 'cluster-fleet-default/c-1', label: 'prod', appBundles: ['failed', 'ok'], openByDefault: false
        },
        {
          id: 'cluster-none', label: 'fleet.dashboard.buckets.noCluster', appBundles: ['nowhere'], openByDefault: false
        },
      ]);
    });

    it('should ask for the names on loading when the saved view groups by cluster', async() => {
      const { dispatch } = await run({
        appBundles, clusters, prefs: { groupBy: 'cluster' }
      });

      expect(nameReads(dispatch)).toStrictEqual(['fleet-default: c-1,c-2', 'other: c-9']);
    });
  });

  describe('not grouped', () => {
    it('should give one unlabelled group, worst first, open', async() => {
      const { dashboard } = await run({ appBundles: [appBundle('ok'), appBundle('failed', { color: 'error' })] });

      await groupBy(dashboard, NO_GROUPING);

      expect(dashboard.groupBy.value).toBeNull();
      expect(bucketsOf(dashboard)).toStrictEqual([{
        id: 'all', label: null, appBundles: ['failed', 'ok'], openByDefault: true
      }]);
      expect(bucketsOf(dashboard, 'fleet-local')).toStrictEqual([]);
    });
  });

  describe('notices', () => {
    const silent = cluster('c-1', {
      display: 'prod-1', notReporting: true, lastSeen: '2026-12-22T10:00:00Z'
    });
    const waiting = appBundle('waiting', {
      color: 'info', clusters: ['fleet-default/c-1'], notReady: ['fleet-default/c-1']
    });

    it('should tell of a cluster that stopped reporting while app bundles wait on it', async() => {
      const { dashboard } = await run({
        unhealthy:  [silent, cluster('c-2', { notReporting: false })],
        appBundles: [waiting, appBundle('other', { color: 'error', notReady: ['fleet-default/c-2'] })],
      });

      expect(workspaceOf(dashboard).notices).toStrictEqual([{
        clusterId: 'fleet-default/c-1', clusterName: 'prod-1', to: silent.detailLocation, appBundles: 1, lastSeen: '2026-12-22T10:00:00Z', query: 'workspace:fleet-default notreadyon:prod-1'
      }]);
    });

    it('should filter by its count to the app bundles it counts, not the others on the cluster', async() => {
      const { dashboard } = await run({
        unhealthy:  [silent],
        appBundles: [
          waiting,
          appBundle('failing-elsewhere', {
            color: 'error', clusters: ['fleet-default/c-1', 'fleet-default/c-2'], notReady: ['fleet-default/c-2']
          }),
          appBundle('ready', { clusters: ['fleet-default/c-1'] }),
          appBundle('local', {
            workspace: 'fleet-local', color: 'info', clusters: ['fleet-default/c-1'], notReady: ['fleet-default/c-1']
          }),
        ],
      });
      const [notice] = workspaceOf(dashboard).notices;

      await query(dashboard, notice.query);

      expect(dashboard.workspaceSummaries.value.map((ws) => `${ ws.id }: ${ ws.appBundles.map((b) => b.nameDisplay) }`)).toStrictEqual(['fleet-default: waiting']);
      expect(workspaceOf(dashboard).notices).toStrictEqual([notice]);
    });

    it('should keep the rest of the filter in its count, but not the states the count leaves out', async() => {
      const { dashboard } = await run({
        unhealthy:  [silent],
        appBundles: [waiting, appBundle('waiting-too', {
          color: 'error', clusters: ['fleet-default/c-1'], notReady: ['fleet-default/c-1']
        })],
      });

      await query(dashboard, 'name:wait state:"Err Applied"');

      expect(workspaceOf(dashboard).notices.map((n) => `${ n.appBundles } ${ n.query }`)).toStrictEqual(['2 name:wait workspace:fleet-default notreadyon:prod-1']);
    });

    it('should tell of the cluster that stopped reporting last first, and one never seen last', async() => {
      const clusters = ['c-1', 'c-2', 'c-3', 'c-4'].map((id) => `fleet-default/${ id }`);
      const { dashboard } = await run({
        unhealthy: [
          cluster('c-1', { notReporting: true, lastSeen: '2026-12-01T10:00:00Z' }),
          cluster('c-2', { notReporting: true }),
          cluster('c-3', { notReporting: true, lastSeen: '2026-12-22T10:00:00Z' }),
          cluster('c-4', { notReporting: true, lastSeen: '2026-12-10T10:00:00Z' }),
        ],
        appBundles: [appBundle('waiting', {
          color: 'info', clusters, notReady: clusters
        })],
      });

      expect(workspaceOf(dashboard).notices.map((n) => n.clusterName)).toStrictEqual(['c-3', 'c-4', 'c-1', 'c-2']);
    });

    it.each([
      ['no app bundle waits on it', [appBundle('ok', { clusters: ['fleet-default/c-1'] })]],
      ['it is in another workspace', [appBundle('waiting', {
        workspace: 'fleet-local', color: 'info', notReady: ['fleet-default/c-1']
      })]],
    ])('should tell nothing when %s', async(_, appBundles) => {
      const { dashboard } = await run({ unhealthy: [silent], appBundles });

      expect(workspaceOf(dashboard).notices).toStrictEqual([]);
      expect(workspaceOf(dashboard, 'fleet-local').notices).toStrictEqual([]);
    });

    it('should stop telling once dismissed', async() => {
      const { dashboard } = await run({ unhealthy: [silent], appBundles: [waiting] });

      dashboard.dismissNotice(['fleet-default/c-1']);
      await nextTick();

      expect(workspaceOf(dashboard).notices).toStrictEqual([]);
    });

    it('should count only the app bundles a filter shows', async() => {
      const { dashboard } = await run({ unhealthy: [silent], appBundles: [waiting, appBundle('web', { clusters: ['fleet-default/c-1'] })] });

      await query(dashboard, 'name:web');

      expect(workspaceOf(dashboard).notices).toStrictEqual([]);
    });

    it('should tell only of the clusters a cluster filter matches', async() => {
      const other = cluster('c-2', { display: 'edge-2', notReporting: true });
      const { dashboard } = await run({
        unhealthy:  [silent, other],
        appBundles: [appBundle('both', {
          color: 'info', clusters: ['fleet-default/c-1', 'fleet-default/c-2'], notReady: ['fleet-default/c-1', 'fleet-default/c-2']
        })],
      });

      expect(workspaceOf(dashboard).notices.map((n) => n.clusterName)).toStrictEqual(['prod-1', 'edge-2']);

      await query(dashboard, 'cluster:edge');

      expect(workspaceOf(dashboard).notices.map((n) => n.clusterName)).toStrictEqual(['edge-2']);
    });

    it('should leave the notices out, and the page working, when the clusters cannot be read', async() => {
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
      const { dashboard } = await run({
        unhealthy: [silent], appBundles: [waiting], clustersFail: true
      });

      expect(warn).toHaveBeenCalledWith('Fleet dashboard: could not read the clusters that are not active', new Error('403'));
      expect(dashboard.fetchError.value).toBe(false);
      expect(workspaceOf(dashboard).appBundles.map((b) => b.nameDisplay)).toStrictEqual(['waiting']);
      expect(workspaceOf(dashboard).notices).toStrictEqual([]);
    });
  });

  describe('the saved view', () => {
    it('should open on the saved layout, grouping and columns', async() => {
      const { dashboard } = await run({
        prefs: {
          layout: 'list', groupBy: 'state', columns: ['state', 'name', 'type'], columnOrder: ['type', 'state', 'name']
        }
      });

      expect(dashboard.layout.value).toBe('list');
      expect(dashboard.groupBy.value).toBe('state');
      expect(dashboard.listHeaders.value.map((h) => h.name)).toStrictEqual(['type', 'state', 'name']);
    });

    it('should open on cards, with the default columns, when nothing was saved', async() => {
      const { dashboard } = await run({ prefs: { layout: 'something-else' } });

      expect(dashboard.layout.value).toBe('cards');
      expect(dashboard.listHeaders.value.map((h) => h.name)).toStrictEqual(['state', 'name', 'source', 'clustersReady', 'resources', 'lastUpdate']);
    });

    it('should count whole units in the last update, as the cards do', async() => {
      const { dashboard } = await run({});

      expect(dashboard.listHeaders.value.find((h) => h.name === 'lastUpdate')?.formatterOpts).toStrictEqual({ addSuffix: true, wholeUnits: true });
    });

    it.each([
      ['the layout', (dashboard: Dashboard) => {
        dashboard.layout.value = 'list';
      }, {
        layout: 'list', groupBy: null, columns: null, columnOrder: null
      }],
      ['the grouping', (dashboard: Dashboard) => dashboard.updateView({ ...dashboard.view.value, groupBy: 'cluster' }), {
        layout: 'cards', groupBy: 'cluster', columns: null, columnOrder: null
      }],
      ['the columns', (dashboard: Dashboard) => dashboard.updateView({
        ...dashboard.view.value, columns: ['state', 'name'], columnOrder: ['name', 'state']
      }), {
        layout: 'cards', groupBy: null, columns: ['state', 'name'], columnOrder: ['name', 'state']
      }],
    ])('should save %s as it changes', async(_, change, value) => {
      const { dashboard, dispatch } = await run();

      change(dashboard);
      await flushPromises();

      expect(dispatch).toHaveBeenCalledWith('prefs/set', { key: FLEET_DASHBOARD_VIEW, value });
    });

    it('should not save the view when only the query changes', async() => {
      const { dashboard, dispatch } = await run();

      await query(dashboard, 'name:web');

      expect(dispatch).not.toHaveBeenCalledWith('prefs/set', expect.anything());
    });

    it('should put the cards back on Reset', async() => {
      const { dashboard } = await run({ prefs: { layout: 'list' } });

      dashboard.resetView();

      expect(dashboard.layout.value).toBe('cards');
    });
  });

  describe('links out', () => {
    it('should open a count\'s list in its workspace, saved so a reload keeps it', async() => {
      const { dashboard, commit, dispatch } = await run();
      const to = { name: 'c-cluster-product-resource', params: { resource: FLEET.CLUSTER_GROUP } };

      await dashboard.openCount('fleet-local', {
        count: 1, total: 2, to
      });

      expect(commit).toHaveBeenCalledWith('updateWorkspace', { value: ['fleet-local'], getters: expect.any(Object) });
      expect(dispatch).toHaveBeenCalledWith('prefs/set', { key: WORKSPACES_PREF, value: ['fleet-local'] });
      expect(mockRouter.push).toHaveBeenCalledWith(to);
    });

    it('should open the create page with only its workspace in the header, as a new resource goes to the one last used', async() => {
      const { dashboard, commit, dispatch } = await run();

      dashboard.createAppBundle('fleet-default');

      expect(commit).toHaveBeenCalledWith('updateWorkspace', { value: ['fleet-default'], getters: expect.any(Object) });
      expect(dispatch).toHaveBeenCalledWith('prefs/set', { key: WORKSPACES_PREF, value: ['fleet-default'] });
      expect(mockRouter.push).toHaveBeenCalledWith({ name: 'c-cluster-fleet-application-create', params: { cluster: 'local' } });
    });
  });
});
