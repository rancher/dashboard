import { shallowMount } from '@vue/test-utils';
import Tolerations from '@shell/components/form/Tolerations.vue';
import { _EDIT } from '@shell/config/query-params';

describe('component: Tolerations', () => {
  it('renders add and remove buttons as RcButton and updates rules on click', async() => {
    const wrapper = shallowMount(Tolerations, {
      props: {
        mode:  _EDIT,
        value: [{
          key: 'node', operator: 'Equal', value: 'true', effect: 'NoSchedule'
        }],
      },
      global: {
        stubs: { RcButton: false, t: true },
        mocks: {
          t:      (key: string) => key,
          $store: { getters: { 'i18n/t': (key: string) => key } },
        },
      },
    });

    const removeButton = wrapper.get('[data-testid="toleration-remove-index0"]');

    expect(removeButton.classes()).toContain('rc-button');
    expect(removeButton.classes()).toContain('variant-link');

    const addButton = wrapper.get('[data-testid="add-toleration-btn"]');

    expect(addButton.classes()).toContain('rc-button');
    expect(addButton.classes()).toContain('variant-secondary');
    expect(addButton.classes()).toContain('btn-large');

    await addButton.trigger('click');
    expect(wrapper.findAll('.rule')).toHaveLength(2);

    await wrapper.get('[data-testid="toleration-remove-index0"]').trigger('click');
    expect(wrapper.findAll('.rule')).toHaveLength(1);
  });
});
