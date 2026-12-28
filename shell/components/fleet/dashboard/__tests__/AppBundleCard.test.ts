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

/** RcItemCard's wrapper for its action menu, which draws the menu's button as the design does */
const RcItemCardAction = { name: 'RcItemCardAction', template: '<div class="card-action"><slot /></div>' };

function appBundle(more: Partial<FleetDashboardAppBundle> = {}): FleetDashboardAppBundle {
  return {
    id:                 'fleet-default/web',
    _key:               'uid-web',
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
    global: { plugins: [store], stubs: { RcItemCard, RcItemCardAction } },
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
      value: '2026-12-01T10:00:00Z', addSuffix: true, showTooltip: true, wholeUnits: true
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
    ['warning', 'warning'],
    ['error', 'error'],
    ['success', 'success'],
    ['disabled', 'unknown'],
  ])('should put a dot of its state\'s colour, %s, before the state, as the bar counts its resources\' states', (color, bar) => {
    const dot = mountWith({ dashboardColor: color } as Partial<FleetDashboardAppBundle>).find('[data-testid="fleet-dashboard-card-summary"] .state .dot');

    expect(dot.attributes('style')).toBe(`background-color: var(--rc-bar-status-${ bar });`);
    expect(dot.attributes('aria-hidden')).toBe('true');
  });

  it('should offer its actions in the card\'s own action wrapper, and its source', () => {
    const wrapper = mountWith();

    expect(wrapper.find('.card-action').findComponent(ActionMenu).props('resource')).toStrictEqual(wrapper.props('appBundle'));
    expect(wrapper.findComponent(AppBundleSourceLink).props('appBundle')).toStrictEqual(wrapper.props('appBundle'));
  });

  it.each([
    ['', false],
    ['image not found', true],
  ])('should space the source as the design does after a message %p', (stateDescription, afterMessage) => {
    expect(mountWith({ stateDescription }).findComponent(AppBundleSourceLink).classes('after-message')).toBe(afterMessage);
  });
});
