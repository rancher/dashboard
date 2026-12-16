import { shallowMount, type VueWrapper } from '@vue/test-utils';
import LabeledInput from '@components/Form/LabeledInput/LabeledInput.vue';
import FleetTargetOptionsSection from '@shell/components/fleet/FleetTargetOptionsSection.vue';
import { _EDIT } from '@shell/config/query-params';

describe('component: FleetTargetOptionsSection', () => {
  const field = (wrapper: VueWrapper, testid: string) => wrapper.findAllComponents(LabeledInput).find((input) => input.attributes('data-testid') === testid)!;

  it('should match snapshot', () => {
    const wrapper = shallowMount(FleetTargetOptionsSection, { props: { value: { spec: { serviceAccount: 'sa-1', namespace: 'ns-1' } }, mode: _EDIT } });

    expect(wrapper.element).toMatchSnapshot();
  });

  it('should explain the settings and link their docs', () => {
    const wrapper = shallowMount(FleetTargetOptionsSection, { props: { value: { spec: {} }, mode: _EDIT } });

    expect(wrapper.find('p').text()).toContain('%fleet.helmOp.target.clusterDeploymentDescription%');
    expect(wrapper.find('a').attributes('target')).toStrictEqual('_blank');
    expect(wrapper.findAll('.sub-description')).toHaveLength(2);
  });

  it('should show and set a HelmOp target namespace in spec.namespace', async() => {
    const value = { spec: { namespace: 'ns-1' } as Record<string, string> };
    const wrapper = shallowMount(FleetTargetOptionsSection, { props: { value, mode: _EDIT } });
    const input = field(wrapper, 'fleet-target-options-namespace');

    expect(input.props('value')).toStrictEqual('ns-1');

    input.vm.$emit('update:value', 'ns-2');
    await wrapper.vm.$nextTick();

    expect(value.spec).toStrictEqual({ namespace: 'ns-2' });
  });

  it('should show and set a GitRepo target namespace in spec.targetNamespace', async() => {
    const value = { spec: { targetNamespace: 'ns-1' } as Record<string, string> };
    const wrapper = shallowMount(FleetTargetOptionsSection, {
      props: {
        value, mode: _EDIT, namespaceField: 'targetNamespace'
      }
    });
    const input = field(wrapper, 'fleet-target-options-namespace');

    expect(input.props('value')).toStrictEqual('ns-1');

    input.vm.$emit('update:value', 'ns-2');
    await wrapper.vm.$nextTick();

    expect(value.spec).toStrictEqual({ targetNamespace: 'ns-2' });
  });

  it('should show and set the service account', async() => {
    const value = { spec: { serviceAccount: 'sa-1' } as Record<string, string> };
    const wrapper = shallowMount(FleetTargetOptionsSection, { props: { value, mode: _EDIT } });
    const input = field(wrapper, 'fleet-target-options-service-account');

    expect(input.props('value')).toStrictEqual('sa-1');

    input.vm.$emit('update:value', 'sa-2');
    await wrapper.vm.$nextTick();

    expect(value.spec).toStrictEqual({ serviceAccount: 'sa-2' });
  });
});
