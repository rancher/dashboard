import { mount } from '@vue/test-utils';
import ButtonMultiAction from '@shell/components/ButtonMultiAction.vue';

describe('buttonMultiAction.vue', () => {
  it('renders correct classes when props are provided', () => {
    const wrapper = mount(ButtonMultiAction, {
      props: {
        borderless: true,
        invisible:  true,
      },
    });

    expect(wrapper.find('button').classes()).toContain('variant-ghost');
    expect(wrapper.find('button').classes()).toContain('borderless');
    expect(wrapper.find('button').classes()).toContain('invisible');
  });

  it('renders correct classes when props are absent', () => {
    const wrapper = mount(ButtonMultiAction);

    expect(wrapper.find('button').classes()).toContain('variant-secondary');
    expect(wrapper.find('button').classes()).not.toContain('borderless');
    expect(wrapper.find('button').classes()).not.toContain('invisible');
  });

  it('emits click event when button is clicked', () => {
    const wrapper = mount(ButtonMultiAction);

    wrapper.find('button').trigger('click');

    expect(wrapper.emitted('click')).toBeTruthy();
  });
});
