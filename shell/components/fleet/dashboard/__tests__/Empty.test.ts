import { shallowMount } from '@vue/test-utils';
import Empty from '@shell/components/fleet/dashboard/Empty.vue';
import { RcButton } from '@components/RcButton';

describe('component: FleetDashboardEmpty', () => {
  it.each([
    [{ gitRepos: true, helmOps: false }],
    [{ gitRepos: false, helmOps: true }],
  ])('should link to creating an application from an outline button with %j', (permissions) => {
    const wrapper = shallowMount(Empty, { props: { permissions } });
    const button = wrapper.findComponent(RcButton);

    expect(button.props('variant')).toBe('outline');
    expect(button.props('to')).toStrictEqual({ name: 'c-cluster-fleet-application-create' });
  });

  it('should not offer to create an application without permission to', () => {
    const wrapper = shallowMount(Empty, { props: { permissions: { gitRepos: false, helmOps: false } } });

    expect(wrapper.findComponent(RcButton).exists()).toBe(false);
  });
});
