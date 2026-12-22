import { shallowMount } from '@vue/test-utils';
import WorkloadPorts from '@shell/components/form/WorkloadPorts.vue';
import { _EDIT } from '@shell/config/query-params';

describe('component: WorkloadPorts', () => {
  it('renders add host, remove, and add port buttons as RcButton', async() => {
    const wrapper = shallowMount(WorkloadPorts, {
      props: {
        mode:  _EDIT,
        value: [{
          name: 'http', containerPort: 80, protocol: 'TCP'
        }],
      },
      global: {
        stubs: {
          RcButton:     false,
          LabeledInput: { template: '<input />', methods: { focus: jest.fn() } },
        },
        mocks: {
          t:      (key: string) => key,
          $store: {
            getters: {
              'i18n/t':            (key: string) => key,
              'cluster/all':       () => [],
              'cluster/schemaFor': () => ({}),
              'management/byId':   () => null,
              currentCluster:      { provClusterId: 'test' },
              'features/get':      () => false,
            },
          },
        },
      },
    });

    const addHostButton = wrapper.get('.add-host button');

    expect(addHostButton.classes()).toContain('rc-button');
    expect(addHostButton.classes()).toContain('variant-secondary');
    expect(addHostButton.classes()).toContain('btn-medium');

    const removeButton = wrapper.get('.remove button');

    expect(removeButton.classes()).toContain('rc-button');
    expect(removeButton.classes()).toContain('variant-link');

    const addPortButton = wrapper.get('.footer button.add');

    expect(addPortButton.classes()).toContain('rc-button');
    expect(addPortButton.classes()).toContain('variant-secondary');
    expect(addPortButton.classes()).toContain('btn-large');

    await addHostButton.trigger('click');
    expect(wrapper.find('.add-host').exists()).toBe(false);

    await addPortButton.trigger('click');
    expect(wrapper.findAll('.ports-row')).toHaveLength(2);

    await wrapper.get('.remove button').trigger('click');
    expect(wrapper.findAll('.ports-row')).toHaveLength(1);
  });
});
