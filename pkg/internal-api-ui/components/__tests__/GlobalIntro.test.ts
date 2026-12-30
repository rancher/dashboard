import { shallowMount } from '@vue/test-utils';
import GlobalIntro from '../GlobalIntro.vue';

jest.mock('vuex', () => ({ useStore: () => ({}) }));
jest.mock('@shell/composables/useI18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));

describe('component: GlobalIntro', () => {
  const translated: { key: string, raw?: boolean }[] = [];

  // The default shallow stub of RcButton doesn't render its slot or let a click carry the modifier keys
  // In a template `t` is the one from the mocks, not the one from setup
  const mountComponent = () => shallowMount(GlobalIntro, {
    global: {
      stubs: { RcButton: false },
      mocks: {
        t: (key: string, _args?: unknown, raw?: boolean) => {
          translated.push({ key, raw });

          return key;
        }
      }
    }
  });

  beforeEach(() => {
    translated.length = 0;
  });

  it.each([
    ['norman', '/v3'],
    ['steve', '/v1'],
  ])('should emit navigate with the %s root on a plain click', async(root, path) => {
    const wrapper = mountComponent();

    await wrapper.find(`[data-testid="api-ui-root-${ root }"]`).trigger('click');

    expect(wrapper.emitted('navigate')).toStrictEqual([[path]]);
    expect(wrapper.emitted('open')).toBeUndefined();
  });

  it.each([
    ['ctrl', { ctrlKey: true }],
    ['meta', { metaKey: true }],
    ['shift', { shiftKey: true }],
  ])('should emit open with the root on a %s click', async(_name, modifier) => {
    const wrapper = mountComponent();

    await wrapper.find('[data-testid="api-ui-root-steve"]').trigger('click', modifier);

    expect(wrapper.emitted('open')).toStrictEqual([['/v1']]);
    expect(wrapper.emitted('navigate')).toBeUndefined();
  });

  it('should show each root with its label and the root path', () => {
    const wrapper = mountComponent();

    expect(wrapper.find('[data-testid="api-ui-root-norman"]').text()).toBe('internalApiUi.intro.norman.label /v3');
    expect(wrapper.find('[data-testid="api-ui-root-steve"]').text()).toBe('internalApiUi.intro.steve.label /v1');
  });

  it.each([
    'internalApiUi.intro.title',
    'internalApiUi.intro.description',
    'internalApiUi.intro.norman.label',
    'internalApiUi.intro.norman.description',
    'internalApiUi.intro.steve.label',
    'internalApiUi.intro.steve.description',
  ])('should translate %s raw', (key) => {
    mountComponent();

    expect(translated.filter((call) => call.key === key).map((call) => call.raw)).toStrictEqual([true]);
  });
});
