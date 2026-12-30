<script>
import { mapGetters } from 'vuex';
import { mapPref, PLUGIN_DEVELOPER } from '@shell/store/prefs';
import { sortBy } from '@shell/utils/sort';
import genericPluginSvg from '~shell/assets/images/generic-plugin.svg';
import { allHash } from '@shell/utils/promise';
import { CATALOG, UI_PLUGIN, MANAGEMENT } from '@shell/config/types';
import { SETTING } from '@shell/config/settings';
import { fetchOrCreateSetting } from '@shell/utils/settings';
import { getVersionData, isRancherPrime } from '@shell/config/version';
import { NAME as APP_PRODUCT } from '@shell/config/product/apps';
import ActionMenu from '@shell/components/ActionMenuShell';
import Tabbed from '@shell/components/Tabbed/index.vue';
import Tab from '@shell/components/Tabbed/Tab.vue';
import PluginInfoPanel from './PluginInfoPanel.vue';
import SetupUIPlugins from './SetupUIPlugins.vue';
import ExtensionRepoBanners from './ExtensionRepoBanners.vue';
import ExtensionCardGrid from './ExtensionCardGrid.vue';
import {
  UI_PLUGIN_NAMESPACE,
  UI_PLUGIN_METADATA,
  UI_PLUGINS_REPOS,
} from '@shell/config/uiplugins';
import TabTitle from '@shell/components/TabTitle';
import versions from '@shell/utils/versions';
import { repoIndexId } from '@shell/utils/uiplugins-repos';
import { buildExtensionList } from './extension-list';
import { getPluginActions, getSubHeaderItems, getFooterItems, getStatuses } from './extension-cards';

const TABS_VALUES = {
  INSTALLED: 'installed',
  AVAILABLE: 'available',
  BUILTIN:   'builtin',
};

// id of the container holding the extension cards - the tabs render in `tabs-only` mode, so this is
// the tab panel they control
const EXTENSIONS_PANEL_ID = 'extensions-tab-panel';

