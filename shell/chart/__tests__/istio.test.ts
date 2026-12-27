import { shallowMount } from '@vue/test-utils';
import Istio from '@shell/chart/istio.vue';
import FileSelector from '@shell/components/form/FileSelector';

describe('chart: istio', () => {
  it('should read an overlay file from a solid button', () => {
    const wrapper = shallowMount(Istio, {
      props: {
        value: {
          pilot: {}, kiali: {}, tracing: {}
        }
      },
      global: { mocks: { $store: { getters: { currentCluster: {}, 'i18n/t': (key: string) => key } } } },
    });

    expect(wrapper.findComponent(FileSelector).props('variant')).toBe('solid');
  });
});
