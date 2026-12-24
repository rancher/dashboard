import { shallowMount } from '@vue/test-utils';
import { createStore } from 'vuex';
import { RcSegmentationBar } from '@components/RcSegmentationBar';
import type { RcSegment } from '@components/RcSegmentationBar';
import AppBundleResourceBar from '@shell/components/fleet/dashboard/AppBundleResourceBar.vue';

describe('component: AppBundleResourceBar', () => {
  const mountWith = (counts: Record<string, number>, { compact = false, translated = false } = {}) => shallowMount(AppBundleResourceBar, {
    props:  { counts, compact },
    global: { plugins: [createStore({ getters: { 'i18n/t': () => (key: string) => key, 'i18n/exists': () => () => translated } })] },
  });

  const segments = (wrapper: ReturnType<typeof mountWith>) => wrapper.findComponent(RcSegmentationBar).props('segments') as (RcSegment & { key: string })[];

  it('should show the resources by state, worst first, leaving out the desired counts and the empty states', () => {
    const wrapper = mountWith({
      desiredReady: 6, ready: 3, waitApplied: 1, modified: 2, missing: 0
    });

    expect(segments(wrapper)).toStrictEqual([
      {
        key: 'modified', value: 2, color: 'warning', label: 'Modified', dot: 'var(--rc-bar-status-warning)'
      },
      {
        key: 'waitApplied', value: 1, color: 'info', label: 'Wait Applied', dot: 'var(--rc-bar-status-info)'
      },
      {
        key: 'ready', value: 3, color: 'success', label: 'Ready', dot: 'var(--rc-bar-status-success)'
      },
    ]);
  });

  it('should colour missing resources as an error and unknown ones grey, as the design does', () => {
    const wrapper = mountWith({
      ready: 1, unknown: 1, waitApplied: 1, notReady: 1, missing: 1
    });

    expect(segments(wrapper).map(({ key, color }) => [key, color])).toStrictEqual([
      ['missing', 'error'],
      ['notReady', 'warning'],
      ['unknown', 'unknown'],
      ['waitApplied', 'info'],
      ['ready', 'success'],
    ]);
  });

  it('should name the worst state as what the resources are, and the others by state, each with its count and dot', () => {
    const wrapper = mountWith({
      desiredReady: 4, ready: 3, notReady: 1
    }, { translated: true });
    const items = wrapper.findAll('li');

    expect(items).toHaveLength(2);
    expect(items[0].text()).toContain('fleet.dashboard.card.resourcesOfState');
    expect(segments(wrapper)[0]).toStrictEqual(expect.objectContaining({ key: 'notReady', label: 'fleet.dashboard.card.resourceState.notReady' }));
    expect(items[0].find('.count').text()).toBe('1');
    expect(items[1].text()).toContain('fleet.dashboard.card.resourceState.ready:');
    expect(items[1].find('.count').text()).toBe('3');
    expect(wrapper.findAll('.dot').map((dot) => dot.attributes('style'))).toStrictEqual([
      'background-color: var(--rc-bar-status-warning);',
      'background-color: var(--rc-bar-status-success);',
    ]);
  });

  it('should keep states of one colour in name order', () => {
    expect(segments(mountWith({ orphaned: 1, modified: 1 })).map((p) => p.key)).toStrictEqual(['modified', 'orphaned']);
  });

  it('should leave the bar to the legend for a screen reader', () => {
    expect(mountWith({ ready: 1 }).find('.bar').attributes('aria-hidden')).toBe('true');
  });

  it.each([
    ['there are no counts', {}],
    ['every state is empty', { desiredReady: 3, ready: 0 }],
  ])('should show an empty bar that says there are no resources when %s', (_, counts) => {
    const wrapper = mountWith(counts);

    expect(wrapper.find('[data-testid="fleet-dashboard-resource-bar-empty"]').exists()).toBe(true);
    expect(segments(wrapper)).toStrictEqual([]);
    expect(wrapper.find('li').exists()).toBe(false);
    expect(wrapper.find('.legend').text()).toContain('fleet.dashboard.card.noResources');
  });

  it.each([
    ['resources', { ready: 2, notReady: 1 }],
    ['no resources', {}],
  ])('should show just the bar when compact, with %s', (_, counts) => {
    const wrapper = mountWith(counts, { compact: true });

    expect(wrapper.findComponent(RcSegmentationBar).exists()).toBe(true);
    expect(wrapper.find('.legend').exists()).toBe(false);
    expect(wrapper.find('.bar').attributes('aria-hidden')).toBeUndefined();
  });
});
