import { mount } from '@vue/test-utils';
import Footer from '@shell/components/form/Footer.vue';
import { _EDIT, _VIEW } from '@shell/config/query-params';

describe('component: Footer', () => {
  it('renders cancel as a large outline RcButton and emits done on click', async() => {
    const wrapper = mount(Footer, {
      props:  { mode: _EDIT },
      global: {
        stubs: {
          AsyncButton: true,
          Banner:      true,
          t:           true,
        },
      },
    });

    const cancelButton = wrapper.get('[data-testid="footer-cancel"]');

    expect(cancelButton.classes()).toContain('rc-button');
    expect(cancelButton.classes()).toContain('variant-secondary');
    expect(cancelButton.classes()).toContain('btn-large');
    expect(cancelButton.attributes('type')).toBe('button');

    await cancelButton.trigger('click');

    expect(wrapper.emitted('done')).toHaveLength(1);
  });

  it('hides the footer in view mode', () => {
    const wrapper = mount(Footer, {
      props:  { mode: _VIEW },
      global: {
        stubs: {
          AsyncButton: true,
          Banner:      true,
          t:           true,
        },
      },
    });

    expect(wrapper.find('[data-testid="footer-cancel"]').exists()).toBe(false);
  });
});
