import { shallowMount } from '@vue/test-utils';
import { createStore } from 'vuex';
import ActionMenu from '@shell/components/ActionMenuShell.vue';
import LiveDate from '@shell/components/formatter/LiveDate.vue';
import AppBundleCard from '@shell/components/fleet/dashboard/AppBundleCard.vue';
import AppBundleResourceBar from '@shell/components/fleet/dashboard/AppBundleResourceBar.vue';
import AppBundleSourceLink from '@shell/components/fleet/dashboard/AppBundleSourceLink.vue';
import type { FleetDashboardAppBundle } from '@shell/components/fleet/dashboard/types';

/** The card's slots, which the stub of a shallow mount would leave out */
const RcItemCard = {
  name:     'RcItemCard',
  template: `<div>
    <slot name="item-card-header-title" />
    <slot name="item-card-actions" />
    <slot name="item-card-sub-header" />
    <slot name="item-card-content" />
    <slot name="item-card-footer" />
  </div>`,
};

function appBundle(more: Partial<FleetDashboardAppBundle> = {}): FleetDashboardAppBundle {
  return {
    id:                 'fleet-default/web',
    type:               'fleet.cattle.io.gitrepo',
    kind:               'GitRepo',
    nameDisplay:        'web',
    namespace:          'fleet-default',
    metadata:           { name: 'web', namespace: 'fleet-default' },
    state:              'modified',
    stateDisplay:       'Modified',
    stateBackground:    'bg-warning',
    stateSort:          '2 Modified',
    stateDescription:   '',
    dashboardColor:     'warning',
    dashboardIcon:      'icon icon-git',
    needsAttention:     true,
    targetClusterIds:   ['fleet-default/c-1', 'fleet-default/c-2'],
    notReadyClusterIds: ['fleet-default/c-2'],
    source:             {
      value: 'https://github.com/rancher/fleet-examples', display: 'rancher/fleet-examples', showLink: true
    },
    detailLocation: { name: 'app-bundle' },
    goToEdit:       jest.fn(),
    ...more,
  };
}

describe('component: AppBundleCard', () => {
  const store = createStore({ getters: { 'i18n/t': () => (key: string) => key } });

  const mountWith = (more: Partial<FleetDashboardAppBundle> = {}) => shallowMount(AppBundleCard, {
    props:  { appBundle: appBundle(more) },
    global: { plugins: [store], stubs: { RcItemCard } },
  });

  const summary = (wrapper: ReturnType<typeof mountWith>) => wrapper.find('[data-testid="fleet-dashboard-card-summary"] span').text();

  it('should open the app bundle from its title', async() => {
    const wrapper = mountWith();
    const title = wrapper.find('[data-testid="fleet-dashboard-card-title"]');

    await title.trigger('click');

    expect(title.text()).toBe('web');
    expect(title.attributes('aria-label')).toContain('fleet.dashboard.card.open');
    expect(wrapper.emitted('open')).toStrictEqual([[wrapper.props('appBundle')]]);
  });

  it('should sum up its state and the clusters it should be ready on, leaving its resources to the bar', () => {
    const wrapper = mountWith({
      status: {
        resourceCounts: {
          desiredReady: 4, ready: 3, modified: 1
        },
        desiredReadyClusters: 5,
      }
    });

    expect(summary(wrapper)).toBe('Modified · fleet.dashboard.card.clusters-{"count":5}');
  });

  it('should count the clusters it is on when its status has no count', () => {
    expect(summary(mountWith())).toBe('Modified · fleet.dashboard.card.clusters-{"count":2}');
  });

  it('should say when it is on no cluster', () => {
    expect(summary(mountWith({ targetClusterIds: [], status: { desiredReadyClusters: 0 } }))).toBe('Modified · fleet.dashboard.card.noClusters');
  });

  it('should show when it last changed', () => {
    const wrapper = mountWith({ lastUpdateTime: '2026-12-01T10:00:00Z' });

    expect(wrapper.findComponent(LiveDate).props()).toStrictEqual(expect.objectContaining({
      value: '2026-12-01T10:00:00Z', addSuffix: true, showTooltip: true
    }));
  });

  it('should leave out the time when it has none', () => {
    expect(mountWith().findComponent(LiveDate).exists()).toBe(false);
  });

  it('should show the message of its state', () => {
    const wrapper = mountWith({ stateDescription: 'Modified (1) [Cluster fleet-default/c-2]' });

    expect(wrapper.find('[data-testid="fleet-dashboard-card-message"]').text()).toBe('Modified (1) [Cluster fleet-default/c-2]');
  });

  it('should leave out an empty message', () => {
    expect(mountWith().find('[data-testid="fleet-dashboard-card-message"]').exists()).toBe(false);
  });

  it('should hand its resource counts to the bar, none when its status has none', () => {
    const counts = { desiredReady: 1, ready: 1 };

    expect(mountWith({ status: { resourceCounts: counts } }).findComponent(AppBundleResourceBar).props('counts')).toStrictEqual(counts);
    expect(mountWith({ status: { resourceCounts: null } }).findComponent(AppBundleResourceBar).props('counts')).toStrictEqual({});
  });

  it.each([
    ['its state\'s colour', {}, 'warning'],
    ['green when Active on clusters', { dashboardColor: 'success' }, 'success'],
    ['no colour when Active on no clusters, as it has deployed nothing', {
      dashboardColor: 'success', targetClusterIds: [], status: { desiredReadyClusters: 0 }
    }, undefined],
  ])('should give the bar %s, for when no resources are counted', (_, more, color) => {
    expect(mountWith(more as Partial<FleetDashboardAppBundle>).findComponent(AppBundleResourceBar).props('color')).toBe(color);
  });

  it('should offer its actions and its source', () => {
    const wrapper = mountWith();

    expect(wrapper.findComponent(ActionMenu).props('resource')).toStrictEqual(wrapper.props('appBundle'));
    expect(wrapper.findComponent(AppBundleSourceLink).props('appBundle')).toStrictEqual(wrapper.props('appBundle'));
  });
});
