import { shallowMount } from '@vue/test-utils';
import { createStore } from 'vuex';
import AppBundleResourceBar from '@shell/components/fleet/dashboard/AppBundleResourceBar.vue';
import AppBundleSourceLink from '@shell/components/fleet/dashboard/AppBundleSourceLink.vue';
import AppBundleTable from '@shell/components/fleet/dashboard/AppBundleTable.vue';
import type { FleetDashboardAppBundle } from '@shell/components/fleet/dashboard/types';

/** The cells the page fills in, for each row, which the stub of a shallow mount would leave out */
const SortableTable = {
  name:     'SortableTable',
  props:    ['rows', 'headers', 'keyField', 'paging', 'componentTestid', 'defaultSortBy', 'search', 'tableActions', 'rowActions', 'subRows'],
  template: `<div>
    <div v-for="row in rows" :key="row.id" class="row">
      <div class="name"><slot name="cell:name" :row="row" /></div>
      <div class="source"><slot name="cell:source" :row="row" /></div>
      <div class="clusters"><slot name="cell:clustersReady" :row="row" /></div>
      <div class="resources"><slot name="cell:resources" :row="row" /></div>
    </div>
  </div>`,
};

function appBundle(name: string, status: FleetDashboardAppBundle['status'] = {}): FleetDashboardAppBundle {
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
    status,
    detailLocation: { name: 'app-bundle' },
    goToEdit:       jest.fn(),
  };
}

describe('component: AppBundleTable', () => {
  const store = createStore({ getters: { 'i18n/t': () => (key: string) => key } });
  const headers = [{ name: 'state' }, { name: 'name' }];

  const mountWith = (rows: FleetDashboardAppBundle[]) => shallowMount(AppBundleTable, {
    props: {
      rows, headers, tableKey: 'fleet-default-attention'
    },
    global: { plugins: [store], stubs: { SortableTable } },
  });

  it('should list the rows with the page\'s columns, sorted by state', () => {
    const rows = [appBundle('web')];
    const table = mountWith(rows).findComponent(SortableTable);

    expect(table.props()).toStrictEqual(expect.objectContaining({
      rows, headers, keyField: '_key', paging: false, defaultSortBy: 'state', search: false, componentTestid: 'fleet-dashboard-list-fleet-default-attention'
    }));
  });

  it('should not offer to pick rows, as the table would have no actions to offer for them', () => {
    expect(mountWith([appBundle('web')]).findComponent(SortableTable).props('tableActions')).toBe(false);
  });

  it('should name the source on one line, as the cards do', () => {
    const row = appBundle('web');

    expect(mountWith([row]).findComponent(AppBundleSourceLink).props()).toStrictEqual({ appBundle: row, plain: true });
  });

  it('should page a long list', () => {
    const rows = Array.from({ length: 51 }, (_, i) => appBundle(`app-${ i }`));

    expect(mountWith(rows).findComponent(SortableTable).props('paging')).toBe(true);
  });

  it('should open an app bundle from its name', async() => {
    const row = appBundle('web');
    const wrapper = mountWith([row]);
    const name = wrapper.find('[data-testid="fleet-dashboard-list-name"]');

    await name.trigger('click');

    expect(name.text()).toBe('web');
    expect(wrapper.emitted('open')).toStrictEqual([[row]]);
  });

  it('should open an app bundle on its clusters from its ready count, which reads as a link however many are ready', async() => {
    const row = appBundle('web', { readyClusters: 1, desiredReadyClusters: 3 });
    const wrapper = mountWith([row]);
    const clusters = wrapper.find('[data-testid="fleet-dashboard-list-clusters"]');

    await clusters.trigger('click');

    expect(clusters.text()).toBe('1/3');
    expect(clusters.classes()).toStrictEqual(['cell-link']);
    expect(clusters.attributes('aria-label')).toContain('fleet.dashboard.list.openClusters');
    expect(wrapper.emitted('open')).toStrictEqual([[row, 'clusters']]);
  });

  it('should show every cluster ready the same way', () => {
    const clusters = mountWith([appBundle('web', { readyClusters: 2, desiredReadyClusters: 2 })]).find('[data-testid="fleet-dashboard-list-clusters"]');

    expect(clusters.text()).toBe('2/2');
    expect(clusters.classes()).toStrictEqual(['cell-link']);
  });

  it('should show a dash where it should be on no cluster', () => {
    const wrapper = mountWith([appBundle('web', { desiredReadyClusters: 0 })]);

    expect(wrapper.find('[data-testid="fleet-dashboard-list-clusters"]').exists()).toBe(false);
    expect(wrapper.find('.clusters').text()).toBe('—');
  });

  it('should show the ready resources with the cards\' bar, without its legend', () => {
    const resourceCounts = {
      desiredReady: 4, ready: 3, modified: 1, missing: 0
    };
    const wrapper = mountWith([appBundle('web', { resourceCounts })]);

    expect(wrapper.findComponent(AppBundleResourceBar).props()).toStrictEqual({ counts: resourceCounts, compact: true });
    expect(wrapper.find('.resources').text()).toContain('fleet.dashboard.list.resourcesReady');
  });

  it('should show a dash where there are no resources', () => {
    const wrapper = mountWith([appBundle('web', { resourceCounts: null })]);

    expect(wrapper.findComponent(AppBundleResourceBar).exists()).toBe(false);
    expect(wrapper.find('.resources').text()).toBe('—');
  });
});
