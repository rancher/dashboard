import { markRaw } from 'vue';
import { productsLoaded } from '@shell/store/type-map';
import { clearModelCache } from '@shell/plugins/dashboard-store/model-loader';
import { EXT_IDS, Plugin } from './plugin';
import { PluginRoutes } from './plugin-routes';
import { UI_PLUGIN_BASE_URL } from '@shell/config/uiplugins';
import { ExtensionPoint } from './types';
import { addLinkInterceptor, removeLinkInterceptor } from '@shell/plugins/clean-html';
import { forgetExtensionProductRouting } from '@shell/core/plugin-products-route-registry';

export const DEVELOPER_LOAD_NAME_SUFFIX = '-developer-load';

export const createExtensionManager = (context) => {
  const {
    app, store, $axios, redirect
  } = context;
  const dynamic = {};
  const validators = {};
  let _lastLoaded = 0;

  // Track which plugin loaded what, so we can unload stuff
  const plugins = {};

  const pluginRoutes = new PluginRoutes(app.router);

  const uiConfig = {};

  // Builtin extensions - these are registered when the UI loads and then initialized/loaded at the same time as the external extensions
  let builtin = [];

  // Product extends waiting for the product they extend to be registered - see `applyProductConfig`
  let pendingExtends = [];

  // Bumped whenever routes are added to vue-router after the extension that owns them loaded. The
  // products navigation guard compares it to see whether the route it is navigating to may now
  // match one of them.
  let lateRoutesAdded = 0;

  function addLateRoutes(routes) {
    if (routes.length) {
      pluginRoutes.addRoutes(routes);
      lateRoutesAdded++;
    }
  }

  function isProductRegistered(productName) {
    const productByName = store.getters['type-map/productByName'];

    // `addProduct` strips dashes from the product name, but the extension extending it may not have
    return !!(productByName(productName) || productByName(productName.replaceAll('-', '')));
  }

  for (const ep in ExtensionPoint) {
    uiConfig[ExtensionPoint[ep]] = {};
  }

  /**
   * When an extension adds a model extension, it provides the class - we will instantiate that class and store and use that
   */
  function instantiateModelExtension($extension, clz) {
    const context = {
      dispatch: store.dispatch,
      getters:  store.getters,
      t:        store.getters['i18n/t'],
      $axios,
      $extension,
    };

    return new clz(context);
  }

  return {
    // Plugins should not use these - but we will pass them in for now as a 2nd argument
    // in case there are use cases not covered that require direct access - we may remove access later
    internal() {
      const internal = {
        app,
        store,
        $axios,
        redirect,
        plugins: this
      };

      return internal;
    },

    // Load a plugin from a UI package
    loadPluginAsync(plugin) {
      const { name, version } = plugin;
      let id = `${ name }-${ version }`;
      let url;

      // for a developer load, we need to remove the suffix applied
      // otherwise the extension won't load correctly
      // but with this at least we won't hit developer loaded cards find charts
      // when they aren't supposed to
      if (id.includes(DEVELOPER_LOAD_NAME_SUFFIX)) {
        id = id.replace(DEVELOPER_LOAD_NAME_SUFFIX, '');
      }

      // this is where a developer load hits (direct=true, developer=true)
      if (plugin?.metadata?.direct === 'true') {
        url = plugin.endpoint;
      } else {
      // See if the plugin has a main metadata property set
        const main = plugin?.metadata?.main || `${ id }.umd.min.js`;

        url = `${ UI_PLUGIN_BASE_URL }/${ name }/${ version }/plugin/${ main }`;
      }

      return this.loadAsync(id, url);
    },

    // Load a plugin from a UI package
    loadAsync(id, mainFile) {
      return new Promise((resolve, reject) => {
      // The plugin is already loaded so we should avoid loading it again.
      // This will primarily affect plugins that load prior to authentication and we attempt to load again after authentication.
        if (document.getElementById(id)) {
          return resolve();
        }
        const moduleUrl = mainFile;
        const element = document.createElement('script');

        element.src = moduleUrl;
        element.type = 'text/javascript';
        element.async = true;
        element.id = id;
        element.dataset.purpose = 'extension';

        element.onload = () => {
          if (!window[id] || (typeof window[id].default !== 'function')) {
            return reject(new Error('Could not load plugin code'));
          }

          // Update the timestamp that new plugins were loaded - may be needed
          // to update caches when new plugins are loaded
          _lastLoaded = new Date().getTime();

          // name is the name of the plugin, including the version number
          const plugin = new Plugin(id);

          plugins[id] = plugin;

          // Initialize the plugin
          try {
            window[id].default(plugin, this.internal());
          } catch (e) {
            delete plugins[id];

            console.error(`Could not initialize plugin ${ id }`, e); // eslint-disable-line no-console

            return reject(new Error(`Could not initialize plugin ${ id } - ${ e?.message }`));
          }

          // Load all of the types etc from the plugin
          this.applyPlugin(plugin);

          // Add the plugin to the store
          store.dispatch('uiplugins/addPlugin', plugin);

          resolve();
        };

        element.onerror = (e) => {
          element.parentElement.removeChild(element);

          // Massage the error into something useful
          const errorMessage = `Failed to load script from '${ e.target.src }'`;

          console.error(errorMessage, e); // eslint-disable-line no-console
          reject(new Error(errorMessage)); // This is more useful where it's used
        };

        document.head.appendChild(element);
      });
    },

    /**
     * Load the builtin extensions by initializing them in turn
     */
    loadBuiltinExtensions() {
      builtin.forEach((ext) => {
        this.initBuiltinExtension(ext.id, ext.module);
      });

      // We've loaded the builtin extensions, so clear out the list so we don't load again
      builtin = [];
    },

    /**
     * Register a builtin extension that should be loaded
     *
     * Used by the dynamic loader when a plugin is included in the build (see shell/vite/dynamic-modules.mjs)
     */
    registerBuiltinExtension(id, module) {
      builtin.push({ id, module });
    },

    /**
     * Initialize a builtin extension
     *
     * This is only used by the 'loadBuiltinExtensions' function above
     */
    initBuiltinExtension(id, module) {
      const plugin = new Plugin(id);

      // Mark the plugin as being built-in
      plugin.builtin = true;

      plugins[id] = plugin;

      // Initialize the plugin
      const p = module;

      try {
        const load = p.default(plugin, this.internal());

        // The function must explicitly return false to skip loading of the extension (this is only allows on builtin extensions)
        // Only built-in extensions can return that they should not be loaded, because the extension can still do 'things'
        // in its init code (inject code, styles etc), so we do not want to hide an extension that has 'partially' loaded,
        // just because it tells us it should not load.
        // Built-in extensions are compiled into the app, so there is a level of trust assumed with them
        if (load !== false) {
          // Update last load so that the translations get loaded
          _lastLoaded = new Date().getTime();

          // Load all of the types etc from the extension
          this.applyPlugin(plugin);

          // Add the extension to the store
          store.dispatch('uiplugins/addPlugin', plugin);
        } else {
          // Plugin did not load, so remove it so it is not shown as loaded
          delete plugins[id];
        }
      } catch (e) {
        console.error(`Error loading extension ${ plugin.name }`); // eslint-disable-line no-console
        console.error(e); // eslint-disable-line no-console

        // Plugin did not load, so remove it so it is not shown as loaded
        delete plugins[id];
      }
    },

    async logout() {
      const all = Object.values(plugins);

      for (let i = 0; i < all.length; i++) {
        const plugin = all[i];

        if (plugin.builtin) {
          continue;
        }

        try {
          await this.removePlugin(plugin.name);
        } catch (e) {
          console.error('Error removing extension', e); // eslint-disable-line no-console
        }

        delete plugins[plugin.id];
      }
    },

    // Remove the plugin
    async removePlugin(name) {
      const plugin = Object.values(plugins).find((p) => p.name === name);

      if (!plugin) {
        return;
      }

      const promises = [];

      plugin.productNames.forEach((product) => {
        promises.push(store.dispatch('type-map/removeProduct', { product, plugin }));
      });

      // Forget the routing of the products this plugin owns. Keyed off productConfigs rather than
      // productNames, which also holds the products this plugin merely extends - forgetting one of
      // those would drop the routing of a product another extension still owns.
      plugin.productConfigs?.filter((p) => p.newProduct).forEach((p) => forgetExtensionProductRouting(p.productName));

      // Stop waiting to extend products on behalf of this plugin
      pendingExtends = pendingExtends.filter((p) => p.plugin !== plugin);

      // Remove all of the types
      Object.keys(plugin.types).forEach((typ) => {
        Object.keys(plugin.types[typ]).forEach((name) => {
          this.unregister(typ, name);

          if (typ === EXT_IDS.MODELS) {
            clearModelCache(name);
          }
        });
      });

      // Remove locales
      plugin.locales.forEach((localeObj) => {
        promises.push(store.dispatch('i18n/removeLocale', localeObj));
      });

      if (plugin.types.models) {
      // Ask the Steve stores to forget any data it has for models that we are removing
        promises.push(...this.removeTypeFromStore(store, 'rancher', Object.keys(plugin.types.models)));
        promises.push(...this.removeTypeFromStore(store, 'management', Object.keys(plugin.types.models)));
      }

      // Call plugin uninstall hooks
      plugin.uninstallHooks.forEach((fn) => fn(plugin, this.internal()));

      // Remove the plugin itself
      promises.push( store.dispatch('uiplugins/removePlugin', name));

      // Unregister vuex stores
      plugin.stores.forEach((pStore) => pStore.unregister(store));

      // Remove validators
      Object.keys(plugin.validators).forEach((key) => {
        delete validators[key];
      });

      // Remove link interceptors
      if (plugin.types.linkInterceptor) {
        Object.keys(plugin.types.linkInterceptor).forEach((name) => {
          removeLinkInterceptor(plugin.types.linkInterceptor[name]);
        });
      }

      await Promise.all(promises);

      // Update last load since we removed a plugin
      _lastLoaded = new Date().getTime();
    },

    removeTypeFromStore(store, storeName, types) {
      return (types || []).map((type) => store.commit(`${ storeName }/forgetType`, type));
    },

    // Apply the plugin based on its metadata
    applyPlugin(plugin) {
      // Themes - the last registration of a key wins, so warn when another extension already provides it
      plugin.themes.forEach(({ key }) => {
        const other = Object.values(plugins).find((p) => p !== plugin && p.themes.some((t) => t.key === key));

        if (other) {
          console.warn(`Extension "${ plugin.name }" provides theme "${ key }", which extension "${ other.name }" already provides. The theme from "${ plugin.name }" will be used`); // eslint-disable-line no-console
        }
      });

    // Types
      Object.keys(plugin.types).forEach((typ) => {
        Object.keys(plugin.types[typ]).forEach((name) => {
          this.register(typ, name, plugin.types[typ][name]);
        });
      });

      // UI Configuration - copy UI config from a plugin into the global uiConfig object
      Object.keys(plugin.uiConfig).forEach((actionType) => {
        Object.keys(plugin.uiConfig[actionType]).forEach((actionLocation) => {
          plugin.uiConfig[actionType][actionLocation].forEach((action) => {
            if (!uiConfig[actionType][actionLocation]) {
              uiConfig[actionType][actionLocation] = [];
            }
            uiConfig[actionType][actionLocation].push(action);
          });
        });
      });

      // l10n
      Object.keys(plugin.l10n).forEach((name) => {
        plugin.l10n[name].forEach((fn) => {
          this.register('l10n', name, fn);
        });
      });

      // Model extensions
      Object.keys(plugin.modelExtensions).forEach((name) => {
        plugin.modelExtensions[name].forEach((fn) => {
          this.register(EXT_IDS.MODEL_EXTENSION, name, instantiateModelExtension(this, fn));
        });
      });

      // Initialize the product if the store is ready
      if (productsLoaded()) {
        this.loadProducts([plugin]);
      }

      // Register vuex stores
      plugin.stores.forEach((pStore) => pStore.register()(store));

      // Locales
      plugin.locales.forEach((localeObj) => {
        store.dispatch('i18n/addLocale', localeObj);
      });

      // Routes
      pluginRoutes.addRoutes(plugin.routes);

      // Validators
      Object.keys(plugin.validators).forEach((key) => {
        validators[key] = plugin.validators[key];
      });

      // Link Interceptors
      if (dynamic.linkInterceptor) {
        Object.keys(dynamic.linkInterceptor).forEach((name) => {
          addLinkInterceptor(dynamic.linkInterceptor[name], name);
        });
      }
    },

    /**
   * Register 'something' that can be dynamically loaded - e.g. model, edit, create, list, i18n
   * @param {String} type type of thing to register, e.g. 'edit'
   * @param {String} name unique name of 'something'
   * @param {Function} fn function that dynamically loads the module for the thing being registered
   */
    register(type, name, fn) {
      if (!dynamic[type]) {
        dynamic[type] = {};
      }

      // Accumulate l10n resources and model extensions rather than replace
      if (type === 'l10n' || type === EXT_IDS.MODEL_EXTENSION) {
        if (!dynamic[type][name]) {
          dynamic[type][name] = [];
        }

        dynamic[type][name].push(fn);
      } else {
        dynamic[type][name] = fn;
      }
    },

    unregister(type, name, fn) {
      if (type === 'l10n') {
        if (dynamic[type]?.[name]) {
          const index = dynamic[type][name].find((func) => func === fn);

          if (index !== -1) {
            dynamic[type][name].splice(index, 1);
          }
        }
      } else if (dynamic[type]?.[name]) {
        delete dynamic[type][name];
      }
    },

    // Internal use only
    _add(id, plugin) {
      plugins[id] = plugin;
    },

    // For debugging
    getAll() {
      return dynamic;
    },

    getPlugins() {
      return plugins;
    },

    getDynamic(typeName, name) {
      const result = dynamic[typeName]?.[name];

      // Component definitions must never be made reactive: storing one in reactive
      // state makes Vue proxy it, which triggers a dev warning and adds needless
      // reactivity overhead when rendered via <component :is>. Mark components raw
      // centrally here so every call site is covered. Other dynamic types (models,
      // l10n, provisioners, …) are not components and are returned untouched.
      if (typeName === 'component' && result) {
        return markRaw(result);
      }

      return result;
    },

    getValidator(name) {
      return validators[name];
    },

    /**
   * Return the UI configuration for the given type and location
   */
    getUIConfig(type, uiArea) {
      return uiConfig[type]?.[uiArea] || [];
    },

    /**
   * Returns all UI Configuration (useful for debugging)
   */
    getAllUIConfig() {
      return uiConfig;
    },

    // Timestamp that a UI package was last loaded
    // Typically used to invalidate caches (e.g. i18n) when new plugins are loaded
    get lastLoad() {
      return _lastLoaded;
    },
    /**
     *
     * @param {*} context is of type ClusterProvisionerContext
     *  Example:
     *  dispatch:   this.$store.dispatch,
        getters:    this.$store.getters,
        axios:      this.$store.$axios,
        $extension: this.$store.app.$extension,
        t:          (...args) => this.t.apply(this, args),
        isCreate:   this.isCreate,
        isEdit:     this.isEdit,
        isView:     this.isView,
     * @returns array of all extension provisioners
     */

    getProviders(context) {
      // Custom Providers from extensions - initialize each with the store and the i18n service
      // Wrap in try ... catch, to prevent errors in an extension breaking the page

      const extensions = context.$extension.listDynamic('provisioner').map((name) => {
        try {
          const provisioner = context.$extension.getDynamic('provisioner', name);

          const defaults = {
            isCreate: false,
            isEdit:   false,
            isView:   false
          };

          return new provisioner({ ...defaults, ...context });
        } catch (e) {
          console.error('Error loading provisioner(s) from extensions', e); // eslint-disable-line no-console
        }
      }).filter((ext) => !!ext);

      return extensions;
    },

    listDynamic(typeName) {
      if (!dynamic[typeName]) {
        return [];
      }

      return Object.keys(dynamic[typeName]);
    },

    // Get the products provided by plugins
    get products() {
      return dynamic.products || [];
    },

    /**
     * How many times routes have been added to vue-router after the extension that owns them loaded
     */
    get lateRoutesAdded() {
      return lateRoutesAdded;
    },

    // Load all of the products provided by plugins
    loadProducts(loadPlugins) {
      // Every loaded plugin is about to be applied - see `reportPendingExtends` below
      const allPlugins = !loadPlugins;

      if (!loadPlugins) {
        loadPlugins = Object.values(plugins);
      }

      // Ensure builtin plugins are processed before external plugins so that
      // core + builtin products are registered first and available for extending
      const orderedPlugins = [...loadPlugins.filter((p) => p.builtin), ...loadPlugins.filter((p) => !p.builtin)];

      orderedPlugins.forEach((plugin) => {
        if (plugin.products) {
          plugin.products.forEach(async(p) => {
            const impl = await p;

            if (impl.init) {
              impl.init(plugin, store);
            }
          });
        }

        // Load products and product extensions using the simpler API
        if (plugin.productConfigs?.length) {
          // Add new products first
          plugin.productConfigs.filter((p) => p.newProduct).forEach((productConfig) => {
            this.applyProductConfig(plugin, productConfig);
          });

          // Extend existing products after new products are added
          plugin.productConfigs.filter((p) => !p.newProduct).forEach((productConfig) => {
            this.applyProductConfig(plugin, productConfig);
          });
        }

        // Apply all type configurations
        if (plugin.resourceTypeConfigs?.length) {
          plugin.resourceTypeConfigs.forEach((resourceTypeConfig) => {
            resourceTypeConfig.apply(plugin, store, app.router, pluginRoutes);
          });
        }
      });

      // One of the products added above may be what an extension applied earlier is waiting for
      this.applyPendingExtends();

      if (allPlugins) {
        // Nothing still waiting can be satisfied by an extension that has already loaded
        this.reportPendingExtends();
      }
    },

    /**
     * Apply one of the product registrations (`addProduct` or `extendProduct`) of a plugin.
     *
     * Extensions load in whatever order their code arrives, so the product an extension extends may
     * not be registered yet. That extend waits until it is - see `applyPendingExtends`.
     *
     * A registration that fails is logged and flagged against its extension rather than thrown, so
     * that one broken extension can't stop the products of the others being applied, or block the
     * navigation that applies them.
     */
    applyProductConfig(plugin, productConfig) {
      if (!productConfig.newProduct && !isProductRegistered(productConfig.productName)) {
        pendingExtends.push({ plugin, productConfig });

        return;
      }

      try {
        productConfig.apply(plugin, store, addLateRoutes);
      } catch (e) {
        console.error(`Error applying the products of extension ${ plugin.name }`, e); // eslint-disable-line no-console
        store.dispatch('uiplugins/setError', { name: plugin.name, error: 'plugins.error.generic' }); // i18n-uses plugins.error.generic
      }
    },

    /**
     * Apply the product extends that were waiting for a product which is now registered
     */
    applyPendingExtends() {
      const ready = pendingExtends.filter(({ productConfig }) => isProductRegistered(productConfig.productName));

      if (!ready.length) {
        return;
      }

      pendingExtends = pendingExtends.filter((p) => !ready.includes(p));

      ready.forEach(({ plugin, productConfig, reported }) => {
        // Clear the error flagged while it waited, unless the plugin is still waiting on another product
        if (reported && !pendingExtends.some((p) => p.plugin === plugin && p.reported)) {
          store.dispatch('uiplugins/setError', { name: plugin.name, error: false });
        }

        this.applyProductConfig(plugin, productConfig);
      });
    },

    /**
     * Report the product extends still waiting for the product they extend - it isn't installed,
     * failed to load, or the name is wrong. They keep waiting, in case that product turns up later
     * (e.g. it is installed from the Extensions page).
     */
    reportPendingExtends() {
      pendingExtends.filter((p) => !p.reported).forEach((pending) => {
        const { plugin, productConfig } = pending;

        pending.reported = true;

        console.error(`Extension ${ plugin.name } extends product "${ productConfig.productName }", which is not registered. Its pages for that product will not show until it is.`); // eslint-disable-line no-console
        store.dispatch('uiplugins/setError', { name: plugin.name, error: 'plugins.error.extendedProductMissing' }); // i18n-uses plugins.error.extendedProductMissing
      });
    },
  };
};
