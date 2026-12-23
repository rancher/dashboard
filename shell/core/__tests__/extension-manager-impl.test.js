import { reactive, isReactive } from 'vue';
import { DEVELOPER_LOAD_NAME_SUFFIX, createExtensionManager } from '@shell/core/extension-manager-impl';
import {
  getExtensionProductRouting,
  registerExtensionProductRouting,
  resetExtensionProductRouting,
} from '@shell/core/plugin-products-route-registry';

// Mock external dependencies
jest.mock('@shell/store/type-map', () => ({ productsLoaded: jest.fn().mockReturnValue(true) }));

jest.mock('@shell/plugins/dashboard-store/model-loader', () => ({ clearModelCache: jest.fn() }));

jest.mock('@shell/config/uiplugins', () => ({ UI_PLUGIN_BASE_URL: '/api/v1/uiplugins' }));

jest.mock('@shell/plugins/clean-html', () => ({
  addLinkInterceptor:    jest.fn(),
  removeLinkInterceptor: jest.fn(),
}));

// Mock the Plugin class
jest.mock('@shell/core/plugin', () => {
  return {
    Plugin: jest.fn().mockImplementation((id, packageName) => ({
      id,
      name:            id,
      packageName:     packageName || id,
      builtin:         false,
      types:           {},
      uiConfig:        {},
      l10n:            {},
      modelExtensions: {},
      stores:          [],
      locales:         [],
      routes:          [],
      validators:      {},
      uninstallHooks:  [],
      productNames:    [],
      products:        [],
    })),
    EXT_IDS: {
      MODELS:          'models',
      MODEL_EXTENSION: 'model-extension'
    }
  };
});

// Mock ExtensionPoint — only EDIT_YAML, simulating an older dashboard (e.g. 2.13)
// that does not know about newer ExtensionPoints like 'Table'.
// The ensureUIConfigCompat tests override this to include TABLE for plugin-helpers,
// simulating an extension shipping a newer shell.
jest.mock('@shell/core/types', () => ({
  ExtensionPoint: { EDIT_YAML: 'edit-yaml' },
  ActionLocation: { TABLE: 'table-action' },
  CardLocation:   {},
}));

jest.mock('@shell/utils/platform', () => ({ isMac: false }));
jest.mock('@shell/utils/string', () => ({
  ucFirst:   jest.fn((s) => s),
  randomStr: jest.fn(() => 'abc123'),
}));
jest.mock('@shell/config/query-params', () => ({
  _EDIT:   'edit',
  _CONFIG: 'config',
  _DETAIL: 'detail',
  _LIST:   'list',
  _CREATE: 'create',
}));
jest.mock('@shell/utils/router', () => ({ getProductFromRoute: jest.fn() }));
jest.mock('@shell/utils/object', () => ({ isEqual: jest.fn() }));

// Mock PluginRoutes
jest.mock('@shell/core/plugin-routes', () => {
  return { PluginRoutes: jest.fn().mockImplementation(() => ({ addRoutes: jest.fn() })) };
});

