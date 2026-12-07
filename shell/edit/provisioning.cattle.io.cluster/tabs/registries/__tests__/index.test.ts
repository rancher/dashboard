import { shallowMount } from '@vue/test-utils';
import { _CREATE } from '@shell/config/query-params';
import { clone } from '@shell/utils/object';
import { PROV_CLUSTER } from '@shell/edit/provisioning.cattle.io.cluster/__tests__/utils/cluster';
import Registries from '@shell/edit/provisioning.cattle.io.cluster/tabs/registries/index.vue';
import RegistryMirrors from '@shell/edit/provisioning.cattle.io.cluster/tabs/registries/RegistryMirrors.vue';
import RegistryConfigs from '@shell/edit/provisioning.cattle.io.cluster/tabs/registries/RegistryConfigs.vue';

describe('component: Registries tab', () => {
  const mountComponent = () => {
    return shallowMount(Registries, {
      props: {
        registerBeforeHook:              jest.fn(),
        mode:                            _CREATE,
        value:                           clone(PROV_CLUSTER),
        showCustomRegistryInput:         false,
        showCustomRegistryAdvancedInput: true,
      },
      global: {
        stubs: { AdvancedSection: { template: '<div><slot /></div>' } },
        mocks: { $store: { getters: { 'i18n/t': jest.fn((key: string) => key) } } },
      },
    });
  };

  it('should combine validation state from RegistryMirrors and RegistryConfigs', () => {
    const wrapper = mountComponent();
    const mirrors = wrapper.findComponent(RegistryMirrors);
    const configs = wrapper.findComponent(RegistryConfigs);

    mirrors.vm.$emit('validation-changed', false);
    expect(wrapper.emitted('registry-validation-changed')).toStrictEqual([[false]]);

    configs.vm.$emit('validation-changed', false);
    expect(wrapper.emitted('registry-validation-changed')).toStrictEqual([[false], [false]]);

    mirrors.vm.$emit('validation-changed', true);
    expect(wrapper.emitted('registry-validation-changed')).toStrictEqual([[false], [false], [false]]);

    configs.vm.$emit('validation-changed', true);
    expect(wrapper.emitted('registry-validation-changed')).toStrictEqual([[false], [false], [false], [true]]);

    mirrors.vm.$emit('validation-changed', false);
    expect(wrapper.emitted('registry-validation-changed')).toStrictEqual([[false], [false], [false], [true], [false]]);

    configs.vm.$emit('validation-changed', true);
    expect(wrapper.emitted('registry-validation-changed')).toStrictEqual([[false], [false], [false], [true], [false], [false]]);
  });
});
