import { flushPromises, RouterLinkStub, shallowMount } from '@vue/test-utils';
import { createStore } from 'vuex';
import { RcButton } from '@components/RcButton';
import Loading from '@shell/components/Loading.vue';
import RichTranslation from '@shell/components/RichTranslation.vue';
import Tabbed from '@shell/components/Tabbed/index.vue';
import FleetClusters from '@shell/components/fleet/FleetClusters.vue';
import FleetResources from '@shell/components/fleet/FleetResources.vue';
import AppBundleDetails from '@shell/components/fleet/dashboard/AppBundleDetails.vue';
import { FLEET } from '@shell/config/types';
import { FilterArgs, PaginationFilterField, PaginationParamFilter, PaginationParamProjectOrNamespace } from '@shell/types/store/pagination.types';
import type { FleetDashboardAppBundle, FleetDashboardClusterGroup } from '@shell/components/fleet/dashboard/types';

jest.mock('vue-router', () => ({
  ...jest.requireActual('vue-router'),
  useRoute: () => ({ params: { cluster: 'local' } }),
}));

/** The drawer's header and footer, which the stub of a shallow mount would leave out */
const RcDrawer = {
  name:     'RcDrawer',
  template: '<div><slot name="header" /><slot /><footer v-if="$slots.footer" class="drawer-footer"><slot name="footer" /></footer></div>',
};

type Model = FleetDashboardAppBundle & {
  _detailLocation: { name: string, params: Record<string, string> };
  canUpdate: boolean;
  goToEdit: jest.Mock;
  status: FleetDashboardAppBundle['status'] & { perClusterResourceCounts?: Record<string, Record<string, number>> };
  resourcesStatusesFor: jest.Mock;
};

interface FleetClusterRow {
  id: string;
  metadata: { name: string, namespace: string };
}

interface ClusterState {
  stateDisplay: string;
  stateBackground: string;
  sort: string;
  error: boolean;
  message: string;
}

interface BundleDeploymentState {
  name: string;
  error?: boolean;
  transitioning?: boolean;
  message?: string;
}

function appBundle(more: Partial<Model> = {}): Model {
  return {
    id:                 'fleet-default/web',
    _key:               'uid-web',
    type:               FLEET.GIT_REPO,
    kind:               'GitRepo',
    nameDisplay:        'web',
    namespace:          'fleet-default',
    metadata:           { name: 'web', namespace: 'fleet-default' },
    state:              'errapplied',
    stateDisplay:       'Err Applied',
    stateBackground:    'bg-error',
    stateSort:          '1 Err Applied',
    stateDescription:   '',
    dashboardColor:     'error',
    dashboardIcon:      'icon icon-git',
    needsAttention:     true,
    targetClusterIds:   ['fleet-default/c-1', 'fleet-default/c-2'],
    notReadyClusterIds: ['fleet-default/c-1'],
    source:             {
      value: 'https://github.com/rancher/fleet-examples', display: 'rancher/fleet-examples', showLink: true
    },
    status: {
      perClusterResourceCounts: {
        'fleet-default/c-1': {
          desiredReady: 2, ready: 1, modified: 1
        },
        'fleet-default/c-2': { desiredReady: 2, ready: 2 },
      }
    },
    detailLocation:  { name: 'app-bundle' },
    _detailLocation: {
      name:   'c-cluster-product-resource-namespace-id',
      params: {
        cluster: 'local', product: 'fleet', resource: FLEET.GIT_REPO, namespace: 'fleet-default', id: 'web'
      }
    },
    canUpdate:            true,
    goToEdit:             jest.fn(),
    resourcesStatusesFor: jest.fn(() => [{ key: 'fleet-default/c-1-apps.deployment-default-web' }]),
    ...more,
  };
}

const fleetCluster = (id: string): FleetClusterRow => {
  const [namespace, name] = id.split('/');

  return { id, metadata: { name, namespace } };
};

const bundleDeployment = (clusterId: string, state: BundleDeploymentState, displayState?: string) => {
  const [namespace, name] = clusterId.split('/');

  return {
    metadata: { labels: { 'fleet.cattle.io/cluster-namespace': namespace, 'fleet.cattle.io/cluster': name }, state },
    ...(displayState ? { status: { display: { state: displayState } } } : {}),
  };
};

