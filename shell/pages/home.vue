<script lang="ts">
import { defineComponent } from 'vue';
import { mapPref, AFTER_LOGIN_ROUTE, HIDE_HOME_PAGE_CARDS } from '@shell/store/prefs';
import { clusterPinnedQueryFields } from '@shell/utils/table-views/query-fields';
import BannerGraphic from '@shell/components/BannerGraphic.vue';
import IndentedPanel from '@shell/components/IndentedPanel.vue';
import PaginatedResourceTable from '@shell/components/PaginatedResourceTable.vue';
import { BadgeState } from '@components/BadgeState';
import CommunityLinks from '@shell/components/CommunityLinks.vue';
import SingleClusterInfo from '@shell/components/SingleClusterInfo.vue';
import ClusterRowPin from '@shell/components/ClusterRowPin.vue';
import DynamicContentBanner from '@shell/components/DynamicContent/DynamicContentBanner.vue';
import DynamicContentPanel from '@shell/components/DynamicContent/DynamicContentPanel.vue';
import PrimeExtensionsHomeSection from '@shell/components/PrimeExtensions/PrimeExtensionsHomeSection.vue';
import { mapGetters, mapState } from 'vuex';
import { MANAGEMENT, CAPI, COUNT, SAVED_COUNTS } from '@shell/config/types';
import { NAME as MANAGER } from '@shell/config/product/manager';
import {
  AGE, CLUSTER_BADGE, MGMT_CLUSTER_CPU, MGMT_CLUSTER_KUBE_VERSION, MGMT_CLUSTER_MEMORY, MGMT_CLUSTER_PODS, MGMT_CLUSTER_PROVIDER, STATE
} from '@shell/config/table-headers';
import { MODE, _IMPORT } from '@shell/config/query-params';
import { parseSi, createMemoryValues } from '@shell/utils/units';
import { markSeenReleaseNotes } from '@shell/utils/version';
import { isConfigurableTablesEnabled } from '@shell/utils/table-views/feature';
import type { ButtonVariant } from '@components/RcButton/types';
import PageHeaderActions from '@shell/mixins/page-actions';
import { getVendor } from '@shell/config/private-label';
import { mapFeature, MULTI_CLUSTER } from '@shell/store/features';
import { BLANK_CLUSTER } from '@shell/store/store-types.js';
import { paginationFilterClusters } from '@shell/utils/cluster';
import TabTitle from '@shell/components/TabTitle.vue';
import { ActionFindPageArgs } from '@shell/types/store/dashboard-store.types';

import { SET_LOGIN_ACTION, SHOW_HIDE_BANNER_ACTION } from '@shell/config/page-actions';
import { STEVE_MGMT_CLUSTER_KUBE_VERSION, STEVE_MGMT_CLUSTER_PROVIDER, STEVE_MGMT_STATE_COL, STEVE_NAME_COL } from '@shell/config/pagination-table-headers';
import { PaginationParamFilter, FilterArgs, PaginationFilterField, PaginationArgs } from '@shell/types/store/pagination.types';
import { PagTableFetchPageSecondaryResourcesOpts, PagTableFetchSecondaryResourcesOpts, PagTableFetchSecondaryResourcesReturns } from '@shell/types/components/paginatedResourceTable';
import { CURRENT_RANCHER_VERSION, getVersionData } from '@shell/config/version';
import paginationUtils from '@shell/utils/pagination-utils';
import ResourceTable from '@shell/components/ResourceTable.vue';
import Preset from '@shell/mixins/preset';
import { PaginationFeatureHomePageClusterConfig } from '@shell/types/resources/settings';
import MgmtCluster from '@shell/models/management.cattle.io.cluster';
import ManagementClusterUtils from '@shell/list/utils/management.cattle.io.cluster.utils';
import { RcButton } from '@components/RcButton';

