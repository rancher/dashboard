import { shallowMount } from '@vue/test-utils';
import ValueFromResource from '@shell/components/form/ValueFromResource.vue';
import { _EDIT } from '@shell/config/query-params';

describe('component: ValueFromResource', () => {
  it('renders remove as a link RcButton and emits remove on click', async() => {
    const wrapper = shallowMount(ValueFromResource, {
      props: {
        mode:  _EDIT,
        value: { name: 'MY_VAR', value: 'foo' },
      },
      global: {
        stubs: { RcButton: false },
        mocks: {
          t:      (key: string) => key,
          $store: { getters: { 'i18n/t': (key: string) => key } },
        },
      },
    });

    const removeButton = wrapper.get('.remove button');

    expect(removeButton.classes()).toContain('rc-button');
    expect(removeButton.classes()).toContain('variant-link');

    await removeButton.trigger('click');

    expect(wrapper.emitted('remove')).toHaveLength(1);
  });
});