interface Setup {
  value?: Model;
  tab?: string;
  schemas?: string[];
  clusters?: FleetClusterRow[];
  bundleDeployments?: ReturnType<typeof bundleDeployment>[];
  bundleDeploymentsFail?: boolean;
  clusterGroups?: FleetDashboardClusterGroup[];
  /** Renders the summary sentence, for the group links it holds */
  sentence?: string;
}

function mountWith(setup: Setup = {}) {
  const schemas = setup.schemas || [FLEET.CLUSTER, FLEET.BUNDLE_DEPLOYMENT];
  const value = setup.value || appBundle();
  const clusters = setup.clusters || value.targetClusterIds.map(fleetCluster);
  const store = createStore({
    getters: {
      'management/schemaFor': () => (type: string) => (schemas.includes(type) ? { id: type } : undefined),
      'management/all':       () => (type: string) => (type === FLEET.CLUSTER_GROUP ? setup.clusterGroups || [] : []),
      'i18n/t':               () => (key: string) => setup.sentence || key,
    },
    actions: {
      'management/findPage': (_ctx, { type, opt }: { type: string, opt: { pagination: FilterArgs } }) => {
        if (type === FLEET.BUNDLE_DEPLOYMENT) {
          return setup.bundleDeploymentsFail ? Promise.reject(new Error('403')) : { data: setup.bundleDeployments || [] };
        }

        const names = opt.pagination.filters[0].fields.map((f) => f.value);
        const namespace = opt.pagination.projectsOrNamespaces[0].fields[0].value;

        return { data: clusters.filter((c) => c.metadata.namespace === namespace && names.includes(c.metadata.name)) };
      },
    },
  });
  const dispatch = jest.spyOn(store, 'dispatch');
  const wrapper = shallowMount(AppBundleDetails, {
    props:  { value, ...(setup.tab ? { tab: setup.tab } : {}) },
    global: {
      plugins: [store],
      stubs:   {
        RcDrawer, 'router-link': RouterLinkStub, ...(setup.sentence ? { RichTranslation: false } : {})
      },
      // The tabs and cards only hold what is tested
      renderStubDefaultSlot: true,
    },
  });

  return {
    wrapper, dispatch, value
  };
}

const clustersRead = (namespace: string, names: string[]) => ['management/findPage', {
  type: FLEET.CLUSTER,
  opt:  {
    transient:  true,
    pagination: new FilterArgs({
      filters:              PaginationParamFilter.createMultipleFields(names.map((value) => new PaginationFilterField({ field: 'metadata.name', value }))),
      projectsOrNamespaces: [new PaginationParamProjectOrNamespace({ projectOrNamespace: [namespace] })],
    }),
  },
}];

const readsOf = (dispatch: jest.SpyInstance, type: string) => dispatch.mock.calls.filter(([action, payload]) => action === 'management/findPage' && payload.type === type);

