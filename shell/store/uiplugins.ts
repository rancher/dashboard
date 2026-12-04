/* eslint-disable @typescript-eslint/explicit-module-boundary-types */
// We already have a 'plugins' store, which is for cluster drivers
// This store is for the instsall UI plugins

// import { addObject, removeObject } from '@shell/utils/array';

import { Plugin } from '@shell/core/plugin';
import { ExtensionTheme } from '@shell/core/types';
import { SETTING } from '@shell/config/settings';
import { MANAGEMENT } from '@shell/config/types';
import { EXTENSION_BRAND } from '@shell/store/prefs';
import { parseBrandSetting } from '@shell/utils/brand';
import { VuexStoreGetters } from '@shell/types/store/vuex';

type ThemeLoad = 'loading' | 'loaded' | 'failed';

interface UIPluginState {
  plugins: Plugin[],
  errors: any,
  ready: boolean,
  themeLoads: { [key: string]: ThemeLoad },
}

interface LoadError {
  name: string,
  error: boolean,
}

export const state = function(): UIPluginState {
  return {
    plugins:    [],
    errors:     {},
    ready:      false,
    themeLoads: {},
  };
};

export const getters = {
  plugins: (state: any) => {
    return state.plugins;
  },

  errors: (state: any) => {
    return state.errors;
  },

  ready: (state: any) => {
    return state.ready;
  },

  /**
   * Themes provided by loaded extensions. When more than one extension provides a key, the last loaded wins
   */
  themes: (state: UIPluginState): (ExtensionTheme & { extension: string })[] => {
    const themes: { [key: string]: ExtensionTheme & { extension: string } } = {};

    state.plugins.forEach((plugin) => {
      plugin.themes.forEach(({ key, label }) => {
        themes[key] = {
          key, label, extension: plugin.name
        };
      });
    });

    return Object.values(themes);
  },

  themeLoad: (state: UIPluginState) => (key: string): ThemeLoad | undefined => {
    return state.themeLoads[key];
  },

  /**
   * Key of the extension theme to use: the user's choice, else the admin's, else '' (none).
   * A choice that isn't registered or failed to load steps down to the next
   */
  activeTheme: (state: UIPluginState, getters: VuexStoreGetters, rootState: unknown, rootGetters: VuexStoreGetters): string => {
    const userTheme = rootGetters['prefs/get'](EXTENSION_BRAND);
    const { extensionBrand: adminTheme } = parseBrandSetting(rootGetters['management/byId'](MANAGEMENT.SETTING, SETTING.BRAND)?.value);

    return [userTheme, adminTheme].find((key) => key && state.themeLoads[key] !== 'failed' && getters.themes.some((t: ExtensionTheme) => t.key === key)) || '';
  },
};

export const mutations = {
  setError(state: UIPluginState, error: LoadError) {
    state.errors[error.name] = error.error;
  },

  addPlugin(state: UIPluginState, plugin: Plugin) {
    // TODO: Duplicates?
    state.plugins.push(plugin);
  },

  removePlugin(state: UIPluginState, pluginName: string) {
    const index = state.plugins.findIndex((p) => p.name === pluginName);

    if (index !== -1) {
      state.plugins.splice(index, 1);
    }
  },

  setReady(state: UIPluginState, ready: boolean) {
    state.ready = ready;
  },

  setThemeLoad(state: UIPluginState, { key, load }: { key: string, load: ThemeLoad }) {
    state.themeLoads[key] = load;
  },
};

export const actions = {
  setError( { commit }: any, error: LoadError ) {
    commit('setError', error);
  },

  addPlugin({ commit }: any, plugin: Plugin) {
    commit('addPlugin', plugin);
  },

  removePlugin({ commit }: any, pluginName: string) {
    commit('removePlugin', pluginName);
  },

  setReady( { commit }: any, ready: boolean ) {
    commit('setReady', ready);
  },

  /**
   * Load an extension theme's stylesheet, once per key. A failure is logged and marks the theme as failed
   */
  async loadTheme({ state, commit, rootState }: any, key: string) {
    if (state.themeLoads[key]) {
      return;
    }

    commit('setThemeLoad', { key, load: 'loading' });

    try {
      const load = rootState.$extension?.getDynamic('theme', key);

      if (!load) {
        throw new Error('no load function registered');
      }

      await load();
      commit('setThemeLoad', { key, load: 'loaded' });
    } catch (e) {
      console.error(`Failed to load extension theme "${ key }"`, e); // eslint-disable-line no-console
      commit('setThemeLoad', { key, load: 'failed' });
    }
  },
};
