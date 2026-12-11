import { shallowMount, VueWrapper } from '@vue/test-utils';
import DeveloperLoadExtensionDialog from '@shell/dialog/DeveloperLoadExtensionDialog.vue';
import { UI_PLUGIN_CHART_ANNOTATIONS, requiredShellVersion, SHELL_DECLARATION } from '@shell/config/uiplugins';
import { UI_PLUGIN } from '@shell/config/types';

const t = (key: string): string => key;

describe('component: DeveloperLoadExtensionDialog', () => {
  let wrapper: VueWrapper<any>;

  // `closed` has a no-op default, so the dialog mounts without props and nothing here depends
  // on the callback — these tests are about the resource it writes, not how it closes
  const mountComponent = (dispatch: jest.Mock) => shallowMount(DeveloperLoadExtensionDialog, {
    global: {
      mocks: {
        $store:     { dispatch },
        $extension: { loadAsync: jest.fn(() => Promise.resolve()) },
        t,
      },
    },
  });

  // The resource the dialog creates when "persist" is ticked, after a load
  const persistedPlugin = async() => {
    const created = { save: jest.fn(() => Promise.resolve()) };
    const dispatch = jest.fn((action: string, _payload?: any) => (action === 'management/create' ? Promise.resolve(created) : Promise.resolve()));

    wrapper = mountComponent(dispatch);
    wrapper.vm.name = 'my-extension-1.2.3';
    wrapper.vm.location = '/pkg/my-extension/my-extension.umd.min.js';
    wrapper.vm.persist = true;

    await wrapper.vm.loadPlugin(jest.fn());

    const create = dispatch.mock.calls.find(([action]) => action === 'management/create')?.[1];

    if (!create) {
      throw new Error('the dialog did not create a UI plugin resource');
    }

    return { create, saved: created.save };
  };

  describe('the resource it persists', () => {
    it('creates a UI plugin and saves it', async() => {
      const { create, saved } = await persistedPlugin();

      expect(create.type).toStrictEqual(UI_PLUGIN);
      expect(saved).toHaveBeenCalledWith({ url: `/v1/${ UI_PLUGIN }`, method: 'POST' });
    });

    it('declares a Shell range, which is mandatory from 2.17', async() => {
      const { create } = await persistedPlugin();

      expect(create.spec.plugin.metadata[UI_PLUGIN_CHART_ANNOTATIONS.SHELL_VERSION]).toBeDefined();
    });

    it('declares a range the gate reads as a declaration, not an inference', async() => {
      // A developer load is built against whichever Shell is running, so it has to carry the
      // new annotation itself. If this regressed to the retired one, every persisted developer
      // load would be refused on the next page load and nothing else would notice.
      const { create } = await persistedPlugin();

      expect(requiredShellVersion(create.spec.plugin.metadata).source).toStrictEqual(SHELL_DECLARATION.DECLARED);
    });

    it('declares a range the running Shell satisfies', async() => {
      const { create } = await persistedPlugin();
      const semver = require('semver');
      const range = create.spec.plugin.metadata[UI_PLUGIN_CHART_ANNOTATIONS.SHELL_VERSION];

      expect(semver.satisfies(process.env.UI_EXTENSIONS_API_VERSION || '217.0.0', range)).toBe(true);
    });

    it('marks it as a direct developer load', async() => {
      const { create } = await persistedPlugin();

      expect(create.spec.plugin.metadata.developer).toStrictEqual('true');
      expect(create.spec.plugin.metadata.direct).toStrictEqual('true');
    });

    it('splits the version off the name', async() => {
      const { create } = await persistedPlugin();

      expect(create.spec.plugin.version).toStrictEqual('1.2.3');
      expect(create.spec.plugin.name).toContain('my-extension');
    });
  });

  describe('when persist is not ticked', () => {
    it('creates nothing', async() => {
      const dispatch = jest.fn((_action: string, _payload?: any) => Promise.resolve());

      wrapper = mountComponent(dispatch);
      wrapper.vm.name = 'my-extension-1.2.3';
      wrapper.vm.location = '/pkg/my-extension/my-extension.umd.min.js';
      wrapper.vm.persist = false;

      await wrapper.vm.loadPlugin(jest.fn());

      expect(dispatch.mock.calls.some(([action]) => action === 'management/create')).toBe(false);
    });
  });
});
