import { shallowMount } from '@vue/test-utils';
import EnvVars from '@shell/components/form/EnvVars.vue';
import { _EDIT, _VIEW } from '@shell/config/query-params';

describe('component: EnvVars', () => {
  const defaultProps = {
    mode:       _EDIT,
    configMaps: [],
    secrets:    [],
    value:      {},
  };

  it('renders the add button as a large outline RcButton and adds a row on click', async() => {
    const wrapper = shallowMount(EnvVars, {
      props:  defaultProps,
      global: {
        stubs: { RcButton: false },
        mocks: { t: (key: string) => key },
      },
    });

    const addButton = wrapper.get('[data-testid="add-env-var"]');

    expect(addButton.classes()).toContain('rc-button');
    expect(addButton.classes()).toContain('variant-secondary');
    expect(addButton.classes()).toContain('btn-large');
    expect(addButton.classes()).toContain('add');
    expect(addButton.text()).toBe('workload.container.command.addEnvVar');

    await addButton.trigger('click');

    expect(wrapper.findAll('[data-testid^="env-var-row-"]')).toHaveLength(1);
  });

  it('hides the add button in view mode', () => {
    const wrapper = shallowMount(EnvVars, {
      props:  { ...defaultProps, mode: _VIEW },
      global: {
        stubs: { RcButton: false },
        mocks: { t: (key: string) => key },
      },
    });

    expect(wrapper.find('[data-testid="add-env-var"]').exists()).toBe(false);
  });
});
