import { shallowMount } from '@vue/test-utils';
import { createStore } from 'vuex';
import CertificatesSection from '../CertificatesSection.vue';
import { RcButton } from '@components/RcButton';

describe('component: CertificatesSection', () => {
  it('should offer to create the first certificate from a solid button', () => {
    const createRoute = { name: 'create-certificate' };
    const wrapper = shallowMount(CertificatesSection, {
      props: {
        summary:              {} as any,
        expiringSoon:         [],
        hasCertificates:      false,
        createRoute,
        resetNamespaceFilter: jest.fn(),
      },
      global: { plugins: [createStore({ getters: { 'i18n/t': () => (key: string) => key } })] },
    });
    const button = wrapper.findComponent(RcButton);

    expect(button.props('variant')).toBe('solid');
    expect(button.props('to')).toStrictEqual(createRoute);
  });
});
