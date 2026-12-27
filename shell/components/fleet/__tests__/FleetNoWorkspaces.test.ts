import { shallowMount } from '@vue/test-utils';
import FleetNoWorkspaces from '@shell/components/fleet/FleetNoWorkspaces.vue';
import { RcButton } from '@components/RcButton';
import { FLEET } from '@shell/config/types';

describe('component: FleetNoWorkspaces', () => {
  it('should link to creating a workspace from an outline button', () => {
    const wrapper = shallowMount(FleetNoWorkspaces, { props: { canView: true } });
    const button = wrapper.findComponent(RcButton);

    expect(button.props('variant')).toBe('outline');
    expect(button.props('to')).toMatchObject({ params: { resource: FLEET.WORKSPACE } });
  });

  it('should not offer to create a workspace to a user who cannot view them', () => {
    const wrapper = shallowMount(FleetNoWorkspaces, { props: { canView: false } });

    expect(wrapper.findComponent(RcButton).exists()).toBe(false);
  });
});