export default {
  components: {
    ActionMenu,
    Tab,
    Tabbed,
    SetupUIPlugins,
    TabTitle,
    ExtensionRepoBanners,
    ExtensionCardGrid,
  },

  data() {
    return {
      TABS_VALUES,
      EXTENSIONS_PANEL_ID,
      kubeVersion:                    null,
      activeTab:                      '',
      activeTabButtonId:              undefined,
      installing:                     {},
      installedFromRepo:              {},
      errors:                         {},
      plugins:                        [], // The installed plugins
      // Bundle members seen during this visit to the page, as name -> bundle name.
      // Uninstalling a bundle deletes the member CRs, but the extensions stay loaded
      // in the browser until a reload, so the CRs alone stop being enough to
      // recognise them. Remembering them keeps the bundle's members from reappearing
      // as individual cards in the gap between uninstall and reload.
      seenBundleMembers:              {},
      helmOps:                        [], // Helm operations
      addExtensionReposBannerSetting: undefined,
      loading:                        true,
      hasFeatureFlag:                 true,
      defaultIcon:                    genericPluginSvg,
      reloadRequired:                 false,
      rancherVersion:                 null,
      deferredRepoKeys:               []
    };
  },

  created() {
    // Card id -> whether the operation last started on it is a downgrade. Kept apart from
    // `installing`, which the `plugins` watcher clears before Helm reports the operation done
    this.downgradeRequested = {};
  },

  async fetch() {
    const hash = {};

    const isSetup = await this.updateInstallStatus(true);

    if (isSetup) {
      if (this.$store.getters['management/schemaFor'](UI_PLUGIN)) {
        hash.plugins = this.$store.dispatch('management/findAll', { type: UI_PLUGIN });
      }
    }

    if (this.$store.getters['management/schemaFor'](MANAGEMENT.CLUSTER)) {
      hash.localCluster = this.$store.dispatch('management/find', { type: MANAGEMENT.CLUSTER, id: 'local' });
    }

    if (this.$store.getters['management/schemaFor'](CATALOG.OPERATION)) {
      hash.helmOps = this.$store.dispatch('management/findAll', { type: CATALOG.OPERATION });
    }

    // Load apps in UI_PLUGIN_NAMESPACE to determine which repo an extension was installed from
    if (this.$store.getters['management/schemaFor'](CATALOG.APP)) {
      hash.apps = this.$store.dispatch('management/findAll', {
        type: CATALOG.APP,
        opt:  { namespaced: UI_PLUGIN_NAMESPACE }
      });
    }

    if (this.$store.getters['management/schemaFor'](CATALOG.CLUSTER_REPO)) {
      hash.repos = this.$store.dispatch('management/findAll', { type: CATALOG.CLUSTER_REPO }, { force: true });
    }

    hash.versions = versions.fetch({ store: this.$store });

    const res = await allHash(hash);

    this.rancherVersion = getVersionData()?.Version;
    this.plugins = res.plugins || [];
    this.helmOps = res.helmOps || [];
    this.kubeVersion = res.localCluster?.kubernetesVersionBase || [];

    this.addExtensionReposBannerSetting = await fetchOrCreateSetting(this.$store, SETTING.ADD_EXTENSION_REPOS_BANNER_DISPLAY, 'true', true) || {};

    this.loading = false;
  },

  computed: {
    pluginDeveloper: mapPref(PLUGIN_DEVELOPER),

    ...mapGetters({ uiplugins: 'uiplugins/plugins' }),
    ...mapGetters({ uiErrors: 'uiplugins/errors' }),

    // Computed to reactively update when new apps are installed
    apps() {
      return this.$store.getters['management/all'](CATALOG.APP)
        .filter((app) => app.metadata?.namespace === UI_PLUGIN_NAMESPACE);
    },

    // Computed to reactively update when repositories are added, removed or re-indexed
    repos() {
      return this.$store.getters['management/all'](CATALOG.CLUSTER_REPO);
    },

    // Identity of each repository's index. The backend writes `indexConfigMapName` and
    // `downloadTime` in the same status update when it publishes an index, so this changes exactly
    // when a repository's charts first become fetchable, and again whenever they are replaced.
    repoIndexes() {
      return this.repos.map((r) => repoIndexId(r));
    },

    charts() {
      const c = this.$store.getters['catalog/rawCharts'];

      if ( c ) {
        return Object.values(c);
      }

      return null;
    },

    /**
     * Whether the admin still wants to be asked about adding the extension repositories.
     *
     * Several start values mean "yes" because of https://github.com/rancher/rancher/pull/45894.
     */
    addReposBannerEnabled() {
      const value = this.addExtensionReposBannerSetting?.value;

      return value === 'true' || value === '' || value === undefined;
    },

    showAddReposBanner() {
      const uiPluginsRepoNotFound = isRancherPrime() && !this.repos?.find((r) => r.urlDisplay === UI_PLUGINS_REPOS.OFFICIAL.URL);
      const uiPluginsPartnersRepoNotFound = !this.repos?.find((r) => r.urlDisplay === UI_PLUGINS_REPOS.PARTNERS.URL);

      return this.addReposBannerEnabled && (uiPluginsRepoNotFound || uiPluginsPartnersRepoNotFound);
    },

    // Dismissing the banner hides it for every admin, so only offer it to users who can change the setting
    canDismissAddReposBanner() {
      return !!this.addExtensionReposBannerSetting?.canUpdate;
    },

    menuActions() {
      const menuActions = [
        // Link to go to the Repos view of the local cluster
        {
          action: 'manageRepos', label: this.t('plugins.manageRepos'), enabled: true
        },
        // Link to add extensions repositories (Official, Partners, etc)
        {
          action: 'addRancherRepos', label: this.t('plugins.addRancherRepos'), enabled: true
        },
        {
          action: 'manageExtensionView', label: this.t('plugins.manageCatalog.label'), enabled: true
        },
      ];

      // Only show Developer Load action if the user has this enabled in preferences
      if (this.pluginDeveloper) {
        menuActions.push({ divider: true });
        menuActions.push({
          action: 'devLoad', label: this.t('plugins.developer.label'), enabled: true
        });
      }

      return menuActions;
    },

    hasMenuActions() {
      return this.menuActions?.length > 0;
    },

    /** Every extension the page knows about, whichever tab is showing. */
    available() {
      return buildExtensionList({
        charts:            this.charts,
        loadedPlugins:     this.uiplugins,
        pluginCRs:         this.plugins,
        apps:              this.apps,
        installing:        this.installing,
        helmErrors:        this.errors,
        loadErrors:        this.uiErrors,
        installedFromRepo: this.installedFromRepo,
        rancherVersion:    this.rancherVersion,
        kubeVersion:       this.kubeVersion,
        bundleMembership:  this.bundleMembership,
        seenBundleMembers: this.seenBundleMembers,
        t:                 this.translate,
        repoDisplayName:   (repoName) => this.$store.getters['i18n/withFallback'](`catalog.repo.name."${ repoName }"`, null, repoName),
      });
    },

    // We never show built-in extensions as installed - installed are just the ones the user has installed
    installed() {
      return this.available.filter((p) => !p.builtin && (!!p.installed || !!p.installing));
    },

    list() {
      // If not an extension developer, then don't include built-in extensions
      const all = this.pluginDeveloper ? this.available : this.available.filter((p) => !p.builtin);

      switch (this.activeTab) {
      case TABS_VALUES.INSTALLED:
        return this.installed;
      case TABS_VALUES.AVAILABLE:
        return all.filter((p) => !p.installed);
      case TABS_VALUES.BUILTIN:
        return all.filter((p) => p.builtin);
      default:
        return all;
      }
    },

    // Message to display when the active tab is empty (depends on the tab)
    emptyMessage() {
      // i18n-uses plugins.empty.*
      return this.t(`plugins.empty.${ this.activeTab }`);
    },

    pluginCards() {
      return this.list.map((plugin) => ({
        id:     plugin.id,
        header: {
          title:    { text: plugin.label },
          statuses: getStatuses(plugin, this.translate),
        },
        image: {
          src: plugin.icon || this.defaultIcon,
          alt: { text: '' },
        },
        content:        { text: plugin.description },
        actions:        getPluginActions(plugin, this.translate),
        subHeaderItems: getSubHeaderItems(plugin, this.translate),
        footerItems:    getFooterItems(plugin, this.translate),
        plugin
      }));
    },

    /**
     * Names of installed extensions that belong to a bundle (umbrella chart), mapped to
     * the name of the bundle they belong to.
     *
     * Sourced from the UIPlugin CRs because the bundle marker is written into
     * spec.plugin.metadata by the umbrella chart at install time.
     */
    bundleMembership() {
      const membership = {};

      (this.plugins || []).forEach((cr) => {
        const bundleName = cr.pluginMetadata?.[UI_PLUGIN_METADATA.BUNDLE];

        if (bundleName) {
          membership[cr.name] = bundleName;
        }
      });

      return membership;
    }
  },

  watch: {
    // Accumulate bundle membership rather than tracking it, so a member stays
    // recognised after its CR is deleted. Only grows while the page is open; a
    // reload - which uninstalling asks for anyway - starts it empty again.
    bundleMembership: {
      handler(neu) {
        Object.keys(neu || {}).forEach((name) => {
          this.seenBundleMembers[name] = neu[name];
        });
      },
      immediate: true,
      deep:      true
    },

    /**
     * A repository's index is built asynchronously, so a repository added from this page has no
     * charts to fetch at the moment it is created. Pick them up when its index arrives over the
     * socket instead of making the user reload the page.
     */
    repoIndexes(neu, old) {
      const repoKeys = neu.filter((entry) => !old.includes(entry)).map((entry) => entry.split('|')[0]);

      if (!repoKeys.length) {
        return;
      }

      // Vue moves `old` on whether or not this handler acts, so an index landing mid-fetch would
      // be lost for good if it were simply dropped. Hold it until the page has finished loading.
      if (this.loading) {
        this.deferredRepoKeys = [...new Set([...this.deferredRepoKeys, ...repoKeys])];

        return;
      }

      this.loadRepoCharts(repoKeys);
    },

    loading(neu) {
      if (neu || !this.deferredRepoKeys.length) {
        return;
      }

      const repoKeys = this.deferredRepoKeys;

      this.deferredRepoKeys = [];

      this.loadRepoCharts(repoKeys);
    },

    helmOps: {
      handler(neu) {
      // Get Helm operations for UI plugins and order by date
        let pluginOps = neu.filter((op) => {
          return op.namespace === UI_PLUGIN_NAMESPACE;
        });

        pluginOps = sortBy(pluginOps, 'metadata.creationTimestamp', true);

        // Go through the installed plugins
        (this.available || []).forEach((plugin) => {
          const op = pluginOps.find((o) => o.status?.releaseName === plugin.name);

          if (op) {
            const allWithSameName = this.available.filter((p) => p.name === plugin.name);
            let targetPluginId;

            // When multiple plugins share the same name (from different repositories),
            // a single helm operation will trigger updates. We need to correctly identify
            // the specific plugin that is either currently being installed/updated or is already installed
            // so we don't accidentally mark all identically named plugins as "installing".
            const installingPlugin = allWithSameName.find((p) => this.installing[p.id]);
            const installedPlugin = allWithSameName.find((p) => p.installed);

            if (installingPlugin) {
              targetPluginId = installingPlugin.id;
            } else if (installedPlugin) {
              targetPluginId = installedPlugin.id;
            } else {
              targetPluginId = allWithSameName[0]?.id;
            }

            if (plugin.id !== targetPluginId) {
              return;
            }

            const active = op.metadata.state?.transitioning;
            const error = op.metadata.state?.error;

            this.errors[plugin.id] = error;

            if (active) {
            // Can use the status directly, apart from upgrade, which maps to update
              const status = op.status.action;

              if (status === 'upgrade' && (this.installing[plugin.id] === 'downgrade' || this.downgradeRequested[plugin.id])) {
                // Helm runs a downgrade as an upgrade. The status may already have been cleared, so set it again
                this.updatePluginInstallStatus(plugin.id, 'downgrade');
              } else {
                this.updatePluginInstallStatus(plugin.id, status);
              }
            } else if (op.status.action === 'uninstall') {
            // Uninstall has finished
              this.updatePluginInstallStatus(plugin.id, false);
            } else if (error) {
              this.updatePluginInstallStatus(plugin.id, false);
            }
          } else {
            this.updatePluginInstallStatus(plugin.id, false);
          }
        });
      },
      deep: true
    },

    plugins: {
      handler(neu) {
        const installed = this.$store.getters['uiplugins/plugins'];
        const shouldHaveLoaded = (installed || []).filter((p) => !this.uiErrors[p.name] && !p.builtin);
        let changes = 0;

        // Did the user remove an extension
        if (neu?.length < shouldHaveLoaded.length) {
          changes++;
        }

        neu.forEach((plugin) => {
          const existing = installed.find((p) => !p.removed && p.name === plugin.name && p.version === plugin.version);

          if (!existing && plugin.isInitialized) {
            if (!this.uiErrors[plugin.name]) {
              changes++;
            }

            // A bundle's CRs are named after its members, so matching on the CR name
            // alone never clears the bundle's own card and it spins until a reload
            const bundleName = this.bundleMembership[plugin.name] || this.seenBundleMembers[plugin.name];

            (this.available || []).forEach((c) => {
              if (c.name === plugin.name || (bundleName && c.name === bundleName)) {
                this.updatePluginInstallStatus(c.id, false);
              }
            });
          }
        });

        if (changes > 0) {
          this.reloadRequired = true;
        }
      },
      deep: true
    }
  },

  // Forget the types when we leave the page
  beforeUnmount() {
    this.$store.dispatch('management/forgetType', UI_PLUGIN);
    this.$store.dispatch('management/forgetType', CATALOG.OPERATION);
    this.$store.dispatch('management/forgetType', CATALOG.APP);
    this.$store.dispatch('management/forgetType', CATALOG.CLUSTER_REPO);
  },

  methods: {
    /**
     * The global `t` helper is a plain function that reads `this.$store`, so a bare
     * `this.t` reference loses its receiver once handed to a module outside the
     * component. Options API methods are bound to the instance, so pass this instead.
     */
    translate(key, args, raw) {
      return this.t(key, args, raw);
    },

    handlePanelAction(button) {
      const { action, plugin, version } = button;

      if (action === 'uninstall') {
        this.showUninstallDialog(plugin, {});
      } else {
        this.showInstallDialog(plugin, action, {}, version);
      }
    },

    /**
     * Nothing is waiting on this load, so it has to handle its own failure. The store rejects
     * with a plain response object rather than an Error, which would otherwise surface as an
     * unhandled `[object Object]` rejection.
     */
    loadRepoCharts(repoKeys) {
      this.$store.dispatch('catalog/load', { force: true, repoKeys })
        .catch((e) => console.error('Failed to load charts for', repoKeys, e)); // eslint-disable-line no-console
    },

    async refreshCharts(forceChartsUpdate = false) {
      // we might need to force the request, so that we know at all times if what's the status of the offical and partners repos (installed or not)
      // tied to the SetupUIPlugins, AddExtensionRepos checkboxes
      await this.$store.dispatch('catalog/load', { reset: true, force: forceChartsUpdate });
    },

    async updateInstallStatus(forceChartsUpdate = false) {
      let hasFeatureFlag;

      try {
        hasFeatureFlag = this.$store.getters['features/get']('uiextension');
      } catch (e) {
        console.warn('Failed to check for feature flag', e); // eslint-disable-line no-console
        hasFeatureFlag = false;
      }

      if ( hasFeatureFlag || forceChartsUpdate ) {
        await this.refreshCharts(forceChartsUpdate);
      }

      this.hasFeatureFlag = hasFeatureFlag;

      return hasFeatureFlag;
    },

    tabChanged(f) {
      this.activeTab = f.selectedName;
      this.activeTabButtonId = f.tabButtonId;
    },

    // Developer Load is in the action menu
    showDeveloperLoadDialog() {
      this.$store.dispatch('management/promptModal', {
        component:           'DeveloperLoadExtensionDialog',
        returnFocusSelector: '[data-testid="extensions-page-menu"]',
        componentProps:      {
          closed: (res) => {
            this.didInstall(res);
          }
        }
      });
    },

    showAddExtensionReposDialog() {
      this.refreshCharts(true);

      this.$store.dispatch('management/promptModal', {
        component:      'AddExtensionReposDialog',
        testId:         'add-extensions-repos-modal',
        componentProps: {
          done: () => {
            this.updateInstallStatus(true);
          }
        }
      });
    },

    showInstallDialog(plugin, action, ev, initialVersion = null) {
      ev?.target?.blur();
      ev?.preventDefault?.();
      ev?.stopPropagation?.();

      // Check if a plugin with the same name is already installed from a different repo
      if (action === 'install') {
        const installedPlugin = this.available.find((p) => p.name === plugin.name && p.installed);
        const isInstalledFromDifferentSource = !!installedPlugin && installedPlugin.id !== plugin.id;

        if (isInstalledFromDifferentSource) {
          // Show a different dialog that prompts the user to uninstall the existing version first
          this.$store.dispatch('management/promptModal', {
            component:                            'UninstallExistingExtensionDialog',
            testId:                               'uninstall-existing-extension-modal',
            returnFocusSelector:                  `[data-testid="extension-card-${ action }-btn-${ plugin?.name }"]`,
            returnFocusFirstIterableNodeSelector: '#extensions-main-page',
            componentProps:                       {
              installedPlugin,
              updateStatus: (pluginId, type) => {
                this.updatePluginInstallStatus(pluginId, type);
              },
              closed: (res) => {
                if (res?.uninstalled) {
                  this.didUninstall(res.plugin);
                }
              }
            }
          });

          return;
        }
      }

      this.$store.dispatch('management/promptModal', {
        component:                            'InstallExtensionDialog',
        testId:                               'install-extension-modal',
        returnFocusSelector:                  `[data-testid="extension-card-${ action }-btn-${ plugin?.name }"]`,
        returnFocusFirstIterableNodeSelector: '#extensions-main-page',
        componentProps:                       {
          plugin,
          action,
          initialVersion,
          updateStatus: (pluginId, type) => {
            this.updatePluginInstallStatus(pluginId, type);
          },
          closed: (res) => {
            if (res && plugin?.chart?.repoName) {
              this.installedFromRepo[plugin.name] = plugin.chart.repoName;
            }
            this.didInstall(res);
          }
        }
      });
    },

    showUninstallDialog(plugin, ev) {
      ev?.target?.blur();
      ev?.preventDefault?.();
      ev?.stopPropagation?.();

      this.$store.dispatch('management/promptModal', {
        component:                            'UninstallExtensionDialog',
        testId:                               'uninstall-extension-modal',
        returnFocusSelector:                  `[data-testid="extension-card-uninstall-btn-${ plugin.name }"]`,
        returnFocusFirstIterableNodeSelector: '#extensions-main-page',
        componentProps:                       {
          plugin,
          updateStatus: (pluginId, type) => {
            this.updatePluginInstallStatus(pluginId, type);
          },
          closed: (res) => {
            this.didUninstall(res);
          }
        }
      });
    },

    didUninstall(plugin) {
      if (plugin) {
        this.updatePluginInstallStatus(plugin.id, 'uninstall');

        if (plugin.catalog) {
          this.refreshCharts();
        }

        // Clear the load error, if there was one
        this.$store.dispatch('uiplugins/setError', { name: plugin.name, error: false });
      }
    },

    didInstall(plugin) {
      if (plugin) {
        // Change the activeTab to installed if we started installing a plugin
        this.$refs.tabs?.select(TABS_VALUES.INSTALLED);

        // Clear the load error, if there was one previously
        this.$store.dispatch('uiplugins/setError', { name: plugin.name, error: false });
      }
    },

    showPluginDetail(plugin) {
      const tags = getFooterItems(plugin, this.translate);

      this.$shell.slideIn.open(PluginInfoPanel, {
        props: {
          info:     { ...plugin, tags },
          onAction: this.handlePanelAction
        },
        width:              'medium',
        height:             'full',
        closeOnRouteChange: ['name', 'params', 'query'],
      });
    },

    updatePluginInstallStatus(id, status) {
      this.installing[id] = status;

      if (status) {
        this.downgradeRequested[id] = status === 'downgrade';
      }
    },

    reload() {
      this.$router.go();
    },

    manageRepos() {
      this.$router.push({
        name:   'c-cluster-product-resource',
        params: {
          cluster:  'local',
          product:  APP_PRODUCT,
          resource: CATALOG.CLUSTER_REPO
        }
      });
    },

    manageExtensionView() {
      this.$router.push({
        name:   'c-cluster-uiplugins-catalogs',
        params: { cluster: this.$route.params.cluster }
      });
    },

    handleMenuAction(payload) {
      switch (payload?.action) {
      case 'devLoad':
        this.showDeveloperLoadDialog();
        break;
      case 'manageRepos':
        this.manageRepos();
        break;
      case 'addRancherRepos':
        this.showAddExtensionReposDialog();
        break;
      case 'manageExtensionView':
        this.manageExtensionView();
        break;
      default:
        console.warn(`Unknown menu action: ${ payload?.action }`); // eslint-disable-line no-console
      }
    },

    handlePluginCardAction(payload, card) {
      switch (payload?.action) {
      case 'uninstall':
        this.showUninstallDialog(card.plugin, payload.event);
        break;
      case 'upgrade':
        this.showInstallDialog(card.plugin, 'upgrade', payload.event);
        break;
      case 'downgrade':
        this.showInstallDialog(card.plugin, 'downgrade', payload.event);
        break;
      case 'install':
        this.showInstallDialog(card.plugin, 'install', payload.event);
        break;
      default:
        console.warn(`Unknown plugin card action: ${ payload?.action }`); // eslint-disable-line no-console
      }
    },

    async dismissAddReposBanner() {
      const setting = this.addExtensionReposBannerSetting;
      const previous = setting.value;

      setting.value = 'false';

      // The focused close button has just gone with the banner
      this.$nextTick(() => document.getElementById(this.activeTabButtonId)?.focus());

      try {
        await setting.save();
      } catch (err) {
        setting.value = previous;
        console.error('Failed to dismiss the add extension repositories banner', err); // eslint-disable-line no-console
        this.$store.dispatch('growl/fromError', { title: this.t('plugins.addRepos.dismissError'), err });
      }
    }
  }
};
</script>

