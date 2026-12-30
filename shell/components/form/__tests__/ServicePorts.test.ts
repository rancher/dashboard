import { shallowMount } from '@vue/test-utils';
import ServicePorts from '@shell/components/form/ServicePorts.vue';
import { _EDIT } from '@shell/config/query-params';

describe('component: ServicePorts', () => {
  it('renders add and remove buttons as RcButton and updates rows on click', async() => {
    const wrapper = shallowMount(ServicePorts, {
      props: {
        mode:  _EDIT,
        value: [{
          name: 'http', port: 80, targetPort: 8080, protocol: 'TCP'
        }],
      },
      global: {
        stubs: { RcButton: false, t: true },
        mocks: { t: (key: string) => key },
      },
    });

    const removeButton = wrapper.get('.remove button');

    expect(removeButton.classes()).toContain('rc-button');
    expect(removeButton.classes()).toContain('variant-link');

    const addButton = wrapper.get('.footer button.add');

    expect(addButton.classes()).toContain('rc-button');
    expect(addButton.classes()).toContain('variant-secondary');
    expect(addButton.classes()).toContain('btn-large');

    await addButton.trigger('click');
    expect(wrapper.findAll('.ports-row')).toHaveLength(2);

    await wrapper.get('.remove button').trigger('click');
    expect(wrapper.findAll('.ports-row')).toHaveLength(1);
  });
});
