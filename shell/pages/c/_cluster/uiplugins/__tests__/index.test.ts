import { reactive } from 'vue';
import { shallowMount, VueWrapper } from '@vue/test-utils';
import UiPluginsPage from '@shell/pages/c/_cluster/uiplugins/index.vue';
import PluginInfoPanel from '@shell/pages/c/_cluster/uiplugins/PluginInfoPanel.vue';
import {
  UI_PLUGIN_NAMESPACE,
  UI_PLUGIN_CHART_ANNOTATIONS,
  UI_PLUGIN_METADATA,
  UI_PLUGINS_REPOS
} from '@shell/config/uiplugins';
import { CATALOG as CATALOG_ANNOTATIONS } from '@shell/config/labels-annotations';
import ExtensionRepoBanners from '@shell/pages/c/_cluster/uiplugins/ExtensionRepoBanners.vue';
import { installConflict, installConflictMessage } from '@shell/pages/c/_cluster/uiplugins/extension-conflicts';
import { chartItem, wirePluginCR, ExtensionItem } from '@shell/pages/c/_cluster/uiplugins/extension-list';
import { ChartVersion } from '@shell/types/uiplugins';
import { getPluginActions, getStatuses, getFooterItems } from '@shell/pages/c/_cluster/uiplugins/extension-cards';

/**
 * `plugins` is a `data()` member of `uiplugins/index.vue` initialised to `[]`, so
 * `vue-tsc` infers its type as exactly `never[]` and rejects the UIPlugin fixtures
 * these tests seed it with.
 */
interface PluginListContext {
  plugins: any[];
}

const pluginListOf = (wrapper: { vm: unknown }): PluginListContext => wrapper.vm as PluginListContext;

/**
 * Mirrors the real helper in `shell/plugins/i18n.js`, which is a plain function reading
 * `this.$store`. Staying `this`-dependent is the point: a caller that hands a bare
 * `this.t` reference to a module outside the component loses the receiver, and that
 * fails here the same way it does in the browser.
 */
function t(this: { $store?: unknown } | void, key: string, args?: object, raw?: boolean) {
  if (!this || !this.$store) {
    throw new Error(`t('${ key }') called without a component receiver - the binding was lost`);
  }

  if (args) {
    return `${ key } with ${ JSON.stringify(args) }`;
  }

  return key;
}

/**
 * The same translator with a receiver already attached, for tests that call the extracted
 * modules directly rather than through the component. The unbound `t` above stays as the
 * component mock so a lost binding there still fails.
 */
const tBound = t.bind({ $store: {} });

/**
 * The state list building reads, taken off a mounted page. Lets the tests below keep
 * driving the page while calling the extracted list functions directly.
 */
const ctxOf = (w: any) => ({
  charts:            [],
  loadedPlugins:     [],
  pluginCRs:         w.vm.plugins,
  apps:              w.vm.apps,
  installing:        w.vm.installing,
  helmErrors:        w.vm.errors,
  loadErrors:        w.vm.uiErrors,
  installedFromRepo: w.vm.installedFromRepo,
  rancherVersion:    w.vm.rancherVersion,
  kubeVersion:       w.vm.kubeVersion,
  bundleMembership:  w.vm.bundleMembership,
  seenBundleMembers: w.vm.seenBundleMembers,
  t,
  repoDisplayName:   (repoName: string) => repoName,
});

/** What `installConflict` judges a card against. */
const installedOf = (w: any) => ({
  installedExtensionNames: new Set<string>(w.vm.plugins.map((cr: any) => cr.name)),
  bundleMembership:        w.vm.bundleMembership,
});

/** Every extension known to belong to a bundle, including ones whose CR has gone. */
const memberNamesOf = (w: any) => new Set<string>([
  ...Object.keys(w.vm.bundleMembership),
  ...Object.keys(w.vm.seenBundleMembers),
]);