describe('component: AppBundleDetails', () => {
  describe('reading', () => {
    it('should read its clusters by name, each workspace apart, in batches of 50', async() => {
      const many = Array.from({ length: 51 }, (_, i) => `fleet-default/c-${ i }`);
      const { dispatch } = mountWith({ value: appBundle({ targetClusterIds: [...many, 'other/remote'] }) });

      await flushPromises();

      expect(readsOf(dispatch, FLEET.CLUSTER)).toStrictEqual([
        clustersRead('fleet-default', many.slice(0, 50).map((id) => id.split('/')[1])),
        clustersRead('fleet-default', ['c-50']),
        clustersRead('other', ['remote']),
      ]);
    });

    it.each([
      ['GitRepo', FLEET.GIT_REPO, 'fleet.cattle.io/repo-name'],
      ['HelmOp', FLEET.HELM_OP, 'fleet.cattle.io/fleet-helm-name'],
    ])('should read the BundleDeployments of a %s by its workspace and name', async(_, type, nameLabel) => {
      const { dispatch } = mountWith({ value: appBundle({ type }) });

      await flushPromises();

      expect(readsOf(dispatch, FLEET.BUNDLE_DEPLOYMENT)).toStrictEqual([['management/findPage', {
        type: FLEET.BUNDLE_DEPLOYMENT,
        opt:  {
          transient:  true,
          pagination: new FilterArgs({
            filters: [
              PaginationParamFilter.createSingleField({ field: 'metadata.labels[fleet.cattle.io/bundle-namespace]', value: 'fleet-default' }),
              PaginationParamFilter.createSingleField({ field: `metadata.labels[${ nameLabel }]`, value: 'web' }),
            ]
          }),
        },
      }]]);
    });

    it('should show it is loading until both are read', async() => {
      const { wrapper } = mountWith();

      expect(wrapper.findAllComponents(Loading)).toHaveLength(2);
      expect(wrapper.findComponent(FleetClusters).exists()).toBe(false);

      await flushPromises();

      expect(wrapper.findComponent(Loading).exists()).toBe(false);
      expect(wrapper.findComponent(FleetClusters).exists()).toBe(true);
    });

    it('should read nothing the user has no schema for, leaving the clusters table empty', async() => {
      const { wrapper, dispatch } = mountWith({ schemas: [] });

      await flushPromises();

      expect(dispatch).not.toHaveBeenCalledWith('management/findPage', expect.anything());
      expect(wrapper.findComponent(FleetClusters).props('rows')).toStrictEqual([]);
      expect(Object.keys(wrapper.findComponent(FleetClusters).props('appBundleStates') as Record<string, ClusterState>)).toStrictEqual(['fleet-default/c-1', 'fleet-default/c-2']);
    });

    it('should not read clusters, or list them, when it targets none', async() => {
      const { wrapper, dispatch } = mountWith({ value: appBundle({ targetClusterIds: [], notReadyClusterIds: [] }) });

      await flushPromises();

      expect(readsOf(dispatch, FLEET.CLUSTER)).toStrictEqual([]);
      expect(wrapper.findComponent(FleetClusters).exists()).toBe(false);
    });
  });

  describe('its state on each cluster', () => {
    const appBundleStates = async(setup: Setup) => {
      const { wrapper } = mountWith(setup);

      await flushPromises();

      return wrapper.findComponent(FleetClusters).props('appBundleStates') as Record<string, ClusterState>;
    };

    const applying = bundleDeployment('fleet-default/c-1', {
      name: 'modified', transitioning: true, message: 'still applying'
    });
    const failed = bundleDeployment('fleet-default/c-1', {
      name: 'errapplied', error: true, message: 'image not found'
    });

    it('should take the worst of its BundleDeployments, with all their messages', async() => {
      const states = await appBundleStates({ bundleDeployments: [applying, failed, bundleDeployment('fleet-default/c-2', { name: 'ready', message: 'not shown when ready' })] });

      expect(states).toStrictEqual({
        'fleet-default/c-1': {
          stateDisplay: 'Err Applied', stateBackground: 'bg-error', sort: '1 errapplied', error: true, message: 'still applying; image not found'
        },
        'fleet-default/c-2': {
          stateDisplay: 'Ready', stateBackground: 'bg-success', sort: '4 ready', error: false, message: ''
        },
      });
    });

    it('should keep the worst whichever comes first', async() => {
      const states = await appBundleStates({ bundleDeployments: [failed, applying] });

      expect(states['fleet-default/c-1']).toStrictEqual({
        stateDisplay: 'Err Applied', stateBackground: 'bg-error', sort: '1 errapplied', error: true, message: 'image not found; still applying'
      });
    });

    it('should colour a state that is no failure as the app bundles are, keeping its message', async() => {
      const states = await appBundleStates({
        bundleDeployments: [bundleDeployment('fleet-default/c-1', {
          name: 'notready', error: true, message: 'deployment is not available'
        })]
      });

      expect(states['fleet-default/c-1']).toStrictEqual({
        stateDisplay: 'Not Ready', stateBackground: 'bg-warning', sort: '2 notready', error: false, message: 'deployment is not available'
      });
    });

    it.each([
      ['a failure', 'ErrApplied', {
        stateDisplay: 'Err Applied', stateBackground: 'bg-error', sort: '1 errapplied', error: true, message: '401 Unauthorized'
      }],
      ['a wait on another bundle, as no failure', 'WaitingForDependency', {
        stateDisplay: 'Waiting for Dependency', stateBackground: 'bg-info', sort: '3 waitingfordependency', error: false, message: '401 Unauthorized'
      }],
    ])('should take Fleet\'s own state over the one Steve calls deploying: %s', async(_, displayState, expected) => {
      const states = await appBundleStates({
        bundleDeployments: [bundleDeployment('fleet-default/c-1', {
          name: 'deploying', error: true, message: '401 Unauthorized'
        }, displayState)]
      });

      expect(states['fleet-default/c-1']).toStrictEqual(expected);
    });

    it('should give a message two BundleDeployments share once', async() => {
      const states = await appBundleStates({ bundleDeployments: [failed, failed] });

      expect(states['fleet-default/c-1'].message).toBe('image not found');
    });

    it('should give a message once however many BundleDeployments share it, among other messages', async() => {
      const states = await appBundleStates({ bundleDeployments: [applying, failed, failed] });

      expect(states['fleet-default/c-1'].message).toBe('still applying; image not found');
    });

    it('should fall back on its resource counts on a cluster with no BundleDeployment', async() => {
      const value = appBundle({ targetClusterIds: ['fleet-default/c-1', 'fleet-default/c-2', 'fleet-default/c-3'] });
      const states = await appBundleStates({ value, bundleDeployments: [bundleDeployment('fleet-default/c-2', { name: 'ready' })] });

      expect(states).toStrictEqual({
        'fleet-default/c-1': {
          stateDisplay: 'Modified', stateBackground: 'bg-warning', sort: '2 modified', error: false, message: ''
        },
        'fleet-default/c-2': {
          stateDisplay: 'Ready', stateBackground: 'bg-success', sort: '4 ready', error: false, message: ''
        },
        'fleet-default/c-3': {
          stateDisplay: 'Unknown', stateBackground: 'bg-warning', sort: '2 unknown', error: false, message: ''
        },
      });
    });

    it('should fall back on the counts when its BundleDeployments cannot be read', async() => {
      const states = await appBundleStates({ bundleDeploymentsFail: true });

      expect(states['fleet-default/c-1']).toStrictEqual({
        stateDisplay: 'Modified', stateBackground: 'bg-warning', sort: '2 modified', error: false, message: ''
      });
    });

    it('should list the clusters it is not ready on first', async() => {
      const { wrapper } = mountWith({
        clusters:          [fleetCluster('fleet-default/c-2'), fleetCluster('fleet-default/c-1')],
        bundleDeployments: [bundleDeployment('fleet-default/c-1', { name: 'errapplied', error: true }), bundleDeployment('fleet-default/c-2', { name: 'ready' })],
      });

      await flushPromises();

      expect((wrapper.findComponent(FleetClusters).props('rows') as FleetClusterRow[]).map((c) => c.id)).toStrictEqual(['fleet-default/c-1', 'fleet-default/c-2']);
    });
  });

  describe('summary', () => {
    const summary = (value: Model, clusterGroups: FleetDashboardClusterGroup[] = []) => mountWith({ value, clusterGroups }).wrapper.findComponent(RichTranslation);
    const group = (name: string, nonReadyClusters: string[], namespace = 'fleet-default'): FleetDashboardClusterGroup => ({
      id: `${ namespace }/${ name }`, metadata: { name, namespace }, status: { nonReadyClusters }
    });

    it.each([
      ['on no cluster', appBundle({ targetClusterIds: [], notReadyClusterIds: [] }), [], 'none'],
      ['ready', appBundle({ needsAttention: false, notReadyClusterIds: [] }), [], 'ready'],
      ['needing attention, ready on every cluster', appBundle({ notReadyClusterIds: [] }), [], 'attention'],
      ['failing on some clusters', appBundle(), [group('beta', ['c-2']), group('elsewhere', ['c-1'], 'fleet-local')], 'failing'],
      ['failing on some clusters, in groups', appBundle(), [group('prod', ['c-1']), group('elsewhere', ['c-1'], 'fleet-local')], 'failingInGroups'],
      ['not ready on some clusters', appBundle({ dashboardColor: 'warning' }), [group('beta', ['c-2'])], 'notReady'],
      ['not ready on some clusters, in groups', appBundle({ dashboardColor: 'info' }), [group('prod', ['c-1'])], 'notReadyInGroups'],
    ])('should say when it is %s', (_, value, clusterGroups, key) => {
      const sentence = summary(value, clusterGroups);

      expect(sentence.props('k')).toBe(`fleet.dashboard.details.summary.${ key }`);
      expect(sentence.props('args')).toStrictEqual({ count: value.notReadyClusterIds.length, total: value.targetClusterIds.length });
    });

    it.each([
      [['prod'], 'Not ready in prod'],
      [['prod', 'edge'], 'Not ready in prodgeneric.andedge'],
      [['prod', 'edge', 'beta'], 'Not ready in prod, edgegeneric.andbeta'],
    ])('should list the groups %p as a sentence does', (names, expected) => {
      const { wrapper } = mountWith({ clusterGroups: names.map((name) => group(name, ['c-1'])), sentence: 'Not ready in <groups/>' });

      expect(wrapper.find('[data-testid="fleet-dashboard-details-summary"]').text()).toBe(expected);
    });

    it('should link to the groups holding the clusters it is not ready on', () => {
      const { wrapper } = mountWith({ clusterGroups: [group('prod', ['c-1']), group('edge', ['c-1', 'c-9'])], sentence: 'Not ready in <groups/>' });
      const links = wrapper.findAllComponents(RouterLinkStub).filter((link) => link.attributes('data-testid') !== 'fleet-dashboard-details-link');

      expect(links.map((link) => link.props('to'))).toStrictEqual(['prod', 'edge'].map((id) => ({
        name:   'c-cluster-product-resource-namespace-id',
        params: {
          cluster: 'local', product: 'fleet', resource: FLEET.CLUSTER_GROUP, namespace: 'fleet-default', id
        }
      })));
      expect(wrapper.find('[data-testid="fleet-dashboard-details-summary"]').text()).toContain('Not ready in prodgeneric.andedge');
    });
  });

  describe('tabs', () => {
    it.each([
      ['on its clusters by default', undefined, 'clusters'],
      ['on the tab asked for', 'resources', 'resources'],
    ])('should open %s', (_, tab, expected) => {
      expect(mountWith({ tab }).wrapper.findComponent(Tabbed).props('defaultTab')).toBe(expected);
    });

    it('should list its resources on the clusters it read', async() => {
      const { wrapper, value } = mountWith();

      await flushPromises();

      expect(value.resourcesStatusesFor).toHaveBeenLastCalledWith([fleetCluster('fleet-default/c-1'), fleetCluster('fleet-default/c-2')]);
      expect(wrapper.findComponent(FleetResources).props('rows')).toStrictEqual([{ key: 'fleet-default/c-1-apps.deployment-default-web' }]);
      // One table, as the design draws it: each row names its cluster
      expect(wrapper.findComponent(FleetResources).attributes('groupable')).toBe('false');
    });

    it('should link to the app bundle\'s own page', () => {
      const link = mountWith().wrapper.findAllComponents(RouterLinkStub).filter((l) => l.attributes('data-testid') === 'fleet-dashboard-details-link')[0];

      expect(link.text()).toBe('fleet-default/web');
      expect(link.props('to')).toStrictEqual({
        name:   'c-cluster-fleet-application-resource-namespace-id',
        params: {
          cluster: 'local', product: 'fleet', resource: FLEET.GIT_REPO, namespace: 'fleet-default', id: 'web'
        }
      });
    });
  });

  describe('footer', () => {
    it('should close, then open the edit page, from Edit Config', () => {
      const { wrapper, value } = mountWith();
      let closedFirst = false;

      value.goToEdit.mockImplementation(() => {
        closedFirst = !!wrapper.emitted('close');
      });

      expect(wrapper.findComponent(RcButton).props()).toStrictEqual(expect.objectContaining({ variant: 'secondary', size: 'large' }));

      wrapper.findComponent(RcButton).vm.$emit('click');

      expect(wrapper.emitted('close')).toStrictEqual([[]]);
      expect(value.goToEdit).toHaveBeenCalledWith();
      expect(closedFirst).toBe(true);
    });

    it('should not offer it to a user who cannot edit the app bundle', () => {
      const { wrapper } = mountWith({ value: appBundle({ canUpdate: false }) });

      expect(wrapper.find('.drawer-footer').exists()).toBe(false);
      expect(wrapper.findComponent(RcButton).exists()).toBe(false);
    });
  });
});
