import { shallowMount } from '@vue/test-utils';
import TargetsList from '@shell/components/fleet/FleetClusterTargets/TargetsList.vue';

describe('component: FleetTargetsList', () => {
  const clusters = [{
    name: 'c-1', nameDisplay: 'local', detailLocation: {}
  }];

  it('should title the full list as an h3 with the number of clusters', () => {
    const wrapper = shallowMount(TargetsList, { props: { clusters } });

    expect(wrapper.find('h3').text()).toStrictEqual('%fleet.clusterTargets.rules.matching.title%');
    expect(wrapper.find('h4').exists()).toBe(false);
  });

  it('should title the compact list as an h4, as part of the clusters section around it', () => {
    const wrapper = shallowMount(TargetsList, { props: { clusters, compact: true } });

    expect(wrapper.find('.compact-title h4').text()).toStrictEqual('%fleet.clusterTargets.rules.matching.selectedClusters%');
    expect(wrapper.find('h3').exists()).toBe(false);
  });
});