export default defineComponent({
  name:       'Home',
  layout:     'home',
  components: {
    BannerGraphic,
    IndentedPanel,
    PaginatedResourceTable,
    BadgeState,
    CommunityLinks,
    SingleClusterInfo,
    TabTitle,
    ResourceTable,
    DynamicContentBanner,
    DynamicContentPanel,
    PrimeExtensionsHomeSection,
    RcButton,
    ClusterRowPin
  },

  mixins: [PageHeaderActions, Preset],

  data() {
    const options = this.$store.getters[`type-map/optionsFor`](CAPI.RANCHER_CLUSTER)?.custom || {};
    const params = {
      product:  MANAGER,
      cluster:  BLANK_CLUSTER,
      resource: CAPI.RANCHER_CLUSTER
    };
    const defaultCreateLocation = {
      name: 'c-cluster-product-resource-create',
      params,
    };
    const defaultImportLocation = {
      ...defaultCreateLocation,
      query: { [MODE]: _IMPORT }
    };

    const cpuHeader = MGMT_CLUSTER_CPU;
    const memoryHeader = MGMT_CLUSTER_MEMORY;
    const podsHeader = MGMT_CLUSTER_PODS;

    return {
      HIDE_HOME_PAGE_CARDS,
      // Page actions don't change on the Home Page
      pageActions: [
        {
          label:  this.t('nav.header.setLoginPage'),
          action: SET_LOGIN_ACTION
        },
        { divider: true },
        {
          label:  this.t('nav.header.showHideBanner'),
          action: SHOW_HIDE_BANNER_ACTION
        },
      ],
      vendor: getVendor(),

      provClusterSchema: this.$store.getters['management/schemaFor'](CAPI.RANCHER_CLUSTER),
      mgmtClusterSchema: this.$store.getters['management/schemaFor'](MANAGEMENT.CLUSTER),

      canViewMgmtClusters: !!this.$store.getters['management/schemaFor'](MANAGEMENT.CLUSTER),

      manageLocation: {
        name:   'c-cluster-product-resource',
        params: {
          product:  MANAGER,
          cluster:  BLANK_CLUSTER,
          resource: CAPI.RANCHER_CLUSTER
        },
      },

      createLocation: options.createLocation ? options.createLocation(params) : defaultCreateLocation,

      importLocation: options.importLocation ? options.importLocation(params) : defaultImportLocation,

      headers: [
        STATE,
        {
          name:          'name',
          labelKey:      'tableHeaders.name',
          value:         'nameDisplay',
          sort:          ['nameSort'],
          canBeVariable: true,
        },
        CLUSTER_BADGE,
        {
          ...MGMT_CLUSTER_PROVIDER,
          labelKey: 'landing.clusters.provider',
          subLabel: this.t('landing.clusters.distro'),
        },
        {
          ...MGMT_CLUSTER_KUBE_VERSION,
          labelKey: 'landing.clusters.kubernetesVersion',
          subLabel: this.t('landing.clusters.architecture'),
        },
        cpuHeader,
        memoryHeader,
        podsHeader,
        // {
        //   name:  'explorer',
        //   label:  this.t('landing.clusters.explorer')
        // }
      ],

      paginationHeaders: [
        STEVE_MGMT_STATE_COL,
        {
          ...STEVE_NAME_COL,
          canBeVariable: true,
          value:         `spec.displayName`,
          sort:          [`spec.displayName`],
          search:        `spec.displayName`,
        },
        CLUSTER_BADGE,
        {
          ...STEVE_MGMT_CLUSTER_PROVIDER,
          labelKey: 'landing.clusters.provider',
          subLabel: this.t('landing.clusters.distro'),
        },
        {
          ...STEVE_MGMT_CLUSTER_KUBE_VERSION,
          labelKey: 'landing.clusters.kubernetesVersion',
          subLabel: this.t('landing.clusters.architecture'),
        },
        cpuHeader,
        memoryHeader,
        podsHeader,
      ],
      paginationContext: 'home',

      clusterCount: 0,

      CURRENT_RANCHER_VERSION,

      /**
       * User has decided to disable the alt list
       */
      altClusterListDisabled: false,
      /**
       * There are too many clusters to show in the home page list.
       *
       * If not disabled, show alt table
       */
      tooManyClusters:        undefined as boolean | undefined,
      altClusterListRows:     undefined as any[] | undefined,
      altClusterListFeature:  paginationUtils.getFeature<PaginationFeatureHomePageClusterConfig>({ rootGetters: this.$store.getters }, 'homePageCluster'),

      presetVersion: getVersionData()?.Version,
    };
  },

  mounted() {
    this.preset('altClusterListDisabled', 'boolean');
  },

  computed: {
    ...mapState(['managementReady']),
    ...mapGetters(['currentCluster', 'defaultClusterId']),
    mcm: mapFeature(MULTI_CLUSTER),

    vaiOnSettingsHeaders() {
      return [
        ...this.headers, // include age as we're sorting by it
        AGE
      ];
    },

    canCreateCluster() {
      return !!this.provClusterSchema?.collectionMethods.find((x: string) => x.toLowerCase() === 'post');
    },

    afterLoginRoute: mapPref(AFTER_LOGIN_ROUTE),
    homePageCards:   mapPref(HIDE_HOME_PAGE_CARDS),

    /**
     * Show the alt table
     */
    altClusterList() {
      return this.tooManyClusters && !this.altClusterListDisabled;
    },

    configurableTables() {
      return isConfigurableTablesEnabled(this.$store);
    },

    /** `pinned:true` / `pinned:false`: the rows are management clusters, as the pins are */
    pinnedQueryFields() {
      return this.pinnedFieldsFor('id', 'metadata.name');
    },

    /** The provisioning clusters of the list shown when there are too many to page */
    altPinnedQueryFields() {
      return this.pinnedFieldsFor('mgmt.id');
    },

    clusterCountDisplay() {
      // If we have the cluster count from the store, use that instead
      const savedCount = this.$store.getters['management/getSavedCount'](SAVED_COUNTS.K8S_CLUSTERS);

      return typeof savedCount !== 'undefined' ? savedCount : this.clusterCount;
    },

    clusterActions() {
      const create = {
        key: 'create', to: this.createLocation, testid: 'cluster-create-button', label: this.t('generic.create'), shown: this.canCreateCluster
      };
      const importExisting = {
        key: 'import', to: this.importLocation, testid: 'cluster-create-import-button', label: this.t('cluster.importAction'), shown: this.canCreateCluster
      };
      const manage = {
        key: 'manage', to: this.manageLocation, testid: 'cluster-management-manage-button', label: this.t('cluster.manageAction'), shown: !!this.provClusterSchema
      };
      const ordered = this.configurableTables ? [create, importExisting, manage] : [manage, importExisting, create];
      const variants: Record<string, ButtonVariant> = this.configurableTables ? {
        create: 'secondary', import: 'secondary', manage: 'primary'
      } : {
        manage: 'secondary', import: 'primary', create: 'primary'
      };

      return ordered.filter((action) => action.shown).map((action) => ({ ...action, variant: variants[action.key] }));
    },
  },

  watch: {
    async altClusterList(neu) {
      if (neu) {
        await this.initAltClusters();
      }
    },
  },

  async created() {
    // Update last visited on load
    await this.$store.dispatch('prefs/setLastVisited', { name: 'home' });

    // We mark the release notes as seen still - the user has visited the home page, which will show the
    // notification centre containing the release notes notification
    // If we do not, then if they set the landing page, that won't work unless the release notes are marked read
    // otherwise we always take them to the home page to see the release notes
    markSeenReleaseNotes(this.$store);

    this.tooManyClusters = this.isTooManyClusters();

    if (this.altClusterList) {
      await this.initAltClusters();
    }
  },

  // Forget the types when we leave the page
  beforeUnmount() {
    ManagementClusterUtils.forgetSecondaryResources({ context: this.paginationContext }, { $store: this.$store });
  },

  methods: {
    pinnedFieldsFor(idPath: string, serverPath?: string) {
      return clusterPinnedQueryFields(this.$store, (key: string) => this.t(key), {
        idPath, serverPath, total: this.clusterCountDisplay
      });
    },

    /**
     * Of type #PagTableFetchSecondaryResources
     */
    fetchSecondaryResources(opts: PagTableFetchSecondaryResourcesOpts): PagTableFetchSecondaryResourcesReturns {
      const promises = ManagementClusterUtils.fetchSecondaryResources(opts, { $store: this.$store });

      this.fetchMachineStates();

      return Promise.all(promises);
    },

    /** For the Machines column's bar, which only table views has. Not awaited: it shows a count until they land */
    fetchMachineStates() {
      if (!this.configurableTables) {
        return;
      }

      if (this.$store.getters['management/canList'](CAPI.MACHINE_DEPLOYMENT)) {
        this.$store.dispatch('management/findAll', { type: CAPI.MACHINE_DEPLOYMENT });
      }

      if (this.$store.getters['management/canList'](MANAGEMENT.NODE_POOL)) {
        this.$store.dispatch('management/findAll', { type: MANAGEMENT.NODE_POOL });
      }
    },

    async fetchPageSecondaryResources({
      canPaginate, force, page, pagResult
    }: PagTableFetchPageSecondaryResourcesOpts) {
      this.clusterCount = !canPaginate || !page?.length ? 0 : pagResult.count;

      const promises = await ManagementClusterUtils.fetchPageSecondaryResources({
        canPaginate, force, page, pagResult
      }, { $store: this.$store });

      this.fetchMachineStates();

      await Promise.all(promises);
    },

    /**
     * Define actions for each navigation link
     * @param {*} action
     */
    handlePageAction(action: any) {
      switch (action.action) {
      case SHOW_HIDE_BANNER_ACTION:
        this.toggleBanner();
        break;

      case SET_LOGIN_ACTION:
        this.afterLoginRoute = 'home';
        break;

      // no default
      }
    },

    cpuUsed(cluster: any) {
      return parseSi(cluster.status?.requested?.cpu);
    },

    memoryReserved(cluster: any) {
      const memValues = createMemoryValues(cluster?.status?.allocatable?.memory, cluster?.status?.requested?.memory);

      return `${ memValues.useful }/${ memValues.total } ${ memValues.units }`;
    },

    async resetCards() {
      const value = this.$store.getters['prefs/get'](HIDE_HOME_PAGE_CARDS) || {};

      delete value.setLoginPage;

      await this.$store.dispatch('prefs/set', { key: HIDE_HOME_PAGE_CARDS, value });
    },

    async toggleBanner() {
      const value = this.$store.getters['prefs/get'](HIDE_HOME_PAGE_CARDS) || {};

      if (value.welcomeBanner) {
        delete value.welcomeBanner;
      } else {
        value.welcomeBanner = true;
      }

      await this.$store.dispatch('prefs/set', { key: HIDE_HOME_PAGE_CARDS, value });
    },

    filterRowsLocal(rows: MgmtCluster[]) {
      return ManagementClusterUtils.filterRowsLocal(rows, { $store: this.$store });
    },

    filterRowsApi(pagination: PaginationArgs): PaginationArgs {
      return ManagementClusterUtils.filterRowsApi(pagination, { $store: this.$store });
    },

    async toggleAltClusterListDisabled(disabled: boolean) {
      // Clear the cache so the table doesn't show the previous mode's results
      await this.$store.dispatch('management/forgetType', CAPI.RANCHER_CLUSTER);

      this.altClusterListDisabled = disabled;
    },

    /**
     * Determine if we should use an alternative cluster list which contains most recently created clusters
     *
     * Checks
     * - can view clusters
     * - if vai is on
     * - if alt list feature is on
     * - if cluster count exceeds threshold
     */
    isTooManyClusters(): boolean {
      if (!this.provClusterSchema || !this.canViewMgmtClusters) {
        return false;
      }

      const featureConfig = this.altClusterListFeature;

      if (!featureConfig || !featureConfig.enabled) { // vai is off, or feature is explicitly disabled
        return false;
      }

      const threshold = featureConfig.configuration?.threshold;

      if (threshold === undefined) { // invalid config
        return false;
      }

      const counts = this.$store.getters[`management/all`](COUNT)?.[0]?.counts || {};

      this.clusterCount = counts[CAPI.RANCHER_CLUSTER]?.summary.count;

      return this.clusterCount > threshold;
    },

    /**
     * Fetch clusters used to populate alt table
     */
    async initAltClusters() {
      const featureConfig = this.altClusterListFeature;
      const results = featureConfig?.configuration?.results || 50;

      // Fetch a limited number of provisioning clusters
      const opt1: ActionFindPageArgs = {
        pagination: {
          projectsOrNamespaces: [],
          filters:              paginationFilterClusters(this.$store, false),
          page:                 1,
          pageSize:             results, // We're fetching the total results... then paging locally
          sort:                 [{ field: 'metadata.creationTimestamp', asc: false }]
        },
        watch: false,
      };
      const provClusters = await this.$store.dispatch('management/findPage', { type: CAPI.RANCHER_CLUSTER, opt: opt1 });

      // Also fetch the management clusters associated with the provisioning clusters
      const opt2: ActionFindPageArgs = {
        pagination: new FilterArgs({
          filters: PaginationParamFilter.createMultipleFields(provClusters.map((r: any) => new PaginationFilterField({
            field: 'id',
            value: r.mgmtClusterId
          }))),
        }),
        watch: false,
      };

      await this.$store.dispatch(`management/findPage`, { type: MANAGEMENT.CLUSTER, opt: opt2 });

      this.altClusterListRows = provClusters;
    },
  }
});