describe('extension Manager', () => {
  let mockStore;
  let mockApp;
  let context;
  let manager;

  beforeEach(() => {
    jest.clearAllMocks();

    // Setup Mock Context
    mockStore = {
      getters:  { 'i18n/t': jest.fn() },
      dispatch: jest.fn(),
      commit:   jest.fn(),
    };

    mockApp = { router: {} };

    context = {
      app:      mockApp,
      store:    mockStore,
      $axios:   {},
      redirect: jest.fn(),
    };

    // Clean up DOM from previous tests
    document.head.innerHTML = '';
    document.body.innerHTML = '';

    // Create a fresh extension manager for each test
    manager = createExtensionManager(context);
  });

  describe('factory Pattern', () => {
    it('creates independent manager instances', () => {
      const instance1 = createExtensionManager(context);
      const instance2 = createExtensionManager(context);

      expect(instance1).toBeDefined();
      expect(instance2).toBeDefined();
      expect(instance1).not.toBe(instance2);
    });

    it('provides access to internal context', () => {
      const internal = manager.internal();

      expect(internal).toBeDefined();
      expect(internal.app).toBe(mockApp);
      expect(internal.store).toBe(mockStore);
      expect(internal.$axios).toBeDefined();
      expect(internal.redirect).toBeDefined();
      expect(internal.plugins).toBe(manager);
    });
  });

  describe('registration (Dynamic)', () => {
    it('registers and retrieves a dynamic component', () => {
      const mockFn = jest.fn();

      manager.register('component', 'my-component', mockFn);

      const retrieved = manager.getDynamic('component', 'my-component');

      expect(retrieved).toBe(mockFn);
    });

    it('marks retrieved dynamic components as raw so they are never made reactive', () => {
      const component = { name: 'MyComponent', render: () => null };

      manager.register('component', 'my-component', component);

      const retrieved = manager.getDynamic('component', 'my-component');

      // Same definition is returned, but flagged raw so wrapping it in reactive
      // state leaves it un-proxied (avoids the Vue reactive-component warning).
      expect(retrieved).toBe(component);
      expect(isReactive(reactive({ retrieved }).retrieved)).toBe(false);
    });

    it('does not markRaw non-component dynamic types', () => {
      const model = { some: 'value' };

      manager.register('models', 'my-model', model);

      const retrieved = manager.getDynamic('models', 'my-model');

      expect(retrieved).toBe(model);
      expect(isReactive(reactive({ retrieved }).retrieved)).toBe(true);
    });

    it('unregisters a dynamic component', () => {
      const mockFn = jest.fn();

      manager.register('component', 'my-component', mockFn);
      manager.unregister('component', 'my-component');

      const retrieved = manager.getDynamic('component', 'my-component');

      expect(retrieved).toBeUndefined();
    });

    it('accumulates l10n resources', () => {
      const mockFn1 = jest.fn();
      const mockFn2 = jest.fn();

      manager.register('l10n', 'en-us', mockFn1);
      manager.register('l10n', 'en-us', mockFn2);

      const retrieved = manager.getDynamic('l10n', 'en-us');

      expect(Array.isArray(retrieved)).toBe(true);
      expect(retrieved).toHaveLength(2);
      expect(retrieved).toContain(mockFn1);
      expect(retrieved).toContain(mockFn2);
    });

    it('lists dynamic registrations by type', () => {
      manager.register('component', 'comp1', jest.fn());
      manager.register('component', 'comp2', jest.fn());
      manager.register('edit', 'edit1', jest.fn());

      const components = manager.listDynamic('component');
      const edits = manager.listDynamic('edit');

      expect(components).toHaveLength(2);
      expect(components).toContain('comp1');
      expect(components).toContain('comp2');
      expect(edits).toHaveLength(1);
      expect(edits).toContain('edit1');
    });
  });

  describe('loadPluginAsync (URL Generation)', () => {
    beforeEach(() => {
      // Mock the internal loadAsync so we only test URL generation here
      jest.spyOn(manager, 'loadAsync').mockImplementation().mockResolvedValue();
    });

    it('generates correct URL for standard plugin', async() => {
      const pluginData = { name: 'elemental', version: '1.0.0' };
      const expectedId = 'elemental-1.0.0';
      const expectedUrl = `/api/v1/uiplugins/elemental/1.0.0/plugin/elemental-1.0.0.umd.min.js`;

      await manager.loadPluginAsync(pluginData);

      expect(manager.loadAsync).toHaveBeenCalledWith(expectedId, expectedUrl, 'elemental');
    });

    it('handles custom main file from metadata', async() => {
      const pluginData = {
        name:     'custom-plugin',
        version:  '2.0.0',
        metadata: { main: 'custom.js' }
      };
      const expectedUrl = `/api/v1/uiplugins/custom-plugin/2.0.0/plugin/custom.js`;

      await manager.loadPluginAsync(pluginData);

      expect(manager.loadAsync).toHaveBeenCalledWith('custom-plugin-2.0.0', expectedUrl, 'custom-plugin');
    });

    it('handles "direct" metadata plugins', async() => {
      const pluginData = {
        name:     'direct-plugin',
        version:  '1.0.0',
        endpoint: 'http://localhost:8000/plugin.js',
        metadata: { direct: 'true' }
      };

      await manager.loadPluginAsync(pluginData);

      expect(manager.loadAsync).toHaveBeenCalledWith('direct-plugin-1.0.0', 'http://localhost:8000/plugin.js', 'direct-plugin');
    });

    it('removes developer suffix from ID', async() => {
      const pluginData = {
        name:    `my-plugin${ DEVELOPER_LOAD_NAME_SUFFIX }`,
        version: '1.0.0'
      };

      await manager.loadPluginAsync(pluginData);

      const expectedIdWithoutSuffix = 'my-plugin-1.0.0';

      expect(manager.loadAsync).toHaveBeenCalledWith(
        expectedIdWithoutSuffix,
        expect.any(String),
        'my-plugin'
      );
    });
  });

  describe('loadAsync (Script Injection)', () => {
    it('resolves immediately if element already exists', async() => {
      const id = 'existing-plugin';
      const script = document.createElement('script');

      script.id = id;
      document.body.appendChild(script);

      await expect(manager.loadAsync(id, 'url.js')).resolves.toBeUndefined();

      document.body.removeChild(script);
    });

    it('injects script tag and initializes plugin on load', async() => {
      const pluginId = 'test-plugin';
      const pluginUrl = 'http://test.com/plugin.js';

      // Mock the window object to simulate the plugin loading into global scope
      const mockPluginInit = jest.fn();

      window[pluginId] = { default: mockPluginInit };

      // Start the load
      const loadPromise = manager.loadAsync(pluginId, pluginUrl);

      // Find the injected script tag in the DOM
      const script = document.head.querySelector(`script[id="${ pluginId }"]`);

      expect(script).toBeTruthy();
      expect(script.src).toBe(pluginUrl);
      expect(script.dataset.purpose).toBe('extension');

      // Manually trigger the onload event
      script.onload();

      // Await the promise
      await loadPromise;

      // Assertions
      expect(mockPluginInit).toHaveBeenCalledWith(
        expect.objectContaining({ id: pluginId, packageName: pluginId }),
        expect.objectContaining({
          app:      mockApp,
          store:    mockStore,
          $axios:   {},
          redirect: expect.any(Function),
          plugins:  manager
        })
      );
      expect(mockStore.dispatch).toHaveBeenCalledWith('uiplugins/addPlugin', expect.objectContaining({ id: pluginId }));

      // Cleanup
      delete window[pluginId];
    });

    it('passes the package name without version to the Plugin constructor', async() => {
      const pluginId = 'vulnerability-scanner-0.9.2';
      const packageName = 'vulnerability-scanner';
      const mockPluginInit = jest.fn();

      window[pluginId] = { default: mockPluginInit };

      const loadPromise = manager.loadAsync(pluginId, 'http://test.com/vuln.js', packageName);
      const script = document.head.querySelector(`script[id="${ pluginId }"]`);

      script.onload();
      await loadPromise;

      expect(mockPluginInit).toHaveBeenCalledWith(
        expect.objectContaining({ id: pluginId, packageName }),
        expect.anything()
      );

      delete window[pluginId];
    });

    it('rejects if plugin code is not available', async() => {
      const pluginId = 'missing-plugin';
      const loadPromise = manager.loadAsync(pluginId, 'test.js');

      const script = document.head.querySelector(`script[id="${ pluginId }"]`);

      // Don't set window[pluginId], simulate missing plugin
      script.onload();

      await expect(loadPromise).rejects.toThrow('Could not load plugin code');
    });

    it('rejects if plugin initialization fails', async() => {
      const pluginId = 'error-plugin';
      const mockPluginInit = jest.fn().mockImplementation(() => {
        throw new Error('Init error');
      });

      window[pluginId] = { default: mockPluginInit };

      const loadPromise = manager.loadAsync(pluginId, 'test.js');

      const script = document.head.querySelector(`script[id="${ pluginId }"]`);

      script.onload();

      await expect(loadPromise).rejects.toThrow('Could not initialize plugin');

      delete window[pluginId];
    });

    it('surfaces the plugin id and original error message when initialization fails', async() => {
      const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation();
      const pluginId = 'surface-error-plugin';
      const originalError = new Error('something went wrong');
      const mockPluginInit = jest.fn().mockImplementation(() => {
        throw originalError;
      });

      window[pluginId] = { default: mockPluginInit };

      const loadPromise = manager.loadAsync(pluginId, 'test.js');
      const script = document.head.querySelector(`script[id="${ pluginId }"]`);

      script.onload();

      await expect(loadPromise).rejects.toThrow(`Could not initialize plugin ${ pluginId } - ${ originalError.message }`);
      expect(consoleErrorSpy).toHaveBeenCalledWith(`Could not initialize plugin ${ pluginId }`, originalError);

      consoleErrorSpy.mockRestore();
      delete window[pluginId];
    });

    it('rejects if script load fails', async() => {
      const pluginId = 'fail-plugin';
      const loadPromise = manager.loadAsync(pluginId, 'bad-url.js');

      const script = document.head.querySelector(`script[id="${ pluginId }"]`);

      // Trigger error
      script.onerror({ target: { src: 'bad-url.js' } });

      await expect(loadPromise).rejects.toThrow('Failed to load script');
    });
  });

  describe('builtin extensions', () => {
    it('registers and loads builtin extensions', () => {
      const mockModule = {
        default: jest.fn().mockImplementation((plugin) => {
          plugin.types.models = { TestModel: jest.fn() };
        })
      };

      manager.registerBuiltinExtension('builtin-test', mockModule);
      manager.loadBuiltinExtensions();

      expect(mockModule.default).toHaveBeenCalledWith(expect.objectContaining({ builtin: true }), expect.any(Object));
      expect(mockStore.dispatch).toHaveBeenCalledWith('uiplugins/addPlugin', expect.objectContaining({
        id:      'builtin-test',
        builtin: true
      }));
    });

    it('handles builtin extension that returns false', () => {
      const mockModule = { default: jest.fn().mockReturnValue(false) };

      manager.registerBuiltinExtension('skip-test', mockModule);
      manager.loadBuiltinExtensions();

      expect(mockModule.default).toHaveBeenCalledWith(expect.objectContaining({ builtin: true }), expect.any(Object));
      expect(mockStore.dispatch).not.toHaveBeenCalledWith('uiplugins/addPlugin', expect.anything());
    });

    it('handles errors in builtin extension initialization', () => {
      const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation();
      const mockModule = {
        default: jest.fn().mockImplementation(() => {
          throw new Error('Init failed');
        })
      };

      manager.registerBuiltinExtension('error-builtin', mockModule);
      manager.loadBuiltinExtensions();

      expect(consoleErrorSpy).toHaveBeenCalledWith(expect.objectContaining({}));
      expect(mockStore.dispatch).not.toHaveBeenCalledWith('uiplugins/addPlugin', expect.anything());

      consoleErrorSpy.mockRestore();
    });
  });

  describe('removePlugin', () => {
    const OWNED_PRODUCT = 'ownedprod';
    const EXTENDED_PRODUCT = 'extendedprod';

    /**
     * Loads a builtin plugin that owns one product and extends another, both of them registered
     * in the route registry. The extended product's entry stands in for another extension owning it.
     */
    function loadPluginOwningAndExtending(id) {
      registerExtensionProductRouting(OWNED_PRODUCT, true);
      registerExtensionProductRouting(EXTENDED_PRODUCT, true);

      const mockModule = {
        default: jest.fn().mockImplementation((plugin) => {
          plugin.productNames = [OWNED_PRODUCT, EXTENDED_PRODUCT];
          plugin.productConfigs = [
            {
              newProduct: true, productName: OWNED_PRODUCT, apply: jest.fn()
            },
            {
              newProduct: false, productName: EXTENDED_PRODUCT, apply: jest.fn()
            },
          ];
        })
      };

      manager.registerBuiltinExtension(id, mockModule);
      manager.loadBuiltinExtensions();
    }

    beforeEach(() => {
      resetExtensionProductRouting();
      // Both products are registered, so neither registration waits
      mockStore.getters['type-map/productByName'] = (name) => ({ name, extendable: true });
    });

    it('forgets the routing of a product the plugin owns', async() => {
      loadPluginOwningAndExtending('route-owner');

      await manager.removePlugin('route-owner');

      expect(getExtensionProductRouting(OWNED_PRODUCT)).toBeUndefined();
    });

    it('keeps the routing of a product the plugin only extends', async() => {
      loadPluginOwningAndExtending('route-extender');

      await manager.removePlugin('route-extender');

      expect(getExtensionProductRouting(EXTENDED_PRODUCT)).toStrictEqual({ startRouteWithProduct: true, hasResourceRoutes: false });
    });
  });

  describe('product extends waiting for their product', () => {
    const PRODUCT = 'acmeprod';

    let registered;
    let consoleErrorSpy;

    /** A product registration as `Plugin` holds it. Applying one that adds a product registers it. */
    function productConfig(productName, newProduct) {
      return {
        newProduct,
        productName,
        apply: jest.fn().mockImplementation(() => {
          if (newProduct) {
            registered.add(productName);
          }
        }),
      };
    }

    function loadBuiltin(id, ...productConfigs) {
      const mockModule = {
        default: jest.fn().mockImplementation((plugin) => {
          plugin.productConfigs = productConfigs;
        })
      };

      manager.registerBuiltinExtension(id, mockModule);
      manager.loadBuiltinExtensions();
    }

    beforeEach(() => {
      registered = new Set();
      mockStore.getters['type-map/productByName'] = (name) => (registered.has(name) ? { name, extendable: true } : undefined);
      consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation();
    });

    afterEach(() => {
      consoleErrorSpy.mockRestore();
    });

    it('does not apply an extend whose product is not registered yet', () => {
      const extend = productConfig(PRODUCT, false);

      loadBuiltin('extender', extend);

      expect(extend.apply).not.toHaveBeenCalled();
    });

    it('applies a waiting extend once its product is registered', () => {
      const extend = productConfig(PRODUCT, false);

      loadBuiltin('extender', extend);
      loadBuiltin('owner', productConfig(PRODUCT, true));

      expect(extend.apply).toHaveBeenCalledWith(expect.objectContaining({ name: 'extender' }), mockStore, expect.any(Function));
    });

    it('applies a waiting extend after the product it extends', () => {
      const extend = productConfig(PRODUCT, false);
      const add = productConfig(PRODUCT, true);

      loadBuiltin('extender', extend);
      loadBuiltin('owner', add);

      expect(extend.apply.mock.invocationCallOrder[0]).toBeGreaterThan(add.apply.mock.invocationCallOrder[0]);
    });

    it('finds the product when the extend passed its name with dashes', () => {
      const extend = productConfig('acme-prod', false);

      loadBuiltin('extender', extend);
      loadBuiltin('owner', productConfig(PRODUCT, true));

      expect(extend.apply).toHaveBeenCalledWith(expect.objectContaining({ name: 'extender' }), mockStore, expect.any(Function));
    });

    it('flags an extension when an extend is still waiting after every extension was applied', () => {
      loadBuiltin('extender', productConfig(PRODUCT, false));

      manager.loadProducts();

      expect(mockStore.dispatch).toHaveBeenCalledWith('uiplugins/setError', { name: 'extender', error: 'plugins.error.extendedProductMissing' });
    });

    it('does not flag an extension again for an extend it was already flagged for', () => {
      loadBuiltin('extender', productConfig(PRODUCT, false));

      manager.reportPendingExtends();
      manager.reportPendingExtends();

      expect(mockStore.dispatch.mock.calls.filter(([action]) => action === 'uiplugins/setError')).toHaveLength(1);
    });

    it('clears the flag once the product the extend was waiting for is registered', () => {
      loadBuiltin('extender', productConfig(PRODUCT, false));
      manager.reportPendingExtends();

      loadBuiltin('owner', productConfig(PRODUCT, true));

      expect(mockStore.dispatch).toHaveBeenCalledWith('uiplugins/setError', { name: 'extender', error: false });
    });

    it('stops waiting on behalf of an extension that is removed', async() => {
      const extend = productConfig(PRODUCT, false);

      loadBuiltin('extender', extend);
      await manager.removePlugin('extender');
      loadBuiltin('owner', productConfig(PRODUCT, true));

      expect(extend.apply).not.toHaveBeenCalled();
    });

    it('flags an extension whose product registration throws, instead of throwing', () => {
      const broken = productConfig(PRODUCT, true);

      broken.apply.mockImplementation(() => {
        throw new Error('broken');
      });

      loadBuiltin('broken', broken);

      expect(mockStore.dispatch).toHaveBeenCalledWith('uiplugins/setError', { name: 'broken', error: 'plugins.error.generic' });
    });

    it('still applies the products of other extensions when one throws', () => {
      const broken = productConfig('brokenprod', true);
      const working = productConfig(PRODUCT, true);

      broken.apply.mockImplementation(() => {
        throw new Error('broken');
      });

      loadBuiltin('broken', broken);
      loadBuiltin('working', working);
      working.apply.mockClear();

      manager.loadProducts();

      expect(working.apply).toHaveBeenCalledWith(expect.objectContaining({ name: 'working' }), mockStore, expect.any(Function));
    });

    describe('routes added late', () => {
      /** The function an extend is given to add routes to vue-router straight away */
      function getAddLateRoutes() {
        const extend = productConfig(PRODUCT, false);

        loadBuiltin('owner', productConfig(PRODUCT, true));
        loadBuiltin('extender', extend);

        return extend.apply.mock.calls[0][2];
      }

      it('counts the times routes were added', () => {
        getAddLateRoutes()([{ route: { name: 'late-route' } }]);

        expect(manager.lateRoutesAdded).toBe(1);
      });

      it('does not count an empty list of routes', () => {
        getAddLateRoutes()([]);

        expect(manager.lateRoutesAdded).toBe(0);
      });
    });
  });

  describe('getValidator', () => {
    it('retrieves registered validator', () => {
      const mockValidator = jest.fn();

      manager.register('validator', 'test-validator', mockValidator);

      // Validators are stored separately, simulate applyPlugin behavior
      const plugin = {
        types:           {},
        uiConfig:        {},
        l10n:            {},
        modelExtensions: {},
        stores:          [],
        locales:         [],
        routes:          [],
        validators:      { 'test-validator': mockValidator },
        productNames:    [],
      };

      manager.applyPlugin(plugin);

      const validator = manager.getValidator('test-validator');

      expect(validator).toBe(mockValidator);
    });
  });

  describe('lastLoad timestamp', () => {
    it('updates lastLoad after plugin load', async() => {
      const initialLastLoad = manager.lastLoad;
      const pluginId = 'timestamp-test';

      window[pluginId] = { default: jest.fn() };

      const loadPromise = manager.loadAsync(pluginId, 'test.js');
      const script = document.head.querySelector(`script[id="${ pluginId }"]`);

      script.onload();
      await loadPromise;

      expect(manager.lastLoad).toBeGreaterThan(initialLastLoad);

      delete window[pluginId];
    });
  });

  describe('getUIConfig', () => {
    it('returns UI config for specific type and area', () => {
      const mockAction = { label: 'Test Action' };
      const plugin = {
        types:           {},
        uiConfig:        { 'edit-yaml': { header: [mockAction] } },
        l10n:            {},
        modelExtensions: {},
        stores:          [],
        locales:         [],
        routes:          [],
        validators:      {},
        productNames:    [],
      };

      manager.applyPlugin(plugin);

      const config = manager.getUIConfig('edit-yaml', 'header');

      expect(config).toHaveLength(1);
      expect(config[0]).toBe(mockAction);
    });

    it('returns empty array for non-existent area in valid type', () => {
      // Use a valid ExtensionPoint type that exists in uiConfig
      const config = manager.getUIConfig('edit-yaml', 'non-existent-area');

      expect(config).toStrictEqual([]);
    });

    it('returns empty array for non-existent type', () => {
      // Simulates an extension using a newer ExtensionPoint (e.g. 'Table')
      // that the running dashboard does not have in its uiConfig
      const config = manager.getUIConfig('unknown-type', 'some-area');

      expect(config).toStrictEqual([]);
    });
  });

  describe('ensureUIConfigCompat (via plugin-helpers)', () => {
    // These tests verify that getApplicableExtensionEnhancements tracks missing
    // ExtensionPoint keys and exits early when accessing them.
    // This is the forwards-compatibility mechanism for extensions running on
    // older dashboards that don't know about newer ExtensionPoints (e.g. 'Table').

    const mockRoute = {
      name:   'test',
      params: {},
      query:  {},
      meta:   {},
      hash:   '',
      path:   '/test',
    };

    // Each test needs a fresh plugin-helpers module to reset the _uiConfigPatched tracking.
    // The extension-manager is created with the "old" ExtensionPoint (only EDIT_YAML),
    // then plugin-helpers is re-required with an "upgraded" ExtensionPoint that includes TABLE,
    // simulating an extension built with a newer shell running on an older dashboard.
    let freshGetApplicable;
    let freshManager;

    beforeEach(() => {
      freshManager = createExtensionManager(context);

      // Reset modules so plugin-helpers._uiConfigPatched starts as empty object
      jest.resetModules();

      // Override the types mock so plugin-helpers sees a newer ExtensionPoint with TABLE
      jest.doMock('@shell/core/types', () => ({
        ExtensionPoint: {
          EDIT_YAML: 'edit-yaml',
          TABLE:     'Table',
        },
        ActionLocation: { TABLE: 'table-action' },
        CardLocation:   {},
      }));

      freshGetApplicable = require('@shell/core/plugin-helpers').getApplicableExtensionEnhancements;
    });

    it('returns empty array for missing ExtensionPoint and does not mutate uiConfig', () => {
      // Verify 'Table' is NOT in uiConfig before the call
      const uiConfig = freshManager.getAllUIConfig();

      expect(uiConfig['Table']).toBeUndefined();

      // Call getApplicableExtensionEnhancements which triggers ensureUIConfigCompat
      const result = freshGetApplicable({ $extension: freshManager }, 'Table', 'some-area', mockRoute);

      // Should return empty array for missing extension point
      expect(result).toStrictEqual([]);

      // uiConfig should NOT be mutated - 'Table' should remain undefined
      expect(uiConfig['Table']).toBeUndefined();
    });

    it('does not affect existing ExtensionPoint keys', () => {
      const mockAction = { label: 'Test', locationConfig: {} };
      const plugin = {
        types:           {},
        uiConfig:        { 'edit-yaml': { header: [mockAction] } },
        l10n:            {},
        modelExtensions: {},
        stores:          [],
        locales:         [],
        routes:          [],
        validators:      {},
        productNames:    [],
      };

      freshManager.applyPlugin(plugin);

      const result = freshGetApplicable({ $extension: freshManager }, 'edit-yaml', 'header', mockRoute);

      // Should return the actual action
      expect(result).toHaveLength(1);
      expect(result[0].label).toBe('Test');

      // Existing config should be untouched
      const uiConfig = freshManager.getAllUIConfig();

      expect(uiConfig['edit-yaml'].header).toHaveLength(1);
      expect(uiConfig['edit-yaml'].header[0]).toBe(mockAction);
    });

    it('logs a warning for missing ExtensionPoints', () => {
      const consoleWarnSpy = jest.spyOn(console, 'warn').mockImplementation();

      freshGetApplicable({ $extension: freshManager }, 'Table', 'some-area', mockRoute);

      expect(consoleWarnSpy).toHaveBeenCalledWith(
        expect.stringContaining('Table')
      );

      consoleWarnSpy.mockRestore();
    });

    it('dashboard-side getUIConfig calls remain safe with optional chaining', () => {
      // getUIConfig('Table', ...) should not crash even though 'Table' is missing
      // Returns empty array due to optional chaining in extension-manager
      expect(freshManager.getUIConfig('Table', 'some-area')).toStrictEqual([]);

      // Trigger ensureUIConfigCompat via getApplicableExtensionEnhancements
      const result = freshGetApplicable({ $extension: freshManager }, 'Table', 'some-area', mockRoute);

      // getApplicableExtensionEnhancements exits early and returns empty array
      expect(result).toStrictEqual([]);

      // uiConfig is NOT mutated - 'Table' key still doesn't exist
      const uiConfig = freshManager.getAllUIConfig();

      expect(uiConfig['Table']).toBeUndefined();

      // Direct getUIConfig calls still work safely (optional chaining)
      expect(freshManager.getUIConfig('Table', 'some-area')).toStrictEqual([]);
    });

    it('only logs warning once for each missing ExtensionPoint', () => {
      const consoleWarnSpy = jest.spyOn(console, 'warn').mockImplementation();

      // First call logs warning and tracks 'Table' as missing
      freshGetApplicable({ $extension: freshManager }, 'Table', 'some-area', mockRoute);
      // Second call should not log warning again (already tracked)
      freshGetApplicable({ $extension: freshManager }, 'Table', 'some-area', mockRoute);

      // Warning should only be logged once
      expect(consoleWarnSpy).toHaveBeenCalledTimes(1);

      consoleWarnSpy.mockRestore();
    });
  });
});
