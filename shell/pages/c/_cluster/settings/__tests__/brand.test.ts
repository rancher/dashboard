import { shallowMount } from '@vue/test-utils';
import Brand from '@shell/pages/c/_cluster/settings/brand.vue';
import FileImageSelector from '@shell/components/form/FileImageSelector';

describe('page: branding', () => {
  it('should upload every image from an outline button', async() => {
    const wrapper = shallowMount(Brand as any, {
      global: {
        mocks: {
          $fetchState: { pending: false },
          $store:      { getters: { 'management/schemaFor': () => ({ resourceMethods: ['PUT'] }) } },
        },
      },
    });

    await wrapper.setData({
      customizeLogo: true, customizeBanner: true, customizeLoginBackground: true, customizeFavicon: true
    });

    expect(wrapper.findAllComponents(FileImageSelector).map((selector) => selector.props('variant'))).toStrictEqual(Array(7).fill('outline'));
  });
});