describe('page: UI plugins/Extensions', () => {
  let wrapper: VueWrapper<any>;

  const mountComponent = (mocks = {}, stubs = {}) => {
    const store = {
      getters: {
        'prefs/get':         jest.fn(),
        'catalog/rawCharts': [],
        'uiplugins/plugins': [],
        'uiplugins/errors':  {},
        'management/all':    () => [],
      },
      dispatch: () => Promise.resolve(),
    };

    return shallowMount(UiPluginsPage, {
      global: {
        mocks: {
          $store: store,
          t,
          ...mocks,
        },
        stubs: { ActionMenu: { template: '<div />' }, ...stubs }
      }
    });
  };

  beforeEach(() => {
    wrapper = mountComponent();
  });

  describe('showPluginDetail', () => {
    it('should open the extension in the shared slide-in, with its tags and the action handler', () => {
      const slideIn = { open: jest.fn() };
      const plugin: ExtensionItem = {
        name: 'my-extension', label: 'My Extension', id: 'test-repo/my-extension'
      };

      wrapper = mountComponent({ $shell: { slideIn } });
      wrapper.vm.showPluginDetail(plugin);

      expect(slideIn.open).toHaveBeenCalledWith(PluginInfoPanel, {
        props: {
          info:     { ...plugin, tags: getFooterItems(plugin, tBound) },
          onAction: wrapper.vm.handlePanelAction,
        },
        width:              'medium',
        height:             'full',
        closeOnRouteChange: ['name', 'params', 'query'],
      });
    });
  });

  describe('showInstallDialog', () => {
    let dispatchMock: jest.Mock;

    const createWrapper = (availablePlugins: any[] = []) => {
      dispatchMock = jest.fn().mockResolvedValue(true);

      const store = {
        getters: {
          'prefs/get':         jest.fn(),
          'catalog/rawCharts': {},
          'uiplugins/plugins': [],
          'uiplugins/errors':  {},
          'management/all':    () => [],
        },
        dispatch: dispatchMock,
      };

      const wrapper = shallowMount(UiPluginsPage, {
        global: {
          mocks: {
            $store: store,
            t,
          },
          stubs: { ActionMenu: { template: '<div />' } }
        }
      });

      // Mock the available computed property
      Object.defineProperty(wrapper.vm, 'available', { get: () => availablePlugins });

      return wrapper;
    };

    it('should open UninstallExistingExtensionDialog when installing a plugin that is already installed from a different source', () => {
      const installedPlugin = {
        id:        'other-repo/my-plugin',
        name:      'my-plugin',
        installed: true
      };
      const pluginToInstall = {
        id:   'new-repo/my-plugin',
        name: 'my-plugin'
      };

      const wrapper = createWrapper([installedPlugin, pluginToInstall]);

      wrapper.vm.showInstallDialog(pluginToInstall, 'install', {});

      expect(dispatchMock).toHaveBeenCalledWith(
        'management/promptModal',
        expect.objectContaining({ component: 'UninstallExistingExtensionDialog' })
      );
    });

    it('should NOT open InstallExtensionDialog when plugin is already installed from a different source', () => {
      const installedPlugin = {
        id:        'other-repo/my-plugin',
        name:      'my-plugin',
        installed: true
      };
      const pluginToInstall = {
        id:   'new-repo/my-plugin',
        name: 'my-plugin'
      };

      const wrapper = createWrapper([installedPlugin, pluginToInstall]);

      wrapper.vm.showInstallDialog(pluginToInstall, 'install', {});

      expect(dispatchMock).not.toHaveBeenCalledWith(
        'management/promptModal',
        expect.objectContaining({ component: 'InstallExtensionDialog' })
      );
    });

    it('should pass the installedPlugin to UninstallExistingExtensionDialog', () => {
      const installedPlugin = {
        id:        'other-repo/my-plugin',
        name:      'my-plugin',
        installed: true
      };
      const pluginToInstall = {
        id:   'new-repo/my-plugin',
        name: 'my-plugin'
      };

      const wrapper = createWrapper([installedPlugin, pluginToInstall]);

      wrapper.vm.showInstallDialog(pluginToInstall, 'install', {});

      expect(dispatchMock).toHaveBeenCalledWith(
        'management/promptModal',
        expect.objectContaining({
          component:      'UninstallExistingExtensionDialog',
          componentProps: expect.objectContaining({ installedPlugin })
        })
      );
    });

    it('should open InstallExtensionDialog when installing a plugin that is NOT installed from another source', () => {
      const pluginToInstall = {
        id:   'repo/my-plugin',
        name: 'my-plugin'
      };

      const wrapper = createWrapper([pluginToInstall]);

      wrapper.vm.showInstallDialog(pluginToInstall, 'install', {});

      expect(dispatchMock).toHaveBeenCalledWith(
        'management/promptModal',
        expect.objectContaining({ component: 'InstallExtensionDialog' })
      );
    });

    it('should open InstallExtensionDialog when the same plugin id is being re-installed (same source)', () => {
      const installedPlugin = {
        id:        'repo/my-plugin',
        name:      'my-plugin',
        installed: true
      };

      const wrapper = createWrapper([installedPlugin]);

      wrapper.vm.showInstallDialog(installedPlugin, 'install', {});

      expect(dispatchMock).toHaveBeenCalledWith(
        'management/promptModal',
        expect.objectContaining({ component: 'InstallExtensionDialog' })
      );
    });

    it('should open InstallExtensionDialog for upgrade action even if same name exists in another repo', () => {
      const installedPlugin = {
        id:        'repo-a/my-plugin',
        name:      'my-plugin',
        installed: true
      };
      const otherPlugin = {
        id:        'repo-b/my-plugin',
        name:      'my-plugin',
        installed: false
      };

      const wrapper = createWrapper([installedPlugin, otherPlugin]);

      // Upgrade action should always go to InstallExtensionDialog
      wrapper.vm.showInstallDialog(installedPlugin, 'upgrade', {});

      expect(dispatchMock).toHaveBeenCalledWith(
        'management/promptModal',
        expect.objectContaining({ component: 'InstallExtensionDialog' })
      );
    });
  });

  describe('watch: helmOps', () => {
    let wrapper: VueWrapper<any>;
    let updatePluginInstallStatusMock: jest.Mock;

    beforeEach(() => {
      const store = {
        getters: {
          'prefs/get':         jest.fn(),
          'catalog/rawCharts': {},
          'uiplugins/plugins': [],
          'uiplugins/errors':  {},
          'management/all':    () => [],
          'features/get':      () => true,
        },
        dispatch: () => Promise.resolve(true),
      };

      wrapper = shallowMount(UiPluginsPage, {
        global: {
          mocks: {
            $store: store,
            t,
          },
          stubs: { ActionMenu: { template: '<div />' } }
        },
        computed: {
          // Override the computed property for this test suite
          available: () => [
            { name: 'plugin1', id: 'repo/plugin1' },
            { name: 'plugin2', id: 'repo/plugin2' },
            { name: 'plugin3', id: 'repo/plugin3' },
            { name: 'plugin4', id: 'repo/plugin4' },
          ],
          hasMenuActions: () => true,
          menuActions:    () => []
        }
      });

      updatePluginInstallStatusMock = jest.fn();
      wrapper.vm.updatePluginInstallStatus = updatePluginInstallStatusMock;

      // Set the 'installing' status on the component instance
      wrapper.vm.installing = {
        'repo/plugin1': 'install',
        'repo/plugin2': 'downgrade',
        'repo/plugin3': 'uninstall',
      };

      // Reset errors
      wrapper.vm.errors = {};
    });

    it('should update status for an active operation', async() => {
      const helmOps = [{
        namespace: UI_PLUGIN_NAMESPACE,
        status:    { releaseName: 'plugin1', action: 'install' },
        metadata:  { creationTimestamp: '1', state: { transitioning: true } }
      }];

      wrapper.vm.helmOps = helmOps;
      await wrapper.vm.$nextTick();

      expect(updatePluginInstallStatusMock).toHaveBeenCalledWith('repo/plugin1', 'install');
    });

    it('should not update status for an upgrade op when a downgrade was initiated', async() => {
      const helmOps = [{
        namespace: UI_PLUGIN_NAMESPACE,
        status:    { releaseName: 'plugin2', action: 'upgrade' },
        metadata:  { creationTimestamp: '1', state: { transitioning: true } }
      }];

      wrapper.vm.helmOps = helmOps;
      await wrapper.vm.$nextTick();

      // It should not be called with 'upgrade' for plugin2
      expect(updatePluginInstallStatusMock).not.toHaveBeenCalledWith('repo/plugin2', 'upgrade');
    });

    it('should restore the downgrade status for an upgrade op after the status was cleared', async() => {
      wrapper.vm.installing['repo/plugin4'] = false;
      wrapper.vm.downgradeRequested = { 'repo/plugin4': true };

      wrapper.vm.helmOps = [{
        namespace: UI_PLUGIN_NAMESPACE,
        status:    { releaseName: 'plugin4', action: 'upgrade' },
        metadata:  { creationTimestamp: '1', state: { transitioning: true } }
      }];
      await wrapper.vm.$nextTick();

      expect(updatePluginInstallStatusMock).toHaveBeenCalledWith('repo/plugin4', 'downgrade');
    });

    it('should clear status for a completed uninstall operation', async() => {
      const helmOps = [{
        namespace: UI_PLUGIN_NAMESPACE,
        status:    { releaseName: 'plugin3', action: 'uninstall' },
        metadata:  { creationTimestamp: '1', state: { transitioning: false } }
      }];

      wrapper.vm.helmOps = helmOps;
      await wrapper.vm.$nextTick();

      expect(updatePluginInstallStatusMock).toHaveBeenCalledWith('repo/plugin3', false);
    });

    it('should set error and clear status for a failed operation', async() => {
      const helmOps = [{
        namespace: UI_PLUGIN_NAMESPACE,
        status:    { releaseName: 'plugin1', action: 'install' },
        metadata:  { creationTimestamp: '1', state: { transitioning: false, error: true } }
      }];

      wrapper.vm.helmOps = helmOps;
      await wrapper.vm.$nextTick();

      expect(wrapper.vm.errors['repo/plugin1']).toBe(true);
      expect(updatePluginInstallStatusMock).toHaveBeenCalledWith('repo/plugin1', false);
    });

    it('should clear status for plugins with no active operation', async() => {
      const helmOps = [{
        namespace: UI_PLUGIN_NAMESPACE,
        status:    { releaseName: 'plugin1', action: 'install' },
        metadata:  { creationTimestamp: '1', state: { transitioning: true } }
      }];

      wrapper.vm.helmOps = helmOps;
      await wrapper.vm.$nextTick();

      // plugin4 has no op, so its status should be cleared
      expect(updatePluginInstallStatusMock).toHaveBeenCalledWith('repo/plugin4', false);
    });
  });

  describe('method: updatePluginInstallStatus', () => {
    it.each([
      ['a downgrade is started', ['downgrade'], true],
      ['an upgrade follows a downgrade', ['downgrade', 'upgrade'], false],
      ['an install follows a downgrade', ['downgrade', 'install'], false],
      ['the status is cleared after a downgrade', ['downgrade', false], true],
    ])('should record whether a downgrade was asked for when %s', (_case, statuses, expected) => {
      const wrapper: VueWrapper<any> = mountComponent();

      statuses.forEach((status) => wrapper.vm.updatePluginInstallStatus('repo/plugin1', status));

      expect(wrapper.vm.downgradeRequested['repo/plugin1']).toBe(expected);
    });
  });

  describe('tab panel', () => {
    // The tabs render in `tabs-only` mode, so the card grid is the panel they control and has to be
    // associated with them explicitly rather than just sitting next to them.
    // The panel itself is rendered by ExtensionCardGrid, so it is left unstubbed here - what
    // these assert is that the page hands the tabs and the panel the same id.
    const mountLoaded = async() => {
      const w = mountComponent({}, { ExtensionCardGrid: false });

      // activeTabButtonId is normally set by Tabbed's @changed event; simulate it directly here
      // since shallowMount stubs Tabbed and won't fire the real event.
      await w.setData({
        loading:           false,
        activeTab:         'available',
        activeTabButtonId: 'tab-v-0-available'
      });

      return w;
    };

    it('should expose the extension card grid as the tab panel', async() => {
      const w = await mountLoaded();
      const panel = w.find('.plugin-cards');

      expect(panel.attributes('id')).toBe('extensions-tab-panel');
      expect(panel.attributes('role')).toBe('tabpanel');
      expect(panel.attributes('tabindex')).toBe('0');
      expect(panel.attributes('aria-labelledby')).toBe('tab-v-0-available');
    });

    it('should tell the tabs which external panel they control', async() => {
      const w = await mountLoaded();

      expect(w.findComponent({ name: 'Tabbed' }).props('externalPanelId')).toBe('extensions-tab-panel');
    });

    it('should not label the panel before a tab has been selected', async() => {
      const w = mountComponent({}, { ExtensionCardGrid: false });

      await w.setData({
        loading:           false,
        activeTab:         '',
        activeTabButtonId: undefined
      });

      expect(w.find('.plugin-cards').attributes('aria-labelledby')).toBeUndefined();
    });
  });

  describe('bundled extensions', () => {
    const BUNDLE = 'security-ui-exts';
    const MEMBERS = ['vulnerability-scanner', 'runtime-enforcer'];

    /**
     * A UIPlugin CR. Members of a bundle carry the bundle's name in
     * spec.plugin.metadata, surfaced by the model's `pluginMetadata` getter.
     */
    const crFor = (name: string, version: string, bundle: string | null = BUNDLE) => ({
      name,
      version,
      pluginMetadata: bundle ? { [UI_PLUGIN_METADATA.BUNDLE]: bundle } : {},
    });

    /**
     * An entry from the uiplugins store: a Plugin built at load time from the
     * extension's own package.json, with no knowledge of the CR that installed it.
     */
    const loadedPlugin = (name: string, version: string) => ({
      name,
      id:       `${ name }-${ version }`,
      metadata: {
        name,
        version,
        rancher: { annotations: { [UI_PLUGIN_CHART_ANNOTATIONS.DISPLAY_NAME]: name } }
      },
    });

    const appFor = (name: string, chartVersion: string): any => ({
      metadata: { name, namespace: UI_PLUGIN_NAMESPACE },
      spec:     { chart: { metadata: { version: chartVersion, annotations: {} } } }
    });

    const createWrapper = ({
      rawCharts = {}, uiplugins = [], apps = [], plugins = [], errors = {}
    }: {
      rawCharts?: Record<string, any>, uiplugins?: any[], apps?: any[], plugins?: any[], errors?: Record<string, string>
    } = {}): VueWrapper<any> => {
      const store = {
        getters: {
          'prefs/get':         jest.fn(),
          'catalog/rawCharts': rawCharts,
          'uiplugins/plugins': uiplugins,
          'uiplugins/errors':  errors,
          'management/all':    () => apps,
          'i18n/withFallback': (_key: string, _fallback: null, repoName: string) => repoName,
        },
        dispatch: () => Promise.resolve(),
      };

      // The page is an untyped .vue import, so without this `w.vm` widens to `never`
      // and every property access on it is a type error
      const w = shallowMount(UiPluginsPage, {
        global: {
          mocks: { $store: store, t },
          stubs: { ActionMenu: { template: '<div />' } }
        }
      }) as VueWrapper<any>;

      w.vm.installing = {};
      pluginListOf(w).plugins = plugins;

      return w;
    };

    const bundleChart = () => ({
      [BUNDLE]: {
        chartName:   BUNDLE,
        repoName:    'test-repo',
        annotations: { [UI_PLUGIN_CHART_ANNOTATIONS.DISPLAY_NAME]: 'SUSE Security' },
        versions:    [{
          version:     '1.0.0',
          annotations: {
            'catalog.cattle.io/ui-component':           'plugins',
            [UI_PLUGIN_CHART_ANNOTATIONS.DISPLAY_NAME]: 'SUSE Security',
          },
        }],
      }
    });

    describe('bundleMembership', () => {
      it('should map each member to the bundle that owns it', () => {
        const w = createWrapper({ plugins: [crFor(MEMBERS[0], '0.9.1'), crFor(MEMBERS[1], '0.1.0')] });

        expect(w.vm.bundleMembership).toStrictEqual({
          [MEMBERS[0]]: BUNDLE,
          [MEMBERS[1]]: BUNDLE,
        });
      });

      it('should ignore extensions installed outside a bundle', () => {
        const w = createWrapper({ plugins: [crFor('standalone', '1.0.0', null)] });

        expect(w.vm.bundleMembership).toStrictEqual({});
        expect(memberNamesOf(w).size).toBe(0);
      });

      it('should keep recognising a member after its CR is removed', async() => {
        // Uninstalling deletes the CRs, but the extensions stay loaded in the browser
        // until the page is reloaded, so membership has to outlive the CR
        const w = createWrapper({ plugins: [crFor(MEMBERS[0], '0.9.1'), crFor(MEMBERS[1], '0.1.0')] });

        // membership is recorded by a watcher, which Vue flushes on the next tick
        await w.vm.$nextTick();

        expect(memberNamesOf(w).size).toBe(2);

        pluginListOf(w).plugins = [];

        expect(w.vm.bundleMembership).toStrictEqual({});
        expect(memberNamesOf(w).size).toBe(2);
      });
    });

    describe('wirePluginCRToChart', () => {
      it('should wire members onto the bundle card rather than creating orphans', () => {
        const w = createWrapper({
          apps:    [appFor(BUNDLE, '1.0.0')],
          plugins: [crFor(MEMBERS[0], '0.9.1'), crFor(MEMBERS[1], '0.1.0')]
        });

        const all: any[] = [{
          name:                BUNDLE,
          versions:            [{ version: '1.0.0' }],
          installableVersions: [{ version: '1.0.0' } as ChartVersion],
        }];

        wirePluginCR(crFor(MEMBERS[0], '0.9.1'), all, ctxOf(w));
        wirePluginCR(crFor(MEMBERS[1], '0.1.0'), all, ctxOf(w));

        expect(all).toHaveLength(1);
        expect(all[0].name).toBe(BUNDLE);
        expect(all[0].installed).toBe(true);
        expect(all[0].isBundle).toBe(true);
        expect(all[0].bundleMembers.map((m: any) => m.name)).toStrictEqual(MEMBERS);
      });

      it('should report the bundle chart version, not a member version', () => {
        const w = createWrapper({
          apps:    [appFor(BUNDLE, '1.0.0')],
          plugins: [crFor(MEMBERS[0], '0.9.1')]
        });

        const all: any[] = [{ name: BUNDLE, versions: [{ version: '1.0.0' }] }];

        wirePluginCR(crFor(MEMBERS[0], '0.9.1'), all, ctxOf(w));

        expect(all[0].installedVersion).toBe('1.0.0');
        expect(all[0].displayVersion).toBe('1.0.0');
      });

      it('should offer an upgrade when a newer bundle version is installable', () => {
        const w = createWrapper({
          apps:    [appFor(BUNDLE, '1.0.0')],
          plugins: [crFor(MEMBERS[0], '0.9.1')]
        });

        const all: any[] = [{
          name:                BUNDLE,
          versions:            [{ version: '1.0.1' }, { version: '1.0.0' }],
          installableVersions: [{ version: '1.0.1' } as ChartVersion],
        }];

        wirePluginCR(crFor(MEMBERS[0], '0.9.1'), all, ctxOf(w));

        expect(all[0].upgrade).toBeDefined();
      });

      it('should not offer an upgrade when the installed bundle is the latest', () => {
        const w = createWrapper({
          apps:    [appFor(BUNDLE, '1.0.0')],
          plugins: [crFor(MEMBERS[0], '0.9.1')]
        });

        const all: any[] = [{
          name:                BUNDLE,
          versions:            [{ version: '1.0.0' }],
          installableVersions: [{ version: '1.0.0' } as ChartVersion],
        }];

        wirePluginCR(crFor(MEMBERS[0], '0.9.1'), all, ctxOf(w));

        expect(all[0].upgrade).toBeUndefined();
      });

      it('should create no card when the bundle chart is missing from the catalog', () => {
        const w = createWrapper({ plugins: [crFor(MEMBERS[0], '0.9.1')] });
        const all: any[] = [];

        wirePluginCR(crFor(MEMBERS[0], '0.9.1'), all, ctxOf(w));

        expect(all).toHaveLength(0);
      });

      it('should leave standalone extensions on the existing code path', () => {
        const app = appFor('standalone', '2.0.0');

        app.metadata.labels = { [CATALOG_ANNOTATIONS.CLUSTER_REPO_NAME]: 'rancher-charts' };

        const w = createWrapper({ apps: [app], plugins: [crFor('standalone', '2.0.0', null)] });

        const all: any[] = [{
          name:     'standalone',
          chart:    { repoName: 'rancher-charts' },
          versions: [{ version: '2.0.0' }]
        }];

        wirePluginCR(crFor('standalone', '2.0.0', null), all, ctxOf(w));

        expect(all).toHaveLength(1);
        expect(all[0].installed).toBe(true);
        expect(all[0].isBundle).toBeUndefined();
      });
    });

    describe('reading members off the chart', () => {
      const chartWith = (membersAnnotation?: string) => ({
        chartName: BUNDLE,
        versions:  [{
          version:     '1.0.0',
          annotations: {
            'catalog.cattle.io/ui-component': 'plugins',
            ...(membersAnnotation === undefined ? {} : { 'catalog.cattle.io/ui-extensions-bundle-members': membersAnnotation }),
          },
        }],
      });

      it('should read a bundle\'s members from the chart annotation', () => {
        const w = createWrapper();
        const item = chartItem(chartWith(MEMBERS.join(',')), ctxOf(w));

        expect(item.bundleMemberNames).toStrictEqual(MEMBERS);
      });

      it('should tolerate spacing around the member names', () => {
        const w = createWrapper();
        const item = chartItem(chartWith(' vulnerability-scanner ,  runtime-enforcer '), ctxOf(w));

        expect(item.bundleMemberNames).toStrictEqual(MEMBERS);
      });

      it('should give a regular extension no members', () => {
        const w = createWrapper();

        expect(chartItem(chartWith(), ctxOf(w)).bundleMemberNames).toStrictEqual([]);
        expect(chartItem(chartWith(''), ctxOf(w)).bundleMemberNames).toStrictEqual([]);
      });
    });

    describe('installedExtensionNames', () => {
      it('should count extensions installed standalone and as bundle members alike', () => {
        const w = createWrapper({ plugins: [crFor(MEMBERS[0], '0.9.2'), crFor('standalone', '1.0.0', null)] });

        expect([...installedOf(w).installedExtensionNames].sort()).toStrictEqual([MEMBERS[0], 'standalone'].sort());
      });
    });

    describe('install conflicts', () => {
      /**
       * The conflict and action rules read only a few members, so these fixtures carry just
       * those rather than a whole card.
       */
      const bundleCard = (members: string[]): ExtensionItem => ({
        name:                BUNDLE,
        label:               BUNDLE,
        id:                  `test-repo/${ BUNDLE }`,
        bundleMemberNames:   members,
        installed:           false,
        installableVersions: [{ version: '1.0.0' } as ChartVersion],
      });

      const singleCard = (name: string): ExtensionItem => ({
        name,
        label:               name,
        id:                  `test-repo/${ name }`,
        bundleMemberNames:   [],
        installed:           false,
        installableVersions: [{ version: '0.1.1' } as ChartVersion],
      });

      /**
       * A card as the page hands it to `getPluginActions`: the conflict is resolved while the
       * list is built and its message stored on the item, which is what blocks the actions.
       */
      const blocked = (card: ExtensionItem, conflict: any): ExtensionItem => ({
        ...card,
        installConflictMessage: installConflictMessage(conflict, [], tBound),
      });

      it('should block a bundle when one of its members is already installed', () => {
        const w = createWrapper({ plugins: [crFor('runtime-enforcer', '0.1.1', null)] });
        const conflict = installConflict(bundleCard(MEMBERS), installedOf(w));

        expect(conflict).toStrictEqual({ type: 'bundle', names: ['runtime-enforcer'] });
        expect(getPluginActions(blocked(bundleCard(MEMBERS), conflict), tBound)).toStrictEqual([]);
      });

      it('should block an extension an installed bundle already provides', () => {
        const w = createWrapper({ plugins: [crFor('runtime-enforcer', '0.1.1')] });
        const conflict = installConflict(singleCard('runtime-enforcer'), installedOf(w));

        expect(conflict).toStrictEqual({ type: 'member', names: [BUNDLE] });
        expect(getPluginActions(blocked(singleCard('runtime-enforcer'), conflict), tBound)).toStrictEqual([]);
      });

      it('should allow a bundle when none of its members are installed', () => {
        const w = createWrapper({ plugins: [] });

        expect(installConflict(bundleCard(MEMBERS), installedOf(w))).toBeNull();
        expect(getPluginActions(bundleCard(MEMBERS), tBound)[0].action).toBe('install');
      });

      it('should allow an unrelated extension while a bundle is installed', () => {
        const w = createWrapper({ plugins: [crFor('runtime-enforcer', '0.1.1')] });

        expect(installConflict(singleCard('network'), installedOf(w))).toBeNull();
        expect(getPluginActions(singleCard('network'), tBound)[0].action).toBe('install');
      });

      it('should name every conflicting member, not just the first', () => {
        const w = createWrapper({ plugins: [crFor(MEMBERS[0], '0.9.2', null), crFor(MEMBERS[1], '0.1.1', null)] });

        expect(installConflict(bundleCard(MEMBERS), installedOf(w))?.names).toStrictEqual(MEMBERS);
      });

      it('should not block something already installed', () => {
        const w = createWrapper({ plugins: [crFor('runtime-enforcer', '0.1.1')] });

        expect(installConflict({ ...singleCard('runtime-enforcer'), installed: true }, installedOf(w))).toBeNull();
      });

      it('should name the blocking bundle when an extension is already provided', () => {
        const w = createWrapper({ plugins: [crFor('runtime-enforcer', '0.1.1')] });
        const card = singleCard('runtime-enforcer');

        expect(installConflictMessage(installConflict(card, installedOf(w)), [], tBound)).toContain(BUNDLE);
      });

      it('should name the blocking members when a bundle is blocked', () => {
        const w = createWrapper({ plugins: [crFor('runtime-enforcer', '0.1.1', null)] });
        const card = bundleCard(MEMBERS);

        expect(installConflictMessage(installConflict(card, installedOf(w)), [], tBound)).toContain('runtime-enforcer');
      });

      it('should say nothing when there is no conflict', () => {
        const w = createWrapper({ plugins: [] });
        const card = bundleCard(MEMBERS);

        expect(installConflictMessage(installConflict(card, installedOf(w)), [], tBound)).toBe('');
      });

      /**
       * The chart id is not what the admin reads on the card, so a message naming it
       * sends them looking for something that is not on screen.
       */
      it('should name the blocker by its card title rather than its chart id', () => {
        const w = createWrapper({ plugins: [crFor('runtime-enforcer', '0.1.1')] });
        const card = singleCard('runtime-enforcer');
        const all: ExtensionItem[] = [{
          name: BUNDLE, label: 'SUSE Security', id: `test-repo/${ BUNDLE }`
        }];
        const message = installConflictMessage(installConflict(card, installedOf(w)), all, tBound);

        expect(message).toContain('SUSE Security');
        expect(message).not.toContain(BUNDLE);
      });

      it('should fall back to the chart name when the blocker has no card', () => {
        const w = createWrapper({ plugins: [crFor('runtime-enforcer', '0.1.1')] });
        const card = singleCard('runtime-enforcer');

        expect(installConflictMessage(installConflict(card, installedOf(w)), [], tBound)).toContain(BUNDLE);
      });

      it('should surface the reason on the card', () => {
        const card = { ...singleCard('runtime-enforcer'), installConflictMessage: 'blocked by the bundle' };
        const statuses = getStatuses(card, tBound);

        expect(statuses.some((st: any) => st.color === 'error' && st.tooltip.text.includes('blocked by the bundle'))).toBe(true);
      });

      /**
       * A second repository offering a bundle that is already installed must not report
       * the bundle's own members as a conflict - they are installed by that bundle.
       */
      it('should not flag an installed bundle against its own members', () => {
        const w = createWrapper({ plugins: [crFor(MEMBERS[0], '0.9.2'), crFor(MEMBERS[1], '0.1.1')] });

        expect(installConflict(bundleCard(MEMBERS), installedOf(w))).toBeNull();
      });

      /**
       * A later bundle version can add an extension the admin already runs standalone.
       * Without this the upgrade is offered and then fails on Helm's ownership error.
       */
      it('should block upgrading a bundle into a member installed standalone', () => {
        // The bundle currently ships MEMBERS; its next version adds 'network', which
        // the admin already runs on its own
        const w = createWrapper({ plugins: [...MEMBERS.map((m) => crFor(m, '0.9.2')), crFor('network', '0.1.1', null)] });
        const installedBundle: ExtensionItem = {
          ...bundleCard([...MEMBERS, 'network']),
          installed:        true,
          installedVersion: '1.0.0',
          upgrade:          '1.0.2',
        };
        const conflict = installConflict(installedBundle, installedOf(w));
        const actions = getPluginActions(blocked(installedBundle, conflict), tBound);

        expect(conflict).toStrictEqual({ type: 'bundle', names: ['network'] });
        expect(actions.some((a: any) => a.action === 'upgrade')).toBe(false);
        expect(actions.some((a: any) => a.action === 'uninstall')).toBe(true);
      });
    });

    describe('bundle card resilience', () => {
      /**
       * Removing the repository a bundle came from must not strand it: the extensions
       * stay loaded, so without a card there is no way to uninstall them.
       */
      it('should keep one card for an installed bundle whose repo was removed', () => {
        const app = appFor(BUNDLE, '1.0.1');

        app.spec.chart.metadata.name = BUNDLE;
        app.spec.chart.metadata.annotations = { [UI_PLUGIN_CHART_ANNOTATIONS.DISPLAY_NAME]: 'SUSE Security' };

        const w = createWrapper({
          rawCharts: {},
          uiplugins: MEMBERS.map((m) => loadedPlugin(m, '0.9.1')),
          apps:      [app],
          plugins:   MEMBERS.map((m) => crFor(m, '0.9.1')),
        });
        const cards = w.vm.available;

        expect(cards).toHaveLength(1);
        expect(cards[0].name).toBe(BUNDLE);
        expect(cards[0].label).toBe('SUSE Security');
        expect(cards[0].installed).toBe(true);
        expect(cards[0].displayVersion).toBe('1.0.1');
        expect(getPluginActions(cards[0], tBound).some((a: any) => a.action === 'uninstall')).toBe(true);
      });

      it('should offer no upgrade on a bundle recovered from the Helm release alone', () => {
        const app = appFor(BUNDLE, '1.0.1');

        app.spec.chart.metadata.name = BUNDLE;

        const w = createWrapper({
          apps:    [app],
          plugins: MEMBERS.map((m) => crFor(m, '0.9.1')),
        });

        expect(w.vm.available[0].upgrade).toBeUndefined();
      });

      /**
       * A broken member has no card of its own, so without this the bundle shows only
       * the green Installed tick and nothing says an extension failed to load.
       */
      it('should show a member load error on the bundle card', () => {
        const w = createWrapper({
          rawCharts: bundleChart(),
          uiplugins: MEMBERS.map((m) => loadedPlugin(m, '0.9.1')),
          apps:      [appFor(BUNDLE, '1.0.0')],
          plugins:   MEMBERS.map((m) => crFor(m, '0.9.1')),
          errors:    { [MEMBERS[0]]: 'plugins.error.generic' },
        });
        const card = w.vm.available.find((c: any) => c.name === BUNDLE);

        expect(card.installedError).toContain(MEMBERS[0]);
        expect(getStatuses(card, tBound).some((st: any) => st.color === 'error')).toBe(true);
      });

      it('should keep both members errors rather than letting the last win', () => {
        const w = createWrapper({
          rawCharts: bundleChart(),
          uiplugins: MEMBERS.map((m) => loadedPlugin(m, '0.9.1')),
          apps:      [appFor(BUNDLE, '1.0.0')],
          plugins:   MEMBERS.map((m) => crFor(m, '0.9.1')),
          errors:    { [MEMBERS[0]]: 'plugins.error.generic', [MEMBERS[1]]: 'plugins.error.generic' },
        });
        const card = w.vm.available.find((c: any) => c.name === BUNDLE);

        expect(card.installedError).toContain(MEMBERS[0]);
        expect(card.installedError).toContain(MEMBERS[1]);
      });

      /**
       * A bundle can be offered by both its own gh-pages repo and ui-plugin-charts.
       * Marking the wrong copy installed makes Upgrade pull from the wrong repository.
       */
      it('should mark the repo copy the bundle was actually installed from', () => {
        const chartFor = (repoName: string) => ({
          chartName:   BUNDLE,
          repoName,
          annotations: { [UI_PLUGIN_CHART_ANNOTATIONS.DISPLAY_NAME]: 'SUSE Security' },
          versions:    [{
            version:     '1.0.0',
            annotations: { 'catalog.cattle.io/ui-component': 'plugins' },
          }],
        });
        const app = appFor(BUNDLE, '1.0.0');

        app.spec.chart.metadata.annotations = { [CATALOG_ANNOTATIONS.SOURCE_REPO_NAME]: 'second-repo' };

        const w = createWrapper({
          rawCharts: {
            'first-repo/security':  chartFor('first-repo'),
            'second-repo/security': chartFor('second-repo'),
          },
          uiplugins: MEMBERS.map((m) => loadedPlugin(m, '0.9.1')),
          apps:      [app],
          plugins:   MEMBERS.map((m) => crFor(m, '0.9.1')),
        });
        const installed = w.vm.available.filter((c: any) => c.name === BUNDLE && c.installed);

        expect(installed).toHaveLength(1);
        expect(installed[0].chart.repoName).toBe('second-repo');
      });
    });

    describe('available', () => {
      /**
       * The behaviour the whole feature exists for. Without it an installed two-member
       * bundle yields three cards: the bundle's own, plus an orphan per member.
       */
      it('should show exactly one card for an installed bundle', () => {
        const w = createWrapper({
          rawCharts: bundleChart(),
          uiplugins: [loadedPlugin(MEMBERS[0], '0.9.1'), loadedPlugin(MEMBERS[1], '0.1.0')],
          apps:      [appFor(BUNDLE, '1.0.0')],
          plugins:   [crFor(MEMBERS[0], '0.9.1'), crFor(MEMBERS[1], '0.1.0')],
        });

        const cards = w.vm.available;

        expect(cards).toHaveLength(1);
        expect(cards[0].name).toBe(BUNDLE);
        expect(cards[0].installed).toBe(true);
        expect(cards[0].isBundle).toBe(true);
      });

      it('should keep showing one card after an uninstall, before the page reloads', async() => {
        const w = createWrapper({
          rawCharts: bundleChart(),
          uiplugins: [loadedPlugin(MEMBERS[0], '0.9.1'), loadedPlugin(MEMBERS[1], '0.1.0')],
          apps:      [appFor(BUNDLE, '1.0.0')],
          plugins:   [crFor(MEMBERS[0], '0.9.1'), crFor(MEMBERS[1], '0.1.0')],
        });

        // let the watcher record membership before the CRs go away
        await w.vm.$nextTick();

        expect(w.vm.available).toHaveLength(1);

        // Helm removed the CRs, but the extensions are still loaded in this page
        pluginListOf(w).plugins = [];

        const cards = w.vm.available;

        expect(cards).toHaveLength(1);
        expect(cards[0].name).toBe(BUNDLE);
      });

      it('should still card a loaded extension that belongs to no bundle', () => {
        const w = createWrapper({
          uiplugins: [loadedPlugin('standalone', '1.0.0')],
          plugins:   [],
        });

        expect(w.vm.available.map((c: any) => c.name)).toStrictEqual(['standalone']);
      });
    });
  });

  describe('cluster repositories', () => {
    /**
     * Mirrors what Rancher actually puts on a ClusterRepo. Note that `indexConfigMapName` and
     * `downloadTime` are both absent until the backend has published an index for the repository,
     * and that it writes the two together. `indexConfigMapResourceVersion` is deliberately not
     * modelled: the field exists in the Go type but is never persisted, because the controller
     * reads it off a ConfigMap it built in memory rather than the applied one.
     */
    const repoOf = (uid: string, indexed = false, url = `https://example.com/${ uid }`) => ({
      _key:        uid,
      id:          uid,
      nameDisplay: uid,
      urlDisplay:  url,
      metadata:    { name: uid } as Record<string, any>,
      isAirgap:    false,
      // Populated by Steve from the status conditions; absent until the backend reports something
      stateObj:    undefined as undefined | { error: boolean, message: string },
      status:      (indexed ? {
        indexConfigMapName: `${ uid }-0-${ uid }`,
        downloadTime:       '2026-11-12T20:37:28Z',
      } : {}) as Record<string, any>,
    });

    /**
     * The repositories come from the store rather than from a `data()` member, so the list has to
     * be reactive for the component to notice a repository being added or re-indexed.
     */
    const mountWithRepos = async(repos: any[], loading = false) => {
      const dispatch = jest.fn(() => Promise.resolve());
      const store = {
        getters: {
          'prefs/get':         jest.fn(),
          'catalog/rawCharts': [],
          'uiplugins/plugins': [],
          'uiplugins/errors':  {},
          'management/all':    () => repos,
        },
        dispatch,
      };

      const w = shallowMount(UiPluginsPage, {
        global: {
          mocks: { $store: store, t },
          stubs: { ActionMenu: { template: '<div />' } }
        }
      });

      await w.setData({ loading });
      dispatch.mockClear();

      return { wrapper: w, dispatch };
    };

    /** Let the watcher run, then flush the debounce that collapses a burst of changes. */
    const settle = async(w: VueWrapper<any>) => {
      await w.vm.$nextTick();
    };

    it('should load the charts of a repository once its index has been built', async() => {
      const repos = reactive([repoOf('repo-1')]);
      const { wrapper: w, dispatch } = await mountWithRepos(repos);

      Object.assign(repos[0].status, { indexConfigMapName: 'repo-1-0-abc', downloadTime: '2026-11-12T20:37:28Z' });
      await settle(w);

      expect(dispatch).toHaveBeenCalledWith('catalog/load', { force: true, repoKeys: ['repo-1'] });
    });

    it('should load the charts of a repository added while the page is open', async() => {
      const repos = reactive([repoOf('repo-1', true)]);
      const { wrapper: w, dispatch } = await mountWithRepos(repos);

      repos.push(repoOf('repo-2', true));
      await settle(w);

      expect(dispatch).toHaveBeenCalledWith('catalog/load', { force: true, repoKeys: ['repo-2'] });
    });

    it('should load the charts of a repository that has been re-indexed', async() => {
      const repos = reactive([repoOf('repo-1', true)]);
      const { wrapper: w, dispatch } = await mountWithRepos(repos);

      // A refresh keeps the same configmap and only moves the download time on
      repos[0].status.downloadTime = '2026-11-12T21:05:11Z';
      await settle(w);

      expect(dispatch).toHaveBeenCalledWith('catalog/load', { force: true, repoKeys: ['repo-1'] });
    });

    it('should only load the charts of the repositories whose index changed', async() => {
      const repos = reactive([repoOf('repo-1', true), repoOf('repo-2', true)]);
      const { wrapper: w, dispatch } = await mountWithRepos(repos);

      repos[1].status.downloadTime = '2026-11-12T21:05:11Z';
      await settle(w);

      expect(dispatch).toHaveBeenCalledWith('catalog/load', { force: true, repoKeys: ['repo-2'] });
      expect(dispatch).toHaveBeenCalledTimes(1);
    });

    it('should not load anything when a repository changes in a way that leaves its index alone', async() => {
      const repos = reactive([repoOf('repo-1', true)]);
      const { wrapper: w, dispatch } = await mountWithRepos(repos);

      repos[0].urlDisplay = 'https://example.com/moved';
      await settle(w);

      expect(dispatch).not.toHaveBeenCalled();
    });

    it('should not load anything when a repository is removed', async() => {
      const repos = reactive([repoOf('repo-1', true), repoOf('repo-2', true)]);
      const { wrapper: w, dispatch } = await mountWithRepos(repos);

      repos.splice(1, 1);
      await settle(w);

      expect(dispatch).not.toHaveBeenCalled();
    });

    it('should not load anything while the page is still fetching', async() => {
      const repos = reactive([repoOf('repo-1')]);
      const { wrapper: w, dispatch } = await mountWithRepos(repos, true);

      Object.assign(repos[0].status, { indexConfigMapName: 'repo-1-0-abc', downloadTime: '2026-11-12T20:37:28Z' });
      await settle(w);

      expect(dispatch).not.toHaveBeenCalled();
    });

    // The banner itself belongs to ExtensionRepoBanners; what the page decides is whether to
    // ask for it at all, which it passes down as a prop.
    it('should hide the add repositories banner once the partners repository is in the store', async() => {
      const repos = reactive<any[]>([]);
      const { wrapper: w } = await mountWithRepos(repos);

      expect(w.findComponent(ExtensionRepoBanners).props('showAddReposBanner')).toBe(true);

      repos.push(repoOf('repo-1', true, UI_PLUGINS_REPOS.PARTNERS.URL));
      await settle(w);

      expect(w.findComponent(ExtensionRepoBanners).props('showAddReposBanner')).toBe(false);
    });
  });

  describe('fetch', () => {
    /**
     * `catalog/load` with `reset` rebuilds the chart cache from only the repositories it fetches,
     * and it skips any repository already marked loaded unless `force` is set. Two reset loads in
     * a row therefore leave the cache empty: the second clears it and then fetches nothing to put
     * back. Loads are serialised, so the page must only ask for one.
     */
    it('should load the catalog once, forcing the fetch', async() => {
      const dispatch = jest.fn(() => Promise.resolve([]));
      const store = {
        getters: {
          'prefs/get':            jest.fn(),
          'catalog/rawCharts':    [],
          'uiplugins/plugins':    [],
          'uiplugins/errors':     {},
          'management/all':       () => [],
          'management/schemaFor': () => false,
          'features/get':         () => true,
        },
        dispatch,
      };

      const w = shallowMount(UiPluginsPage, {
        global: {
          mocks: { $store: store, t },
          stubs: { ActionMenu: { template: '<div />' } }
        }
      });

      await (w.vm.$options as any).fetch.call(w.vm);

      const loads = dispatch.mock.calls
        .filter((c: any) => c[0] === 'catalog/load')
        .map((c: any) => c[1]);

      expect(loads).toStrictEqual([{ reset: true, force: true }]);

      w.unmount();
    });
  });

  describe('add repositories banner dismissal', () => {
    interface BannerSetting {
      value: string;
      canUpdate: boolean;
      save: jest.Mock;
    }

    const settingOf = (overrides: Partial<BannerSetting> = {}): BannerSetting => ({
      value:     'true',
      canUpdate: true,
      save:      jest.fn().mockResolvedValue(undefined),
      ...overrides,
    });

    const mountWithSetting = async(setting?: BannerSetting) => {
      const dispatch = jest.fn().mockResolvedValue(undefined);
      const store = {
        getters: {
          'prefs/get':         jest.fn(),
          'catalog/rawCharts': [],
          'uiplugins/plugins': [],
          'uiplugins/errors':  {},
          'management/all':    () => [],
        },
        dispatch,
      };

      const w: VueWrapper<any> = shallowMount(UiPluginsPage, {
        global: {
          mocks: { $store: store, t },
          stubs: { ActionMenu: { template: '<div />' } }
        }
      });

      w.vm.addExtensionReposBannerSetting = setting;
      await w.setData({ loading: false });

      return { wrapper: w, dispatch };
    };

    describe('opening the add repositories dialog', () => {
      it.each([
        ['showAddExtensionReposDialog()', (w: VueWrapper<any>) => w.vm.showAddExtensionReposDialog()],
        ['the addRancherRepos menu action', (w: VueWrapper<any>) => w.vm.handleMenuAction({ action: 'addRancherRepos' })],
      ])('should open the dialog from %s without dismissing the banner', async(_, open) => {
        const setting = settingOf();
        const { wrapper: w, dispatch } = await mountWithSetting(setting);

        open(w);

        expect(dispatch).toHaveBeenCalledWith(
          'management/promptModal',
          expect.objectContaining({ component: 'AddExtensionReposDialog' })
        );
        expect(setting.value).toStrictEqual('true');
        expect(setting.save).not.toHaveBeenCalled();
      });
    });

    describe('dismissAddReposBanner', () => {
      it('should save the setting as false', async() => {
        const setting = settingOf();
        const { wrapper: w } = await mountWithSetting(setting);

        await w.vm.dismissAddReposBanner();

        expect(setting.value).toStrictEqual('false');
        expect(setting.save).toHaveBeenCalledWith();
      });

      it('should hide the add repositories banner', async() => {
        const { wrapper: w } = await mountWithSetting(settingOf());

        await w.vm.dismissAddReposBanner();

        expect(w.vm.showAddReposBanner).toStrictEqual(false);
      });

      it('should move focus to the active tab button', async() => {
        const tabButton = document.createElement('button');

        tabButton.id = 'active-tab-button';
        document.body.appendChild(tabButton);

        const { wrapper: w } = await mountWithSetting(settingOf());

        w.vm.tabChanged({ selectedName: 'installed', tabButtonId: tabButton.id });
        await w.vm.dismissAddReposBanner();
        await w.vm.$nextTick();

        expect(document.activeElement).toStrictEqual(tabButton);

        tabButton.remove();
      });

      describe('when the save fails', () => {
        const error = new Error('forbidden');
        let consoleError: jest.SpyInstance;

        beforeEach(() => {
          consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
        });

        afterEach(() => {
          consoleError.mockRestore();
        });

        const dismiss = async() => {
          const setting = settingOf({ value: '', save: jest.fn().mockRejectedValue(error) });
          const mounted = await mountWithSetting(setting);

          await mounted.wrapper.vm.dismissAddReposBanner();

          return { ...mounted, setting };
        };

        it('should put the previous value back', async() => {
          const { setting } = await dismiss();

          expect(setting.value).toStrictEqual('');
        });

        it('should show the error in a growl', async() => {
          const { dispatch } = await dismiss();

          expect(dispatch).toHaveBeenCalledWith('growl/fromError', { title: 'plugins.addRepos.dismissError', err: error });
        });

        it('should log the error', async() => {
          await dismiss();

          expect(consoleError).toHaveBeenCalledWith('Failed to dismiss the add extension repositories banner', error);
        });
      });
    });

    describe('canDismissAddReposBanner', () => {
      it.each([
        ['the setting can be updated', settingOf({ canUpdate: true }), true],
        ['the setting cannot be updated', settingOf({ canUpdate: false }), false],
        ['the setting is missing', undefined, false],
      ])('should reflect whether %s', async(_, setting, expected) => {
        const { wrapper: w } = await mountWithSetting(setting);

        expect(w.vm.canDismissAddReposBanner).toStrictEqual(expected);
      });
    });

    describe('ExtensionRepoBanners', () => {
      it.each([true, false])('should be told the banner is dismissable: %s', async(canUpdate) => {
        const { wrapper: w } = await mountWithSetting(settingOf({ canUpdate }));

        expect(w.findComponent(ExtensionRepoBanners).props('addReposBannerDismissable')).toStrictEqual(canUpdate);
      });

      it('should dismiss the banner when it emits dismiss-add-repos', async() => {
        const setting = settingOf();
        const { wrapper: w } = await mountWithSetting(setting);

        w.findComponent(ExtensionRepoBanners).vm.$emit('dismiss-add-repos');

        expect(setting.save).toHaveBeenCalledWith();
      });
    });
  });
});
