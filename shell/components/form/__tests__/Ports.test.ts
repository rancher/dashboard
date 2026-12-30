import { shallowMount } from '@vue/test-utils';
import Ports from '@shell/components/form/Ports.vue';
import { _EDIT } from '@shell/config/query-params';

describe('component: Ports', () => {
  it('renders add and remove buttons as RcButton and updates rows on click', async() => {
    const wrapper = shallowMount(Ports, {
      props: {
        mode:  _EDIT,
        value: [{ name: 'http', containerPort: 80 }],
      },
      global: { stubs: { RcButton: false } },
    });

    const removeButton = wrapper.get('td.remove button');

    expect(removeButton.classes()).toContain('rc-button');
    expect(removeButton.classes()).toContain('variant-link');

    const addButton = wrapper.get('.footer button.add');

    expect(addButton.classes()).toContain('rc-button');
    expect(addButton.classes()).toContain('variant-secondary');
    expect(addButton.classes()).toContain('btn-large');

    await addButton.trigger('click');
    expect(wrapper.findAll('tbody tr')).toHaveLength(2);

    await wrapper.get('td.remove button').trigger('click');
    expect(wrapper.findAll('tbody tr')).toHaveLength(1);
  });
});
