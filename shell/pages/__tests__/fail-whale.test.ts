import { shallowMount } from '@vue/test-utils';
import FailWhalePage from '@shell/pages/fail-whale.vue';
import FailWhale from '@shell/components/FailWhale';
import { RcButton } from '@components/RcButton';

describe('page: fail-whale', () => {
  it('should offer to go back to the previous page from an outline button', async() => {
    const push = jest.fn();
    const wrapper = shallowMount(FailWhalePage as any, {
      global: {
        renderStubDefaultSlot: true,
        mocks:                 {
          $store: {
            state: {
              error: new Error('broken'), cameFromError: true, managementReady: true
            },
            getters: {
              isSingleProduct: undefined, showTopLevelMenu: false, 'management/all': () => [], 'prefs/theme': 'light'
            },
          },
          $config: { rancherEnv: 'desktop' },
          $router: { push, resolve: () => ({ href: '/home' }) },
        },
        stubs: { FailWhale: { template: '<div><slot name="actions" /></div>' } },
      },
    });

    await wrapper.setData({ previousRoute: { fullPath: '/previous' } });

    const [home, previous] = wrapper.findComponent(FailWhale).findAllComponents(RcButton);

    await previous.trigger('click');

    expect(home.props('variant')).toBe('solid');
    expect(previous.props('variant')).toBe('outline');
    expect(push).toHaveBeenCalledWith('/previous');
  });
});
