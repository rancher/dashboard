import { ref } from 'vue';
import { shallowMount } from '@vue/test-utils';
import { createStore } from 'vuex';
import { Banner } from '@components/Banner';
import { RcButton } from '@components/RcButton';
import TableViewControls from '@shell/components/TableViews/TableViewControls.vue';
import NoWorkspaces from '@shell/components/fleet/FleetNoWorkspaces.vue';
import AppBundleDetails from '@shell/components/fleet/dashboard/AppBundleDetails.vue';
import WorkspaceSection from '@shell/components/fleet/dashboard/WorkspaceSection.vue';
import { useFleetDashboard } from '@shell/components/fleet/dashboard/useFleetDashboard';
import Dashboard from '@shell/pages/c/_cluster/fleet/index.vue';
import type { FleetDashboardAppBundle, FleetDashboardWorkspace } from '@shell/components/fleet/dashboard/types';

const mockSlideIn = { open: jest.fn() };

jest.mock('@shell/apis', () => ({
  ...jest.requireActual('@shell/apis'),
  useShell: () => ({ slideIn: mockSlideIn }),
}));

jest.mock('@shell/components/fleet/dashboard/useFleetDashboard', () => ({ useFleetDashboard: jest.fn() }));

function workspace(id: string, more: Partial<FleetDashboardWorkspace> = {}): FleetDashboardWorkspace {
  return {
    id,
    label:          id,
    total:          1,
    appBundles:     [],
    needsAttention: false,
    badges:         [],
    clusters:       {
      count: 0, total: 0, to: null
    },
    clusterGroups: {
      count: 0, total: 0, to: null
    },
    onClusters: null,
    buckets:    [],
    notices:    [],
    ...more,
  };
}

const VIEW = {
  query: '', columns: null, columnOrder: null, labelColumns: [], groupBy: null, sort: null, sortDescending: false
};

/** What the page reads of the composable, each a ref the tests set */
function dashboardState() {
  return {
    loading:     ref(false),
    fetchError:  ref(false),
    permissions: ref({
      workspaces: true, gitRepos: true, helmOps: false
    }),
    canCreate:          ref(true),
    workspaces:         ref([{ label: 'fleet-default', value: 'fleet-default' }, { label: 'fleet-local', value: 'fleet-local' }]),
    workspaceSummaries: ref([workspace('fleet-default', { needsAttention: true }), workspace('fleet-local')]),
    hasAppBundles:      ref(true),
    isFiltering:        ref(false),
    onlyCluster:        ref<string | null>(null),
    layout:             ref('cards'),
    view:               ref(VIEW),
    fields:             ref([{
      id: 'name', label: 'Name', isLabel: false
    }]),
    fieldValues: ref({ state: [{ value: 'Ready', count: 1 }] }),
    groupFields: ref([{
      id: 'attention', label: 'Attention', isLabel: false
    }]),
    listHeaders:     ref([{ name: 'state' }]),
    appBundles:      ref([{ id: 'fleet-default/web' }]),
    defaultColumns:  ['state', 'name'],
    coreColumns:     ['state', 'name'],
    load:            jest.fn(),
    setQuery:        jest.fn(),
    updateView:      jest.fn(),
    resetView:       jest.fn(),
    dismissNotice:   jest.fn(),
    openCount:       jest.fn(),
    createAppBundle: jest.fn(),
  };
}

