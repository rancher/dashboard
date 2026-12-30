import { shallowMount } from '@vue/test-utils';
import Github from '@shell/components/auth/login/github.vue';
import { RcButton } from '@components/RcButton';

describe('component: github login', () => {
  it('should redirect to the provider from a solid button', async() => {
    const dispatch = jest.fn();
    const wrapper = shallowMount(Github, {
      props: {
        name: 'my-provider', type: 'githubProvider', focusOnMount: false
      },
      global: { mocks: { t: (key: string) => key, $store: { dispatch } } },
    });
    const button = wrapper.findComponent(RcButton);

    await button.trigger('click');

    expect(button.props('variant')).toBe('solid');
    expect(dispatch).toHaveBeenCalledWith('auth/redirectTo', { provider: 'my-provider' });
  });
});
