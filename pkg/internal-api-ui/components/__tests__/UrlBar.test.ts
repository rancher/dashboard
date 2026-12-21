import { shallowMount } from '@vue/test-utils';
import { createStore } from 'vuex';
import ClusterSwitcher from '../ClusterSwitcher.vue';
import UrlBar from '../UrlBar.vue';

// `jest.setup.js` mocks `useI18n`, which translates a key to `%key%`
const store = createStore({ getters: { 'i18n/t': () => (key: string) => `%${ key }%` } });

// Clicks and the attributes (`disabled`, `aria-label`) reach the button
const RcButton = { template: '<button><slot /></button>' };

const mountBar = (props: { url: string, canGoBack?: boolean, canGoForward?: boolean }) => shallowMount(UrlBar, {
  props,
  global: { plugins: [store], stubs: { RcButton, RcCombobox: false } },
});

const input = (wrapper: ReturnType<typeof mountBar>) => wrapper.find('[data-testid="api-ui-url"]');
const error = (wrapper: ReturnType<typeof mountBar>) => wrapper.find('[data-testid="api-ui-url-error"]');

describe('component: UrlBar', () => {
  describe('input', () => {
    it('should show the url', () => {
      expect((input(mountBar({ url: '/v1/pods' })).element as HTMLInputElement).value).toStrictEqual('/v1/pods');
    });

    it('should follow a new url, replacing a typed draft', async() => {
      const wrapper = mountBar({ url: '/v1/pods' });

      await input(wrapper).setValue('/typed');
      await wrapper.setProps({ url: '/v3/clusters' });

      expect((input(wrapper).element as HTMLInputElement).value).toStrictEqual('/v3/clusters');
    });

    it('should clear the error on a new url', async() => {
      const wrapper = mountBar({ url: '/v1/pods' });

      await input(wrapper).setValue('/foo');
      await input(wrapper).trigger('keydown.enter');

      expect(error(wrapper).exists()).toStrictEqual(true);

      await wrapper.setProps({ url: '/v3/clusters' });

      expect(error(wrapper).exists()).toStrictEqual(false);
    });
  });

  describe('go', () => {
    it.each([
      ['/v1/pods', '/v1/pods'],
      [' /v3 ', '/v3'],
      ['https://other.example/v1/configmaps?x=1', '/v1/configmaps?x=1'],
      ['/k8s/clusters/c-1/v1/pods', '/k8s/clusters/c-1/v1/pods'],
    ])('should emit go for %s with %s on Enter', async(text, expected) => {
      const wrapper = mountBar({ url: '' });

      await input(wrapper).setValue(text);
      await input(wrapper).trigger('keydown.enter');

      expect(wrapper.emitted('go')).toStrictEqual([[expected]]);
    });

    it.each([
      ['/v1/pods', '/v1/pods'],
      [' /v3 ', '/v3'],
      ['https://other.example/v1/configmaps?x=1', '/v1/configmaps?x=1'],
      ['/k8s/clusters/c-1/v1/pods', '/k8s/clusters/c-1/v1/pods'],
    ])('should emit go for %s with %s on Go', async(text, expected) => {
      const wrapper = mountBar({ url: '' });

      await input(wrapper).setValue(text);
      await wrapper.find('[data-testid="api-ui-go"]').trigger('click');

      expect(wrapper.emitted('go')).toStrictEqual([[expected]]);
    });

    it('should emit go with an empty url for an empty input', async() => {
      const wrapper = mountBar({ url: '/v1/pods' });

      await input(wrapper).setValue('  ');
      await input(wrapper).trigger('keydown.enter');

      expect(wrapper.emitted('go')).toStrictEqual([['']]);
    });
  });

  describe('a refused url', () => {
    it.each([
      ['/foo'],
      ['/apis'],
      ['/v1/subscribe'],
      ['not a url'],
    ])('should emit nothing for %s', async(text) => {
      const wrapper = mountBar({ url: '' });

      await input(wrapper).setValue(text);
      await input(wrapper).trigger('keydown.enter');

      expect(wrapper.emitted('go')).toBeUndefined();
    });

    it('should show the error as an alert with the invalid text', async() => {
      const wrapper = mountBar({ url: '' });

      await input(wrapper).setValue('/foo');
      await input(wrapper).trigger('keydown.enter');

      expect(error(wrapper).attributes().role).toStrictEqual('alert');
      expect(error(wrapper).text()).toStrictEqual('%internalApiUi.urlBar.invalid%');
    });

    it('should mark the input invalid', async() => {
      const wrapper = mountBar({ url: '' });

      await input(wrapper).setValue('/foo');
      await input(wrapper).trigger('keydown.enter');

      expect(input(wrapper).attributes('aria-invalid')).toStrictEqual('true');
    });

    it('should keep the error while typing and clear it on the next good Go', async() => {
      const wrapper = mountBar({ url: '' });

      await input(wrapper).setValue('/foo');
      await input(wrapper).trigger('keydown.enter');
      await input(wrapper).setValue('/v1/pods');

      expect(error(wrapper).exists()).toStrictEqual(true);

      await input(wrapper).trigger('keydown.enter');

      expect(error(wrapper).exists()).toStrictEqual(false);
      expect(input(wrapper).attributes('aria-invalid')).toStrictEqual('false');
      expect(wrapper.emitted('go')).toStrictEqual([['/v1/pods']]);
    });
  });

  describe('escape', () => {
    it('should put the url back', async() => {
      const wrapper = mountBar({ url: '/v1/pods' });

      await input(wrapper).setValue('/typed');
      await input(wrapper).trigger('keydown.esc');

      expect((input(wrapper).element as HTMLInputElement).value).toStrictEqual('/v1/pods');
    });

    it('should clear the error', async() => {
      const wrapper = mountBar({ url: '/v1/pods' });

      await input(wrapper).setValue('/foo');
      await input(wrapper).trigger('keydown.enter');
      await input(wrapper).trigger('keydown.esc');

      expect(error(wrapper).exists()).toStrictEqual(false);
    });
  });

  describe('back and forward', () => {
    it.each([
      [true],
      [false],
    ])('should disable Back by canGoBack %s', (canGoBack) => {
      const wrapper = mountBar({
        url: '/v1/pods', canGoBack, canGoForward: !canGoBack
      });

      expect(wrapper.find('[data-testid="api-ui-back"]').attributes('disabled') !== undefined).toStrictEqual(!canGoBack);
    });

    it.each([
      [true],
      [false],
    ])('should disable Forward by canGoForward %s', (canGoForward) => {
      const wrapper = mountBar({
        url: '/v1/pods', canGoBack: !canGoForward, canGoForward
      });

      expect(wrapper.find('[data-testid="api-ui-forward"]').attributes('disabled') !== undefined).toStrictEqual(!canGoForward);
    });

    it('should label Back', () => {
      expect(mountBar({ url: '/v1/pods' }).find('[data-testid="api-ui-back"]').attributes('aria-label')).toStrictEqual('%internalApiUi.urlBar.back%');
    });

    it('should label Forward', () => {
      expect(mountBar({ url: '/v1/pods' }).find('[data-testid="api-ui-forward"]').attributes('aria-label')).toStrictEqual('%internalApiUi.urlBar.forward%');
    });

    it('should emit back on a Back click', async() => {
      const wrapper = mountBar({ url: '/v1/pods', canGoBack: true });

      await wrapper.find('[data-testid="api-ui-back"]').trigger('click');

      expect(wrapper.emitted('back')).toStrictEqual([[]]);
      expect(wrapper.emitted('forward')).toBeUndefined();
    });

    it('should emit forward on a Forward click', async() => {
      const wrapper = mountBar({ url: '/v1/pods', canGoForward: true });

      await wrapper.find('[data-testid="api-ui-forward"]').trigger('click');

      expect(wrapper.emitted('forward')).toStrictEqual([[]]);
      expect(wrapper.emitted('back')).toBeUndefined();
    });
  });

  describe('cluster switcher', () => {
    it('should give the switcher the url', () => {
      const wrapper = mountBar({ url: '/k8s/clusters/c-1/v1/pods' });

      expect(wrapper.findComponent(ClusterSwitcher).props('url')).toStrictEqual('/k8s/clusters/c-1/v1/pods');
    });

    it('should emit go with the url the switcher picks', () => {
      const wrapper = mountBar({ url: '/v1/pods' });

      wrapper.findComponent(ClusterSwitcher).vm.$emit('go', '/k8s/clusters/c-1/v1/pods');

      expect(wrapper.emitted('go')).toStrictEqual([['/k8s/clusters/c-1/v1/pods']]);
    });
  });
});