<template>
  <div id="extensions-main-page">
    <div class="plugin-header">
      <!-- normal extensions view header -->
      <h2 data-testid="extensions-page-title">
        <TabTitle breadcrumb="vendor-only">
          {{ t('plugins.title') }}
        </TabTitle>
      </h2>
      <div class="actions-container">
        <!-- extensions reload toast/notification -->
        <div
          v-if="reloadRequired"
          class="plugin-reload-banner mmr-6"
          data-testid="extension-reload-banner"
        >
          <i class="icon icon-checkmark mr-10" />
          <span>
            {{ t('plugins.reload') }}
          </span>
          <button
            class="ml-10 btn btn-sm role-primary"
            data-testid="extension-reload-banner-reload-btn"
            role="button"
            :aria-label="t('plugins.labels.reloadRancher')"
            @click="reload()"
          >
            {{ t('generic.reload') }}
          </button>
        </div>
        <!-- extensions menu -->
        <div v-if="hasFeatureFlag && hasMenuActions">
          <ActionMenu
            data-testid="extensions-page-menu"
            button-variant="tertiary"
            :button-aria-label="t('plugins.labels.menu')"
            :custom-actions="menuActions"
            @action-invoked="handleMenuAction"
          />
        </div>
      </div>
    </div>

    <!-- extensions not enabled by feature flag -->
    <div v-if="!hasFeatureFlag">
      <div
        v-if="loading"
        class="data-loading"
      >
        <i class="icon-spin icon icon-spinner" />
        <t
          k="generic.loading"
          :raw="true"
        />
      </div>
      <SetupUIPlugins
        v-else
        class="setup-message"
        :has-feature-flag="hasFeatureFlag"
        @done="updateInstallStatus(true)"
        @refreshCharts="refreshCharts(true)"
      />
    </div>
    <div v-else>
      <ExtensionRepoBanners
        :repos="repos"
        :loading="loading"
        :show-add-repos-banner="showAddReposBanner"
        :add-repos-banner-dismissable="canDismissAddReposBanner"
        @add-repos="showAddExtensionReposDialog()"
        @dismiss-add-repos="dismissAddReposBanner()"
      />

      <Tabbed
        v-if="!loading"
        ref="tabs"
        :tabs-only="true"
        :external-panel-id="EXTENSIONS_PANEL_ID"
        data-testid="extension-tabs"
        @changed="tabChanged"
      >
        <Tab
          v-if="installed.length"
          :name="TABS_VALUES.INSTALLED"
          data-testid="extension-tab-installed"
          label-key="plugins.tabs.installed"
          :badge="installed.length"
          :weight="20"
        />
        <Tab
          :name="TABS_VALUES.AVAILABLE"
          data-testid="extension-tab-available"
          label-key="plugins.tabs.available"
          :weight="19"
        />
        <Tab
          v-if="pluginDeveloper"
          :name="TABS_VALUES.BUILTIN"
          label-key="plugins.tabs.builtin"
          :weight="17"
        />
      </Tabbed>
      <div
        v-if="loading"
        class="data-loading"
      >
        <i class="icon-spin icon icon-spinner" />
        <t
          k="generic.loading"
          :raw="true"
        />
      </div>
      <!--
        The tabs above are `tabs-only`, so this is the panel they control. It has to be associated
        with them explicitly, otherwise the tab structure isn't programmatically complete.
      -->
      <ExtensionCardGrid
        v-else
        :panel-id="EXTENSIONS_PANEL_ID"
        :cards="pluginCards"
        :labelled-by="activeTabButtonId"
        :empty-message="emptyMessage"
        @card-click="(card) => showPluginDetail(card.plugin)"
        @action-invoked="handlePluginCardAction"
      />
    </div>
  </div>
</template>

<style lang="scss" scoped>
  .setup-message {
    margin-top: 100px;
  }

  .data-loading {
    align-items: center;
    display: flex;
    justify-content: center;

    > I {
      margin-right: 5px;
    }
  }

  .plugin-reload-banner {
    align-items: center;
    background-color: var(--success-banner-bg);
    display: flex;
    padding: 4px 4px 4px 12px;
    border-radius: 5px;
    min-height: 36px;

    > i {
      color: var(--success);
      font-size: 14px;
      font-weight: bold;
    }

    > button {
      line-height: 30px;
      min-height: 30px;
    }
  }

  .plugin-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 10px;

    > h2 {
      flex: 1;
      margin-bottom: 0;
    }

    .actions-container {
      display: flex;
      flex-direction: row;
      align-items: center;
      justify-content: flex-end;
    }
  }
</style>
