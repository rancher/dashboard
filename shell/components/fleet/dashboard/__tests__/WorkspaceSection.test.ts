import { RouterLinkStub, shallowMount } from '@vue/test-utils';
import { createStore } from 'vuex';
import { Banner } from '@components/Banner';
import { RcButton } from '@components/RcButton';
import LiveDate from '@shell/components/formatter/LiveDate.vue';
import RichTranslation from '@shell/components/RichTranslation.vue';
import AppBundleCard from '@shell/components/fleet/dashboard/AppBundleCard.vue';
import AppBundleTable from '@shell/components/fleet/dashboard/AppBundleTable.vue';
import WorkspaceSection from '@shell/components/fleet/dashboard/WorkspaceSection.vue';
import type {
  FleetDashboardAppBundle, FleetDashboardBadge, FleetDashboardBucket, FleetDashboardCount, FleetDashboardWorkspace
} from '@shell/components/fleet/dashboard/types';

function appBundle(name: string): FleetDashboardAppBundle {
  return {
    id:                 `fleet-default/${ name }`,
    _key:               `uid-${ name }`,
    type:               'fleet.cattle.io.gitrepo',
    kind:               'GitRepo',
    nameDisplay:        name,
    namespace:          'fleet-default',
    metadata:           { name, namespace: 'fleet-default' },
    state:              'active',
    stateDisplay:       'Active',
    stateBackground:    'bg-success',
    stateSort:          '4 Active',
    stateDescription:   '',
    dashboardColor:     'success',
    dashboardIcon:      'icon icon-git',
    needsAttention:     false,
    targetClusterIds:   [],
    notReadyClusterIds: [],
    source:             {
      value: '', display: '', showLink: false
    },
    detailLocation: { name: 'app-bundle' },
    goToEdit:       jest.fn(),
  };
}

const CLUSTERS_LIST = { name: 'clusters-list' };
const GROUPS_LIST = { name: 'groups-list' };

const count = (n: number, total: number, to: { name: string } | null): FleetDashboardCount => ({
  count: n, total, to
});

function workspace(more: Partial<FleetDashboardWorkspace> = {}): FleetDashboardWorkspace {
  const web = appBundle('web');
  const api = appBundle('api');

  return {
    id:             'fleet-default',
    label:          'fleet-default',
    total:          2,
    appBundles:     [web, api],
    needsAttention: true,
    badges:         [{
      color: 'error', count: 1, query: 'workspace:fleet-default state:Error', pressed: false
    }, {
      color: 'success', count: 1, query: 'workspace:fleet-default state:Active', pressed: false
    }],
    clusters:      count(1, 3, CLUSTERS_LIST),
    clusterGroups: count(1, 2, GROUPS_LIST),
    onClusters:    null,
    buckets:       [{
      id: 'attention', label: 'Needs attention', appBundles: [web], openByDefault: true
    }, {
      id: 'ready', label: 'Ready', appBundles: [api], openByDefault: false
    }],
    notices: [],
    ...more,
  };
}