describe('page: Continuous Delivery dashboard', () => {
  let state: ReturnType<typeof dashboardState>;

  const mountPage = () => {
    const store = createStore({
      getters: { 'i18n/t': () => (key: string) => key },
      actions: { showWorkspaceSwitcher: jest.fn() },
    });
    const dispatch = jest.spyOn(store, 'dispatch');

    return { wrapper: shallowMount(Dashboard, { global: { plugins: [store] } }), dispatch };
  };

  const sections = (wrapper: ReturnType<typeof mountPage>['wrapper']) => wrapper.findAllComponents(WorkspaceSection);

  const button = (wrapper: ReturnType<typeof mountPage>['wrapper'], testId: string) => wrapper.findAllComponents(RcButton).filter((b) => b.attributes('data-testid') === testId)[0];

  beforeEach(() => {
    jest.clearAllMocks();
    state = dashboardState();
    (useFleetDashboard as jest.Mock).mockReturnValue(state);
  });

  describe('as it opens', () => {
    it('should load, hiding the header\'s workspace switcher, and give it back on leaving', () => {
      const { wrapper, dispatch } = mountPage();

      expect(state.load).toHaveBeenCalledWith();
      expect(dispatch).toHaveBeenCalledWith('showWorkspaceSwitcher', false);

      wrapper.unmount();

      expect(dispatch).toHaveBeenLastCalledWith('showWorkspaceSwitcher', true);
    });

    it('should say it is loading under the title and the filter, before it knows there are no workspaces', () => {
      state.loading.value = true;
      state.workspaces.value = [];

      const { wrapper } = mountPage();
      const message = wrapper.find('[data-testid="fleet-dashboard-loading"]');

      expect(message.attributes('role')).toBe('status');
      expect(message.text()).toBe('%fleet.dashboard.loading%');
      expect(wrapper.findComponent(TableViewControls).exists()).toBe(true);
      expect(wrapper.findComponent(NoWorkspaces).exists()).toBe(false);
      expect(wrapper.findComponent(WorkspaceSection).exists()).toBe(false);
    });

    it.each([true, false])('should say there are no workspaces, offering them when the user can see them (%p)', (canView) => {
      state.workspaces.value = [];
      state.permissions.value = {
        workspaces: canView, gitRepos: false, helmOps: false
      };

      const { wrapper } = mountPage();

      expect(wrapper.findComponent(NoWorkspaces).props('canView')).toBe(canView);
      expect(wrapper.find('[data-testid="fleet-dashboard"]').exists()).toBe(false);
    });
  });

  describe('a failed load', () => {
    it.each([
      ['with the workspaces read', [{ label: 'fleet-default', value: 'fleet-default' }]],
      ['before any workspace was read', []],
    ])('should say it failed, %s, under the controls as the design keeps them', (_, workspaces) => {
      state.fetchError.value = true;
      state.workspaces.value = workspaces;

      const { wrapper } = mountPage();

      expect(wrapper.findComponent(Banner).attributes('data-testid')).toBe('fleet-dashboard-error');
      expect(wrapper.findComponent(NoWorkspaces).exists()).toBe(false);
      expect(wrapper.findComponent(TableViewControls).exists()).toBe(true);
      expect(wrapper.find('[data-testid="fleet-dashboard-empty"]').exists()).toBe(false);
      expect(sections(wrapper)).toHaveLength(0);
    });
  });

  describe('with no app bundles', () => {
    beforeEach(() => {
      state.hasAppBundles.value = false;
    });

    it('should say so, offering to create one in the first workspace', () => {
      const { wrapper } = mountPage();
      const create = button(wrapper, 'fleet-dashboard-empty-create');

      create.vm.$emit('click');

      expect(wrapper.find('[data-testid="fleet-dashboard-empty"]').text()).toContain('fleet.dashboard.empty.title');
      expect(state.createAppBundle).toHaveBeenCalledWith('fleet-default');
      expect(wrapper.findComponent(TableViewControls).exists()).toBe(true);
    });

    it('should not offer to create one to a user who cannot', () => {
      state.canCreate.value = false;

      const { wrapper } = mountPage();

      expect(wrapper.find('[data-testid="fleet-dashboard-empty"]').exists()).toBe(true);
      expect(wrapper.find('[data-testid="fleet-dashboard-empty-create"]').exists()).toBe(false);
    });
  });

  describe('a filter that finds nothing', () => {
    it('should say so, offering to clear it', () => {
      state.workspaceSummaries.value = [];
      state.isFiltering.value = true;

      const { wrapper } = mountPage();

      button(wrapper, 'fleet-dashboard-clear-filter').vm.$emit('click');

      expect(wrapper.find('[data-testid="fleet-dashboard-no-matches"]').text()).toContain('fleet.dashboard.noMatches.title');
      expect(wrapper.find('[data-testid="fleet-dashboard-no-matches"]').text()).toContain('fleet.dashboard.noMatches.message');
      expect(state.setQuery).toHaveBeenCalledWith('');
      expect(wrapper.findComponent(TableViewControls).exists()).toBe(true);
    });

    it('should name the cluster when that is all the filter asks for', () => {
      state.workspaceSummaries.value = [];
      state.isFiltering.value = true;
      state.onlyCluster.value = 'prod-eu-north';

      const { wrapper } = mountPage();

      expect(wrapper.find('[data-testid="fleet-dashboard-no-matches"] p').text()).toBe('%fleet.dashboard.noMatches.cluster%');
    });
  });

  describe('the view menu', () => {
    it.each([
      ['cards', false],
      ['list', true],
    ])('should offer the layouts, the grouping and, in the list, the columns, in the %s layout', (layout, isList) => {
      state.layout.value = layout;

      const controls = mountPage().wrapper.findComponent(TableViewControls);

      expect(controls.props()).toStrictEqual(expect.objectContaining({
        view:           VIEW,
        fields:         state.fields.value,
        fieldValues:    state.fieldValues.value,
        groupFields:    state.groupFields.value,
        defaultGroupBy: 'attention',
        coreColumns:    ['state', 'name'],
        defaultColumns: ['state', 'name'],
        rows:           state.appBundles.value,
        showColumns:    isList,
        layoutOptions:  [{ value: 'cards', label: 'fleet.dashboard.layout.cards' }, { value: 'list', label: 'fleet.dashboard.layout.list' }],
        layout,
        pageModified:   isList,
      }));
    });

    it('should put the page\'s own words in the filter box', () => {
      const controls = mountPage().wrapper.findComponent(TableViewControls);

      expect(controls.props('queryPlaceholder')).toContain('fleet.dashboard.queryPlaceholder');
    });

    it('should take the view, the layout and Reset from the menu', () => {
      const controls = mountPage().wrapper.findComponent(TableViewControls);
      const view = { ...VIEW, groupBy: 'state' };

      controls.vm.$emit('update:view', view);
      controls.vm.$emit('update:layout', 'list');
      controls.vm.$emit('reset');

      expect(state.updateView).toHaveBeenCalledWith(view);
      expect(state.layout.value).toBe('list');
      expect(state.resetView).toHaveBeenCalledWith();
    });
  });

  describe('workspaces', () => {
    it('should open the ones that need attention, and close the rest', () => {
      const { wrapper } = mountPage();

      expect(sections(wrapper).map((s) => [s.props('workspace').id, s.props('expanded')])).toStrictEqual([['fleet-default', true], ['fleet-local', false]]);
      expect(sections(wrapper)[0].props()).toStrictEqual(expect.objectContaining({
        layout: 'cards', listHeaders: state.listHeaders.value, openBuckets: {}, canCreate: true
      }));
    });

    it('should open every one a filter shows', () => {
      state.isFiltering.value = true;

      expect(sections(mountPage().wrapper).map((s) => s.props('expanded'))).toStrictEqual([true, true]);
    });

    it('should open and close one as the user toggles it', async() => {
      const { wrapper } = mountPage();

      sections(wrapper)[0].vm.$emit('toggle');
      sections(wrapper)[1].vm.$emit('toggle');
      await wrapper.vm.$nextTick();

      expect(sections(wrapper).map((s) => s.props('expanded'))).toStrictEqual([false, true]);
    });

    it('should keep the groups the user opened, workspace by workspace', async() => {
      const { wrapper } = mountPage();

      sections(wrapper)[1].vm.$emit('toggle-bucket', 'ready', true);
      await wrapper.vm.$nextTick();

      expect(sections(wrapper).map((s) => s.props('openBuckets'))).toStrictEqual([{}, { ready: true }]);
    });

    it('should open a section and the groups in it when its badge filters, even after the user closed them, keeping those opened', async() => {
      const { wrapper } = mountPage();

      sections(wrapper)[0].vm.$emit('toggle');
      sections(wrapper)[0].vm.$emit('toggle-bucket', 'ready', false);
      sections(wrapper)[0].vm.$emit('toggle-bucket', 'state-Active', true);
      await wrapper.vm.$nextTick();

      expect(sections(wrapper)[0].props()).toStrictEqual(expect.objectContaining({ expanded: false, openBuckets: { ready: false, 'state-Active': true } }));

      sections(wrapper)[0].vm.$emit('filter', 'workspace:fleet-default state:Ready');
      await wrapper.vm.$nextTick();

      expect(sections(wrapper)[0].props()).toStrictEqual(expect.objectContaining({ expanded: true, openBuckets: { 'state-Active': true } }));
      expect(state.setQuery).toHaveBeenCalledWith('workspace:fleet-default state:Ready');
    });

    it('should hand a section\'s requests to the dashboard, in its workspace', () => {
      const { wrapper } = mountPage();
      const section = sections(wrapper)[1];
      const to = { name: 'c-cluster-product-resource' };

      section.vm.$emit('filter', 'workspace:fleet-local state:Error');
      section.vm.$emit('open-count', to);
      section.vm.$emit('create');
      section.vm.$emit('dismiss', ['fleet-local/c-1', 'fleet-local/c-2']);

      expect(state.setQuery).toHaveBeenCalledWith('workspace:fleet-local state:Error');
      expect(state.openCount).toHaveBeenCalledWith('fleet-local', to);
      expect(state.createAppBundle).toHaveBeenCalledWith('fleet-local');
      expect(state.dismissNotice).toHaveBeenCalledWith(['fleet-local/c-1', 'fleet-local/c-2']);
    });
  });

  describe('the details fly-in', () => {
    const appBundle = { id: 'fleet-default/web' } as FleetDashboardAppBundle;
    const options = (tab: string) => ({
      props:              { value: appBundle, tab },
      width:              'wide',
      height:             'full',
      closeOnRouteChange: ['name', 'params', 'query'],
    });

    it('should open on the app bundle\'s clusters', () => {
      sections(mountPage().wrapper)[0].vm.$emit('open', appBundle);

      expect(mockSlideIn.open).toHaveBeenCalledWith(AppBundleDetails, options('clusters'));
    });

    it('should open on the tab asked for', () => {
      sections(mountPage().wrapper)[0].vm.$emit('open', appBundle, 'resources');

      expect(mockSlideIn.open).toHaveBeenCalledWith(AppBundleDetails, options('resources'));
    });
  });
});
