import { shallowMount } from '@vue/test-utils';
import ResourcesSummary from '@shell/components/fleet/ResourcesSummary.vue';
import CountBox from '@shell/components/CountBox.vue';
import { STATES, STATES_ENUM } from '@shell/plugins/dashboard-store/resource-class';

describe('component: ResourcesSummary', () => {
  const mountSummary = (value: Record<string, number>, props = {}) => shallowMount(ResourcesSummary, {
    props:  { value, ...props },
    global: { mocks: { $store: { getters: { 'i18n/withFallback': (key: string) => key } } } },
  });

  it.each([
    ['ready', STATES_ENUM.READY],
    ['notReady', STATES_ENUM.NOT_READY],
    ['waitApplied', STATES_ENUM.WAIT_APPLIED],
    ['modified', STATES_ENUM.MODIFIED],
    ['orphaned', STATES_ENUM.ORPHANED],
    ['missing', STATES_ENUM.MISSING],
    ['unknown', STATES_ENUM.UNKNOWN],
  ])('should give the Fleet count %p the color of the %p state', (key, state) => {
    const wrapper = mountSummary({ [key]: 1 });

    expect(wrapper.findComponent(CountBox).props('primaryColorVar')).toBe(`--sizzle-${ STATES[state].color }`);
  });

  it('should not show the desiredReady count', () => {
    const wrapper = mountSummary({ ready: 1, desiredReady: 2 });

    const names = wrapper.findAllComponents(CountBox).map((box) => box.props('name'));

    expect(names).toStrictEqual(['fleet.fleetSummary.state.ready']);
  });

  it('should keep the color of a state it does not know', () => {
    const wrapper = mountSummary({ notAState: 1 });

    expect(wrapper.findComponent(CountBox).props('primaryColorVar')).toBe(`--sizzle-${ STATES[STATES_ENUM.OTHER].color }`);
  });

  it('should keep the required states of other pages', () => {
    const wrapper = mountSummary({ error: 2 }, { stateKey: 'namespace.resourceStates', requiredStates: ['success', 'error'] });

    const boxes = wrapper.findAllComponents(CountBox).map((box) => [box.props('name'), box.props('count'), box.props('primaryColorVar')]);

    expect(boxes).toStrictEqual([
      ['namespace.resourceStates.success', 0, '--sizzle-success'],
      ['namespace.resourceStates.error', 2, `--sizzle-${ STATES[STATES_ENUM.ERROR].color }`],
    ]);
  });
});