describe('component: WorkspaceSection', () => {
  /** Say the sentences as their translations would, with the links they hold */
  const sentences: Record<string, string> = {
    'fleet.dashboard.workspace.':          '<clusters>clusters</clusters> in <groups>groups</groups>',
    'fleet.dashboard.notice.notReporting': '<cluster/> stopped reporting <since/>. <appBundles>app bundles</appBundles> are waiting',
  };
  const store = createStore({ getters: { 'i18n/t': () => (key: string) => Object.entries(sentences).find(([prefix]) => key.startsWith(prefix))?.[1] || key } });

  const mountWith = (props: Record<string, unknown> = {}, renderTranslations = false, renderStubDefaultSlot = false) => shallowMount(WorkspaceSection, {
    props: {
      workspace:   workspace(),
      layout:      'cards',
      listHeaders: [{ name: 'state' }],
      expanded:    true,
      openBuckets: {},
      canCreate:   true,
      ...props,
    },
    global: {
      plugins: [store],
      // A sentence holds links, so it is rendered where they are tested
      stubs:   { 'router-link': RouterLinkStub, ...(renderTranslations ? { RichTranslation: false } : {}) },
      renderStubDefaultSlot,
    },
  });

  const byTestId = (wrapper: ReturnType<typeof mountWith>, id: string) => wrapper.find(`[data-testid="${ id }"]`);

  describe('heading', () => {
    it.each([
      [true, 'true', 'icon-chevron-down'],
      [false, 'false', 'icon-chevron-right'],
    ])('should toggle the workspace, saying whether it is open when %p', async(expanded, aria, icon) => {
      const wrapper = mountWith({ expanded });
      const toggle = byTestId(wrapper, 'fleet-dashboard-workspace-toggle-fleet-default');

      await toggle.trigger('click');

      expect(toggle.attributes('aria-expanded')).toBe(aria);
      expect(toggle.find('i').classes()).toContain(icon);
      expect(wrapper.emitted('toggle')).toStrictEqual([[]]);
    });

    it('should name the app bundles as many as the badges beside it count, not only the ones a badge shows', () => {
      const badges: FleetDashboardBadge[] = [
        {
          color: 'error', count: 1, query: '', pressed: true
        },
        {
          color: 'warning', count: 3, query: '', pressed: false
        },
      ];

      const wrapper = shallowMount(WorkspaceSection, {
        props: {
          workspace: workspace({ badges }), layout: 'cards', listHeaders: [], expanded: true, openBuckets: {}, canCreate: true
        },
        global: { plugins: [store], mocks: { t: (key: string, args?: { count?: number }) => `${ key } ${ args?.count }` } },
      });

      expect(wrapper.find('.counts > span').text()).toBe('fleet.dashboard.workspace.appBundles 4');
    });
  });

  describe('badges', () => {
    it('should filter the page by a badge\'s colour', async() => {
      const wrapper = mountWith();
      const error = byTestId(wrapper, 'fleet-dashboard-badge-fleet-default-error');

      await error.trigger('click');

      expect(error.text()).toBe('1');
      expect(error.classes()).toContain('error');
      expect(error.classes()).not.toContain('pressed');
      expect(error.attributes('aria-label')).toContain('fleet.dashboard.badge.error');
      expect(error.attributes('aria-pressed')).toBe('false');
      expect(wrapper.emitted('filter')).toStrictEqual([['workspace:fleet-default state:Error']]);
    });

    it('should mark the badge in use as pressed, and give the query it hands back when picked again', async() => {
      const wrapper = mountWith({
        workspace: workspace({
          badges: [{
            color: 'error', count: 1, query: 'name:web', pressed: true
          }]
        })
      });
      const error = byTestId(wrapper, 'fleet-dashboard-badge-fleet-default-error');

      await error.trigger('click');

      expect(error.classes()).toContain('pressed');
      expect(error.attributes('aria-pressed')).toBe('true');
      expect(wrapper.emitted('filter')).toStrictEqual([['name:web']]);
    });

    it('should name the badge once, with no tooltip saying it again', () => {
      const error = byTestId(mountWith(), 'fleet-dashboard-badge-fleet-default-error');

      expect(error.attributes('aria-describedby')).toBeUndefined();
      expect(error.attributes('aria-label')).toContain('fleet.dashboard.badge.error');
    });

    it('should show none when the workspace has no app bundles', () => {
      const wrapper = mountWith({
        workspace: workspace({
          appBundles: [], badges: [], buckets: [], needsAttention: false
        })
      });

      expect(wrapper.find('.badges').exists()).toBe(false);
      expect(wrapper.findComponent(RichTranslation).exists()).toBe(false);
      expect(wrapper.find('.counts').text()).toContain('fleet.dashboard.workspace.empty');
      expect(wrapper.find('.counts').text()).not.toContain('fleet.dashboard.workspace.appBundles');
      expect(wrapper.find('.workspace-body').text()).not.toContain('fleet.dashboard.workspace.empty');
    });
  });

  describe('counts sentence', () => {
    it.each([
      ['what needs attention affects, with groups', { needsAttention: true, clusterGroups: count(0, 2, null) }, 'fleet.dashboard.workspace.affecting'],
      ['what needs attention affects, without groups', { needsAttention: true, clusterGroups: count(0, 0, null) }, 'fleet.dashboard.workspace.affectingClusters'],
      ['where it is deployed', { needsAttention: false, clusterGroups: count(0, 1, null) }, 'fleet.dashboard.workspace.deployedOn'],
    ])('should say %s', (_, more, key) => {
      const sentenceOf = mountWith({ workspace: workspace(more) }).findComponent(RichTranslation);

      expect(sentenceOf.props('k')).toBe(key);
      expect(sentenceOf.props('args')).toStrictEqual({
        clusters: 1, clustersTotal: 3, groups: more.clusterGroups.count, groupsTotal: more.clusterGroups.total
      });
    });

    it('should say it is deployed on no clusters, with no link to none', () => {
      const sentenceOf = mountWith({ workspace: workspace({ needsAttention: false, clusters: count(0, 0, null) }) }).findComponent(RichTranslation);

      expect(sentenceOf.props('k')).toBe('fleet.dashboard.workspace.deployedOnNone');
    });

    it('should name the clusters a cluster filter matches instead', () => {
      const wrapper = mountWith({ workspace: workspace({ onClusters: ['prod-1', 'prod-2'] }) });
      const sentence = byTestId(wrapper, 'fleet-dashboard-counts-fleet-default');

      expect(wrapper.findComponent(RichTranslation).exists()).toBe(false);
      expect(sentence.text()).toContain('fleet.dashboard.workspace.onCluster');
    });

    it('should open the clusters and the groups it counts from buttons, as the header\'s workspace they set has no URL', async() => {
      const wrapper = mountWith({}, true);
      const clusters = byTestId(wrapper, 'fleet-dashboard-clusters-fleet-default');
      const groups = byTestId(wrapper, 'fleet-dashboard-cluster-groups-fleet-default');

      expect([clusters.element.tagName, clusters.attributes('type'), clusters.attributes('href')]).toStrictEqual(['BUTTON', 'button', undefined]);
      expect([groups.element.tagName, groups.attributes('type'), groups.attributes('href')]).toStrictEqual(['BUTTON', 'button', undefined]);

      await clusters.trigger('click');
      await groups.trigger('click');

      expect(wrapper.emitted('open-count')).toStrictEqual([[count(1, 3, CLUSTERS_LIST)], [count(1, 2, GROUPS_LIST)]]);
    });

    it('should not link a count of none', () => {
      const wrapper = mountWith({ workspace: workspace({ clusters: count(0, 3, null), clusterGroups: count(0, 2, null) }) }, true);

      expect(byTestId(wrapper, 'fleet-dashboard-clusters-fleet-default').exists()).toBe(false);
      expect(byTestId(wrapper, 'fleet-dashboard-cluster-groups-fleet-default').exists()).toBe(false);
      expect(byTestId(wrapper, 'fleet-dashboard-counts-fleet-default').text()).toBe('clusters in groups');
    });
  });

  describe('create', () => {
    it('should create an app bundle in the workspace', async() => {
      const wrapper = mountWith();

      byTestId(wrapper, 'fleet-dashboard-create-fleet-default').trigger('click');

      expect(wrapper.emitted('create')).toStrictEqual([[]]);
    });

    it('should offer it as a tertiary button', () => {
      expect(mountWith().findComponent(RcButton).props('variant')).toBe('tertiary');
    });

    it.each([
      ['closed', { expanded: false }],
      ['not allowed', { canCreate: false }],
    ])('should not offer it when %s', (_, props) => {
      expect(byTestId(mountWith(props), 'fleet-dashboard-create-fleet-default').exists()).toBe(false);
    });
  });

  describe('body', () => {
    it('should show nothing of it when closed', () => {
      const wrapper = mountWith({ expanded: false });

      expect(wrapper.find('.workspace-body').exists()).toBe(false);
      expect(wrapper.findAllComponents(AppBundleCard)).toHaveLength(0);
    });

    it('should show the open groups\' cards, and the closed groups as headings', () => {
      const wrapper = mountWith();
      const toggles = wrapper.findAll('.bucket-title button');

      expect(toggles.map((t) => t.attributes('aria-expanded'))).toStrictEqual(['true', 'false']);
      expect(toggles.map((t) => t.find('.bucket-count').text())).toStrictEqual(['1', '1']);
      expect(wrapper.findAllComponents(AppBundleCard).map((c) => c.props('appBundle').nameDisplay)).toStrictEqual(['web']);
    });

    it('should open and close the groups as the user left them', () => {
      const wrapper = mountWith({ openBuckets: { attention: false, ready: true } });

      expect(wrapper.findAllComponents(AppBundleCard).map((c) => c.props('appBundle').nameDisplay)).toStrictEqual(['api']);
    });

    it('should toggle a group', async() => {
      const wrapper = mountWith();

      await byTestId(wrapper, 'fleet-dashboard-bucket-toggle-fleet-default-attention').trigger('click');
      await byTestId(wrapper, 'fleet-dashboard-bucket-toggle-fleet-default-ready').trigger('click');

      expect(wrapper.emitted('toggle-bucket')).toStrictEqual([['attention', false], ['ready', true]]);
    });

    it('should show an ungrouped list without a heading', () => {
      const bucket: FleetDashboardBucket = {
        id: 'all', label: null, appBundles: [appBundle('web')], openByDefault: true
      };
      const wrapper = mountWith({ workspace: workspace({ buckets: [bucket] }) });

      expect(wrapper.find('.bucket-title').exists()).toBe(false);
      expect(byTestId(wrapper, 'fleet-dashboard-bucket-fleet-default-all').classes()).toContain('ungrouped');
      expect(wrapper.findAllComponents(AppBundleCard)).toHaveLength(1);
    });

    it('should open an app bundle from its card', () => {
      const wrapper = mountWith();
      const card = wrapper.findComponent(AppBundleCard);

      card.vm.$emit('open', card.props('appBundle'));

      expect(wrapper.emitted('open')).toStrictEqual([[card.props('appBundle')]]);
    });

    it('should list each open group as a table in the list layout, opening on the tab asked for', () => {
      const listHeaders = [{ name: 'state' }, { name: 'name' }];
      const wrapper = mountWith({ layout: 'list', listHeaders });
      const tables = wrapper.findAllComponents(AppBundleTable);

      expect(wrapper.findAllComponents(AppBundleCard)).toHaveLength(0);
      expect(tables.map((table) => ({
        rows: table.props('rows').map((r: FleetDashboardAppBundle) => r.nameDisplay), headers: table.props('headers'), tableKey: table.props('tableKey')
      }))).toStrictEqual([{
        rows: ['web'], headers: listHeaders, tableKey: 'fleet-default-attention'
      }]);

      tables[0].vm.$emit('open', tables[0].props('rows')[0], 'clusters');

      expect(wrapper.emitted('open')).toStrictEqual([[tables[0].props('rows')[0], 'clusters']]);
    });
  });

  describe('notices', () => {
    const notice = {
      clusterId: 'fleet-default/c-1', clusterName: 'prod-1', to: { name: 'cluster-detail' }, appBundles: 2, lastSeen: '2026-12-22T10:00:00Z', query: 'workspace:fleet-default notreadyon:prod-1'
    };
    const other = {
      ...notice, clusterId: 'fleet-default/c-2', clusterName: 'edge-2'
    };

    it('should warn of every cluster that stopped reporting in one box, a line each, and dismiss them together', () => {
      // The banner's slot holds the lines, which the stub of a shallow mount would leave out
      const wrapper = mountWith({ workspace: workspace({ notices: [notice, other] }) }, false, true);
      const banners = wrapper.findAllComponents(Banner);

      banners[0].vm.$emit('close');

      expect(banners).toHaveLength(1);
      expect(banners[0].props()).toStrictEqual(expect.objectContaining({ color: 'warning', closable: true }));
      expect(banners[0].attributes('data-testid')).toBe('fleet-dashboard-notices-fleet-default');
      expect(banners[0].findAll('li').map((li) => li.attributes('data-testid'))).toStrictEqual(['fleet-dashboard-notice-fleet-default/c-1', 'fleet-dashboard-notice-fleet-default/c-2']);
      expect(wrapper.emitted('dismiss')).toStrictEqual([[['fleet-default/c-1', 'fleet-default/c-2']]]);
    });

    it('should link to the cluster that stopped reporting, and say when it last did', () => {
      const wrapper = mountWith({ workspace: workspace({ notices: [notice] }) }, true, true);
      const banner = wrapper.findComponent(Banner);
      const link = banner.findComponent(RouterLinkStub);

      expect(link.props('to')).toStrictEqual({ name: 'cluster-detail' });
      expect(link.text()).toBe('prod-1');
      expect(banner.text()).toBe('prod-1 stopped reporting . app bundles are waiting');
      expect(banner.findComponent(LiveDate).props()).toStrictEqual(expect.objectContaining({ value: '2026-12-22T10:00:00Z', addSuffix: true }));
    });

    it('should filter the page to the app bundles waiting on the cluster from their count', async() => {
      const wrapper = mountWith({ workspace: workspace({ notices: [notice] }) }, true, true);
      const count = wrapper.find('[data-testid="fleet-dashboard-notice-filter-fleet-default/c-1"]');

      await count.trigger('click');

      expect(count.element.tagName).toBe('BUTTON');
      expect(count.text()).toBe('app bundles');
      expect(count.attributes('aria-label')).toContain('fleet.dashboard.notice.showWaiting');
      expect(wrapper.emitted('filter')).toStrictEqual([['workspace:fleet-default notreadyon:prod-1']]);
    });

    it('should show no box without a cluster to warn of', () => {
      expect(mountWith().findComponent(Banner).exists()).toBe(false);
    });

    it('should not warn while the workspace is closed', () => {
      expect(mountWith({ expanded: false, workspace: workspace({ notices: [notice] }) }).findComponent(Banner).exists()).toBe(false);
    });
  });
});