</script>

<template>
  <div
    v-if="managementReady"
    :class="['home-page', { 'configurable-tables': configurableTables }]"
  >
    <TabTitle
      :show-child="false"
      :breadcrumb="false"
    >
      {{ `${vendor} - ${t('landing.homepage')}` }}
    </TabTitle>
    <BannerGraphic
      :title="t('landing.welcomeToRancher', {vendor})"
      :pref="HIDE_HOME_PAGE_CARDS"
      pref-key="welcomeBanner"
      data-testid="home-banner-graphic"
    />
    <DynamicContentBanner location="banner" />
    <!-- rancher/ux#589 Review: 16px more below the welcome banner and at the bottom of the page (20px → 36px) -->
    <IndentedPanel class="mmt-9 mmb-9">
      <div class="row home-panels">
        <div class="col main-panel">
          <div
            v-if="altClusterList !== undefined"
            class="row panel"
          >
            <div
              v-if="mcm && altClusterList"
              class="col span-12"
            >
              <ResourceTable
                :schema="provClusterSchema"
                table-views-page="home"
                :query-fields="altPinnedQueryFields"
                :table-actions="false"
                :row-actions="false"
                key-field="id"

                :headers="vaiOnSettingsHeaders"
                defaultSortBy="age"

                :loading="!altClusterListRows"

                :rows="altClusterListRows || []"
                :rowsPerPage="altClusterListFeature?.configuration.pagesPerRow || 10"

                :namespaced="false"
                :groupable="false"
              >
                <template #header-left>
                  <div class="row table-heading">
                    <h1 class="mb-0">
                      {{ t('landing.clusters.title') }}
                    </h1>
                  </div>
                </template>
                <template #sub-header-row>
                  <h2 class="too-many-clusters">
                    {{ t('landing.clusters.tooMany.showingSome', { rows: altClusterListRows?.length || '...', total: clusterCount}) }}
                    <a @click="toggleAltClusterListDisabled(true)">{{ t('landing.clusters.tooMany.showAll') }}</a>
                  </h2>
                </template>
                <!--
                  Below is a big copy & paste from PaginatedResourceTable, however should be temporary (altClusterList removed in 2.14 once full SSP support for clusters if available)
                -->
                <template
                  v-if="canCreateCluster || !!provClusterSchema"
                  #header-middle
                >
                  <div :class="['table-heading', { 'cluster-actions': configurableTables }]">
                    <rc-button
                      v-for="action in clusterActions"
                      :key="action.key"
                      :variant="action.variant"
                      :to="action.to"
                      :data-testid="action.testid"
                      :aria-label="action.label"
                    >
                      {{ action.label }}
                    </rc-button>
                  </div>
                </template>
                <template #col:name="{row}">
                  <td class="col-name">
                    <div class="list-cluster-name">
                      <p
                        v-if="row.mgmt"
                        class="cluster-name"
                      >
                        <router-link
                          v-if="row.mgmt.isReady && !row.hasError"
                          :to="{ name: 'c-cluster-explorer', params: { cluster: row.mgmt.id }}"
                          role="link"
                          :aria-label="row.nameDisplay"
                        >
                          {{ row.nameDisplay }}
                        </router-link>
                        <span v-else>{{ row.nameDisplay }}</span>
                        <i
                          v-if="row.unavailableMachines"
                          v-clean-tooltip="row.unavailableMachines"
                          class="conditions-alert-icon icon-alert icon"
                        />
                        <i
                          v-if="row.isRke1"
                          v-clean-tooltip="t('cluster.rke1Unsupported')"
                          class="rke1-unsupported-icon icon-warning icon"
                        />
                        <ClusterRowPin :cluster="row" />
                      </p>
                      <p
                        v-if="row.description"
                        class="cluster-description"
                      >
                        {{ row.description }}
                      </p>
                    </div>
                  </td>
                </template>
                <template #col:kubernetesVersion="{row}">
                  <td class="col-name">
                    <span>
                      {{ row.kubernetesVersion }}
                    </span>
                    <div
                      v-clean-tooltip="{content: row.architecture.tooltip, placement: 'left'}"
                      class="text-muted"
                    >
                      {{ row.architecture.label }}
                    </div>
                  </td>
                </template>
              </ResourceTable>
            </div>
            <div
              v-else-if="mcm"
              class="col span-12"
            >
              <PaginatedResourceTable
                v-if="mgmtClusterSchema"
                :schema="mgmtClusterSchema"
                table-views-page="home"
                :query-fields="pinnedQueryFields"
                overrideInStore="management"
                :table-actions="false"
                :row-actions="false"
                key-field="id"
                :headers="headers"
                :pagination-headers="paginationHeaders"
                :context="paginationContext"

                :local-filter="filterRowsLocal"
                :api-filter="filterRowsApi"

                :fetch-secondary-resources="fetchSecondaryResources"
                :fetch-page-secondary-resources="fetchPageSecondaryResources"

                :namespaced="false"
                :groupable="false"
                manualRefreshButtonSize="sm"
              >
                <template #header-left>
                  <div class="row table-heading">
                    <h1 class="mb-0">
                      {{ t('landing.clusters.title') }}
                    </h1>
                    <BadgeState
                      v-if="clusterCount && !tooManyClusters && !configurableTables"
                      :label="clusterCountDisplay.toString()"
                      color="bg-info ml-20 mr-20"
                    />
                  </div>
                </template>
                <template
                  v-if="tooManyClusters"
                  #sub-header-row
                >
                  <h2 class="too-many-clusters">
                    {{ t('landing.clusters.tooMany.showingAll', { rows: altClusterListRows?.length || '...', total: clusterCount}) }}
                    <a @click="toggleAltClusterListDisabled(false)">{{ t('landing.clusters.tooMany.showSome') }}</a>
                  </h2>
                </template>
                <template
                  v-if="canCreateCluster || !!provClusterSchema"
                  #header-middle
                >
                  <div :class="['table-heading', { 'cluster-actions': configurableTables }]">
                    <rc-button
                      v-for="action in clusterActions"
                      :key="action.key"
                      :variant="action.variant"
                      :to="action.to"
                      :data-testid="action.testid"
                      :aria-label="action.label"
                    >
                      {{ action.label }}
                    </rc-button>
                  </div>
                </template>
                <template #col:name="{row}">
                  <td class="col-name">
                    <div class="list-cluster-name">
                      <p
                        v-if="row"
                        class="cluster-name"
                      >
                        <!-- Align side nav cluster, home page name link and cluster management cluster explor buttons on canExplore -->
                        <router-link
                          v-if="row.canExplore"
                          :to="{ name: 'c-cluster-explorer', params: { cluster: row.id }}"
                          role="link"
                          :aria-label="row.nameDisplay"
                        >
                          {{ row.nameDisplay }}
                        </router-link>
                        <span v-else>{{ row.nameDisplay }}</span>
                        <i
                          v-if="row.unavailableMachines"
                          v-clean-tooltip="row.unavailableMachines"
                          class="conditions-alert-icon icon-alert icon"
                        />
                        <ClusterRowPin :cluster="row" />
                      </p>
                      <p
                        v-if="row.description"
                        class="cluster-description"
                      >
                        {{ row.description }}
                      </p>
                    </div>
                  </td>
                </template>
              </PaginatedResourceTable>
            </div>
            <div
              v-else
              class="col span-12"
            >
              <SingleClusterInfo />
            </div>
          </div>
          <!-- rancher/ux#589: Prime extensions recommended for this environment, under the clusters table, as wide -->
          <PrimeExtensionsHomeSection class="panel" />
        </div>
        <div class="col span-3 side-panel">
          <CommunityLinks />
          <DynamicContentPanel location="rhs" />
        </div>
      </div>
    </IndentedPanel>
  </div>
