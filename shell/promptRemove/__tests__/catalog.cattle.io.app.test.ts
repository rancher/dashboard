import { shallowMount } from '@vue/test-utils';
import { createStore } from 'vuex';
import PromptRemoveApp from '@shell/promptRemove/catalog.cattle.io.app.vue';
import { Banner } from '@components/Banner';
import { Checkbox } from '@components/Form/Checkbox';

jest.mock('@shell/composables/useI18n', () => ({ useI18n: () => ({ t: (key: string, args?: Record<string, unknown>) => (args?.count !== undefined ? `%${ key }:${ args.count }%` : `%${ key }%`) }) }));

describe('component: promptRemove/catalog.cattle.io.app', () => {
  const createApp = ({
    status,
    remove = jest.fn().mockResolvedValue(undefined),
  }: {
    status?: {
      automaticCPTolerations?: boolean;
      tolerations?: Array<Record<string, unknown>>;
    };
    remove?: jest.Mock;
  } = {}) => {
    const push = jest.fn();

    return {
      status,
      remove,
      push,
      currentRouter: () => ({ push }),
    };
  };

  const createWrapper = (props: Record<string, unknown> = {}) => {
    const close = jest.fn();
    const wrapper = shallowMount(PromptRemoveApp, {
      props: {
        type:  'App',
        names: ['my-app'],
        close,
        ...props,
      },
      global: {
        plugins: [createStore({})],
        mocks:   { t: (key: string, args?: Record<string, unknown>) => (args?.count !== undefined ? `%${ key }:${ args.count }%` : `%${ key }%`) },
      },
    });

    return {
      wrapper,
      close,
      vm: wrapper.vm as any,
    };
  };

  describe('tolerations checkbox visibility and labeling', () => {
    it('hides the tolerations checkbox when no app has persisted tolerations', () => {
      const { wrapper } = createWrapper({ value: [createApp()] });

      expect(wrapper.findComponent(Checkbox).exists()).toBe(false);
    });

    it('hides the tolerations checkbox when status has empty tolerations and automaticCPTolerations is false', () => {
      const { wrapper } = createWrapper({
        value: [createApp({
          status: {
            automaticCPTolerations: false,
            tolerations:            [],
          },
        })],
      });

      expect(wrapper.findComponent(Checkbox).exists()).toBe(false);
    });

    it('shows the tolerations checkbox checked by default when automaticCPTolerations is true', () => {
      const { wrapper } = createWrapper({ value: [createApp({ status: { automaticCPTolerations: true } })] });
      const checkbox = wrapper.findComponent(Checkbox);

      expect(checkbox.exists()).toBe(true);
      expect(checkbox.props('value')).toBe(true);
      expect(checkbox.props('label')).toBe('%promptRemoveApp.applyTolerations:1%');
    });

    it('shows the tolerations checkbox with plural count when bulk deleting multiple apps', () => {
      const apps = [
        createApp({ status: { tolerations: [{ key: 'k', operator: 'Exists' }] } }),
        createApp(),
      ];
      const { wrapper } = createWrapper({
        value: apps,
        names: ['app-1', 'app-2'],
      });
      const checkbox = wrapper.findComponent(Checkbox);

      expect(checkbox.exists()).toBe(true);
      expect(checkbox.props('label')).toBe('%promptRemoveApp.applyTolerations:2%');
    });
  });

  describe('warning and forwarded error rendering', () => {
    it('renders the warning message when provided', () => {
      const { wrapper } = createWrapper({
        value:   [createApp()],
        warning: 'Warning, Fleet manages this app.',
      });

      expect(wrapper.find('.text-warning').text()).toBe('Warning, Fleet manages this app.');
    });

    it('does not render warning element when warning is empty', () => {
      const { wrapper } = createWrapper({ value: [createApp()] });

      expect(wrapper.find('.text-warning').exists()).toBe(false);
    });

    it('renders a forwarded parent error prop in an alert banner', () => {
      const { wrapper } = createWrapper({
        value: [createApp()],
        error: { status: 403, message: 'failed to lookup CRD app' },
      });
      const banners = wrapper.findAllComponents(Banner);

      expect(banners.map((b) => b.props('label'))).toStrictEqual(['failed to lookup CRD app']);
      expect(banners[0].attributes('role')).toBe('alert');
    });
  });

  describe('remove', () => {
    it('passes both automaticCPTolerations and operationTolerations when checkbox is checked', async() => {
      const tolerations = [{
        key:      'node-role',
        operator: 'Equal',
        value:    'true',
        effect:   'NoSchedule',
      }];
      const app = createApp({
        status: {
          automaticCPTolerations: true,
          tolerations,
        },
      });
      const { vm, close } = createWrapper({ value: [app] });

      await vm.remove(jest.fn());

      expect(app.remove).toHaveBeenCalledWith({
        automaticCPTolerations: true,
        operationTolerations:   tolerations,
      });
      expect(close).toHaveBeenCalledWith();
    });

    it('passes only automaticCPTolerations when custom tolerations are omitted or empty', async() => {
      const appWithEmpty = createApp({
        status: {
          automaticCPTolerations: true,
          tolerations:            [],
        },
      });
      const appWithUndefined = createApp({ status: { automaticCPTolerations: true } });
      const appWithDisabledStatus = createApp({ status: { automaticCPTolerations: false } });
      const { vm } = createWrapper({ value: [appWithEmpty, appWithUndefined, appWithDisabledStatus] });

      await vm.remove(jest.fn());

      expect(appWithEmpty.remove).toHaveBeenCalledWith({ automaticCPTolerations: true });
      expect(appWithUndefined.remove).toHaveBeenCalledWith({ automaticCPTolerations: true });
      expect(appWithDisabledStatus.remove).toHaveBeenCalledWith(undefined);
    });

    it('passes only operationTolerations when automaticCPTolerations is false', async() => {
      const tolerations = [{ key: 'dedicated', operator: 'Exists' }];
      const app = createApp({
        status: {
          automaticCPTolerations: false,
          tolerations,
        },
      });
      const { vm } = createWrapper({ value: [app] });

      await vm.remove(jest.fn());

      expect(app.remove).toHaveBeenCalledWith({ operationTolerations: tolerations });
    });

    it('passes undefined to remove when the user unchecks applyTolerations', async() => {
      const app = createApp({
        status: {
          automaticCPTolerations: true,
          tolerations:            [{ key: 'dedicated', operator: 'Exists' }],
        },
      });
      const { wrapper, vm } = createWrapper({ value: [app] });

      await wrapper.findComponent(Checkbox).vm.$emit('update:value', false);
      await vm.remove(jest.fn());

      expect(app.remove).toHaveBeenCalledWith(undefined);
    });

    it('applies per-app tolerations on bulk delete so apps without tolerations receive undefined', async() => {
      const tolerations = [{ key: 'dedicated', operator: 'Exists' }];
      const appWithTolerations = createApp({ status: { tolerations } });
      const appWithoutTolerations = createApp();
      const { vm } = createWrapper({
        value: [appWithTolerations, appWithoutTolerations],
        names: ['app-1', 'app-2'],
      });

      await vm.remove(jest.fn());

      expect(appWithTolerations.remove).toHaveBeenCalledWith({ operationTolerations: tolerations });
      expect(appWithoutTolerations.remove).toHaveBeenCalledWith(undefined);
    });

    it('navigates to doneLocation after successful removal', async() => {
      const app = createApp();
      const doneLocation = { name: 'c-cluster-product-resource' };
      const { vm } = createWrapper({
        value: [app],
        doneLocation,
      });

      await vm.remove(jest.fn());

      expect(app.push).toHaveBeenCalledWith(doneLocation);
    });

    it('does not navigate when doneLocation is not provided', async() => {
      const app = createApp();
      const { vm } = createWrapper({ value: [app] });

      await vm.remove(jest.fn());

      expect(app.push).not.toHaveBeenCalled();
    });

    it('closes cleanly without throwing when value is empty and doneLocation is provided', async() => {
      const { vm, close } = createWrapper({
        value:        [],
        doneLocation: { name: 'c-cluster-product-resource' },
      });

      await vm.remove(jest.fn());

      expect(close).toHaveBeenCalledWith();
    });

    it('surfaces API error and resets button when uninstall fails, and clears it on retry', async() => {
      const remove = jest.fn()
        .mockRejectedValueOnce({ status: 403, message: 'uninstall forbidden' })
        .mockResolvedValueOnce(undefined);
      const app = createApp({ remove });
      const confirm = jest.fn();
      const { wrapper, vm, close } = createWrapper({ value: [app] });

      await vm.remove(confirm);
      await wrapper.vm.$nextTick();

      const banners = wrapper.findAllComponents(Banner);

      expect(banners.map((b) => b.props('label'))).toStrictEqual(['uninstall forbidden']);
      expect(confirm).toHaveBeenCalledWith(false);
      expect(close).not.toHaveBeenCalled();

      await vm.remove(confirm);
      await wrapper.vm.$nextTick();

      expect(wrapper.findAllComponents(Banner)).toHaveLength(0);
      expect(close).toHaveBeenCalledWith();
    });
  });
});
