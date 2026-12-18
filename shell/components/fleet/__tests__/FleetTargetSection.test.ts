import { shallowMount } from '@vue/test-utils';
import { RcSection } from '@components/RcSection';
import FleetTargetSection from '@shell/components/fleet/FleetTargetSection.vue';
import FleetClusterTargets from '@shell/components/fleet/FleetClusterTargets/index.vue';
import { _CREATE } from '@shell/config/query-params';

describe('component: FleetTargetSection', () => {
  const targets = [{ clusterName: 'local' }];
  const mountSection = (props = {}) => shallowMount(FleetTargetSection, {
    props: {
      title: 'Deploy To',
      value: {
        metadata: { namespace: 'fleet-local' }, spec: { targets }, targetClusters: []
      },
      realMode: _CREATE,
      ...props,
    },
    global: { renderStubDefaultSlot: true },
  });

  it('should show its title as a heading of the page', () => {
    const section = mountSection().findComponent(RcSection);

    expect(section.props('title')).toStrictEqual('Deploy To');
    expect(section.props('headingLevel')).toStrictEqual(2);
  });

  it('should give the cluster picker the targets and the workspace', () => {
    const picker = mountSection({ targetsCreated: 'all' }).findComponent(FleetClusterTargets);

    expect(picker.props('targets')).toStrictEqual(targets);
    expect(picker.props('namespace')).toStrictEqual('fleet-local');
    expect(picker.props('mode')).toStrictEqual(_CREATE);
    expect(picker.props('created')).toStrictEqual('all');
  });

  it('should pass on the targets and the mode the picker reports', () => {
    const wrapper = mountSection();
    const picker = wrapper.findComponent(FleetClusterTargets);

    picker.vm.$emit('update:value', [{ clusterGroup: 'group' }]);
    picker.vm.$emit('created', 'none');

    expect(wrapper.emitted('update:targets')).toStrictEqual([[[{ clusterGroup: 'group' }]]]);
    expect(wrapper.emitted('created')).toStrictEqual([['none']]);
  });
});