</template>

<style lang='scss' scoped>
  .banner-link:focus-visible {
    @include focus-outline;
  }

  .home-panels {
    display: flex;
    align-items: stretch;
    .col {
      margin: 0
    }
    .main-panel {
      flex: auto;

      .too-many-clusters {
        margin-bottom: 5px;

        a {
          cursor: pointer;
        }
      }
    }

    .side-panel {
      margin-left: 1.75%;
    }
  }

  .table-heading {
    align-items: center;
    display: flex;
    height: 39px;

    & > a {
      margin-left: 10px;
    }
  }

  .configurable-tables .table-heading {
    height: 32px;
  }

  .cluster-actions {
    justify-content: flex-end;
    gap: 16px;

    & > a {
      margin-left: 0;
    }
  }
  .panel:not(:first-child) {
    margin-top: 20px;
  }
  .getting-started {
    align-items: flex-end;
    display: flex;

    > span {
      flex: 1;
      margin-right: 20px;
    }
  }
  .getting-started-btn {
    display: contents;
    white-space: nowrap;
  }

  .col-name {
    max-width: 280px;
  }

  .list-cluster-name {

    .cluster-name {
      display: flex;
      align-items: center;

      // Ensure long cluster names truncate with ellipsis
      > A, > span {
        overflow: hidden;
        text-overflow: ellipsis;
      }
    }

    .cluster-description {
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      color: var(--muted);
    }

    .conditions-alert-icon {
      color: var(--error);
      margin-left: 8px;
    }

    .rke1-unsupported-icon {
      color: var(--warning);
      margin-left: 8px;
    }
  }

  // Hide the side-panel showing links when the screen is small
  @media screen and (max-width: 996px) {
    .side-panel {
      display: none;
    }
  }
</style>

<style lang="scss">
.home-page {
  // A floor, not a height: the filter's query message sits under it
  &.configurable-tables .search {
    height: auto;
    min-height: 32px;
  }

  .search {
    align-items: center;
    display: flex;
    height: 39px;

    > INPUT {
      background-color: transparent;
      height: 30px;
      padding: 8px;
    }
  }

  h2 {
    font-size: 16px;
  }
}
</style>
