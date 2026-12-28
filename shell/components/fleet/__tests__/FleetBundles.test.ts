import { shallowMount } from '@vue/test-utils';
import FleetBundles from '@shell/components/fleet/FleetBundles.vue';
import ResourceTable from '@shell/components/ResourceTable.vue';

const getters: Record<string, unknown> = {
  'i18n/t':               (key: string) => key,
  'management/schemaFor': () => ({ id: 'fleet.cattle.io.bundle' }),
  currentProduct:         { inStore: 'management' },
};

const mountBundles = (props: Record<string, unknown>) => shallowMount(FleetBundles, {
  props,
  global: {
    mocks: {
      $store: {
        getters:  new Proxy(getters, { get: (known, key: string) => (key in known ? known[key] : () => undefined) }),
        dispatch: jest.fn(),
      },
      $fetchState: { pending: false },
      $route:      { query: {}, params: {} },
    },
  },
});

describe('component: FleetBundles', () => {
  it('should let the selected workspaces filter the bundles of the list', () => {
    const wrapper = mountBundles({ resource: 'fleet.cattle.io.bundle' });

    expect(wrapper.findComponent(ResourceTable).props('ignoreFilter')).toBe(false);
  });

  it('should show every bundle of the resource it belongs to, whatever workspaces are selected', () => {
    const wrapper = mountBundles({ value: { metadata: { name: 'repo', namespace: 'team-a' }, bundles: [] } });

    expect(wrapper.findComponent(ResourceTable).props('ignoreFilter')).toBe(true);
  });
});
