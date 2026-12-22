import { shallowMount } from '@vue/test-utils';
import { createStore } from 'vuex';
import ProgressBarMulti from '@shell/components/ProgressBarMulti.vue';
import StateDot from '@shell/components/StateDot/index.vue';
import AppBundleResourceBar from '@shell/components/fleet/dashboard/AppBundleResourceBar.vue';
import type { FleetDashboardColor } from '@shell/components/fleet/dashboard/types';

describe('component: AppBundleResourceBar', () => {
  const store = createStore({ getters: { 'i18n/t': () => (key: string) => key } });

  const mountWith = (counts: Record<string, number>, color?: FleetDashboardColor) => shallowMount(AppBundleResourceBar, {
    props:  { counts, color },
    global: { plugins: [store] },
  });

  it('should show the resources by state, worst first, leaving out the desired counts and the empty states', () => {
    const wrapper = mountWith({
      desiredReady: 6, ready: 3, waitApplied: 1, modified: 2, missing: 0
    });

    expect(wrapper.findComponent(ProgressBarMulti).props('values')).toStrictEqual([
      {
        key: 'modified', color: 'warning', value: 2, label: 'Modified', bg: 'bg-warning'
      },
      {
        key: 'waitApplied', color: 'info', value: 1, label: 'Wait Applied', bg: 'bg-info'
      },
      {
        key: 'ready', color: 'success', value: 3, label: 'Ready', bg: 'bg-success'
      },
    ]);
    expect(wrapper.findComponent(ProgressBarMulti).props('colorKey')).toBe('bg');
  });

  it('should name the worst state as what the resources are, and the others by state, each with its count and dot', () => {
    const wrapper = mountWith({
      desiredReady: 4, ready: 3, notReady: 1
    });
    const items = wrapper.findAll('li');

    expect(items).toHaveLength(2);
    expect(items[0].text()).toContain('fleet.dashboard.card.resourcesOfState');
    expect(items[0].text()).not.toContain('Not Ready');
    expect(items[0].find('.count').text()).toBe('1');
    expect(items[1].text()).toContain('Ready:');
    expect(items[1].find('.count').text()).toBe('3');
    expect(wrapper.findAllComponents(StateDot).map((dot) => dot.props('color'))).toStrictEqual(['warning', 'success']);
  });

  it('should keep states of one colour in name order', () => {
    const wrapper = mountWith({ orphaned: 1, modified: 1 });

    expect((wrapper.findComponent(ProgressBarMulti).props('values') as { key: string }[]).map((p) => p.key)).toStrictEqual(['modified', 'orphaned']);
  });

  it('should draw one state as a solid bar of its colour, as ProgressBarMulti fades a bar that is all green', () => {
    const wrapper = mountWith({ desiredReady: 3, ready: 3 });

    expect(wrapper.findComponent(ProgressBarMulti).exists()).toBe(false);
    expect(wrapper.find('.bar.solid').classes()).toContain('bg-success');
    expect(wrapper.findAll('li')).toHaveLength(1);
  });

  it.each([
    ['there are no counts', {}],
    ['every state is empty', { desiredReady: 3, ready: 0 }],
  ])('should show a bar of the colour it is given, with no legend, when %s', (_, counts) => {
    const wrapper = mountWith(counts, 'error');

    expect(wrapper.find('[data-testid="fleet-dashboard-resource-bar-empty"]').exists()).toBe(true);
    expect(wrapper.find('.bar.solid').classes()).toContain('bg-error');
    expect(wrapper.find('li').exists()).toBe(false);
  });

  it('should show just the grey track with no resources and no colour', () => {
    expect(mountWith({}).find('.bar.solid').classes()).toContain('track');
  });
});
