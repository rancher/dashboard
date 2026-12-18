import { shallowMount } from '@vue/test-utils';
import DetailClusterGroup from '@shell/detail/fleet.cattle.io.clustergroup.vue';
import FleetClusters from '@shell/components/fleet/FleetClusters.vue';

describe('view: fleet.cattle.io.clustergroup', () => {
  it('should list every cluster the group targets, whatever workspaces are selected', () => {
    const targetClusters = [{ id: 'team-a/c-1' }];
    const wrapper = shallowMount(DetailClusterGroup, {
      props:  { value: { status: { resourceCounts: {} }, targetClusters } },
      global: {
        mocks: {
          $store:      { getters: { 'management/schemaFor': () => ({ id: 'fleet.cattle.io.cluster' }) } },
          $fetchState: { pending: false },
        },
        stubs: {
          ResourceTabs: { template: '<div><slot /></div>' },
          Tab:          { template: '<div><slot /></div>' },
        },
      },
    });
    const clusters = wrapper.findComponent(FleetClusters);

    expect(clusters.props('rows')).toStrictEqual(targetClusters);
    expect(clusters.props('ignoreFilter')).toBe(true);
  });
});
