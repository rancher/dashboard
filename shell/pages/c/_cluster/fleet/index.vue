<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useStore } from 'vuex';
import { Banner } from '@components/Banner';
import { RcButton } from '@components/RcButton';
import { useShell } from '@shell/apis';
import TableViewControls from '@shell/components/TableViews/TableViewControls.vue';
import NoWorkspaces from '@shell/components/fleet/FleetNoWorkspaces.vue';
import AppBundleDetails from '@shell/components/fleet/dashboard/AppBundleDetails.vue';
import WorkspaceSection from '@shell/components/fleet/dashboard/WorkspaceSection.vue';
import { useFleetDashboard } from '@shell/components/fleet/dashboard/useFleetDashboard';
import { FLEET_DASHBOARD_GROUP, FLEET_DASHBOARD_LAYOUT } from '@shell/components/fleet/dashboard/types';
import type { FleetDashboardAppBundle, FleetDashboardLayout, FleetDashboardWorkspace } from '@shell/components/fleet/dashboard/types';
import { useI18n } from '@shell/composables/useI18n';

defineOptions({ name: 'FleetDashboard' });

const store = useStore();
const shell = useShell();
const { t } = useI18n(store);

const {
  loading,
  fetchError,
  permissions,
  canCreate,
  workspaces,
  workspaceSummaries,
  hasAppBundles,
  isFiltering,
  onlyCluster,
  layout,
  view,
  fields,
  fieldValues,
  groupFields,
  listHeaders,
  appBundles,
  defaultColumns,
  coreColumns,
  load,
  setQuery,
  updateView,
  resetView,
  dismissNotice,
  openCount,
  createAppBundle,
} = useFleetDashboard();

/** Workspaces the user opened or closed; the rest open when they need attention or match a filter */
const expanded = ref<Record<string, boolean>>({});

const openBuckets = ref<Record<string, Record<string, boolean>>>({});

const layoutOptions = computed(() => [
  { value: FLEET_DASHBOARD_LAYOUT.CARDS, label: t('fleet.dashboard.layout.cards') },
  { value: FLEET_DASHBOARD_LAYOUT.LIST, label: t('fleet.dashboard.layout.list') },
]);

const isExpanded = (ws: FleetDashboardWorkspace) => expanded.value[ws.id] ?? (ws.needsAttention || isFiltering.value);

function toggleWorkspace(ws: FleetDashboardWorkspace) {
  expanded.value = { ...expanded.value, [ws.id]: !isExpanded(ws) };
}

function toggleBucket(ws: FleetDashboardWorkspace, bucketId: string, open: boolean) {
  openBuckets.value = { ...openBuckets.value, [ws.id]: { ...(openBuckets.value[ws.id] || {}), [bucketId]: open } };
}

/** A section's badge: its results show even when the section, or a bucket in it, was closed by hand. Those opened stay open */
function filter(ws: FleetDashboardWorkspace, query: string) {
  const opened = Object.entries(openBuckets.value[ws.id] || {}).filter(([, open]) => open);

  expanded.value = { ...expanded.value, [ws.id]: true };
  openBuckets.value = { ...openBuckets.value, [ws.id]: Object.fromEntries(opened) };
  setQuery(query);
}

function setLayout(value: string) {
  layout.value = value as FleetDashboardLayout;
}

function openDetails(appBundle: FleetDashboardAppBundle, tab?: string) {
  shell.slideIn.open(AppBundleDetails, {
    props:              { value: appBundle, tab: tab || 'clusters' },
    width:              'wide',
    height:             'full',
    closeOnRouteChange: ['name', 'params', 'query'],
  });
}

onMounted(() => {
  // Every workspace is on this page, so the header's switcher would mean nothing here
  store.dispatch('showWorkspaceSwitcher', false);
  load();
});

onBeforeUnmount(() => {
  store.dispatch('showWorkspaceSwitcher', true);
});
</script>

<template>
  <NoWorkspaces
    v-if="!loading && !fetchError && !workspaces.length"
    :can-view="permissions.workspaces"
  />
  <div
    v-else
    class="fleet-dashboard"
    data-testid="fleet-dashboard"
  >
    <h1 class="m-0">
      {{ t('fleet.dashboard.pageTitle') }}
    </h1>

    <TableViewControls
      :view="view"
      :fields="fields"
      :field-values="fieldValues"
      :group-fields="groupFields"
      :default-group-by="FLEET_DASHBOARD_GROUP.ATTENTION"
      :core-columns="coreColumns"
      :default-columns="defaultColumns"
      :rows="appBundles"
      :show-columns="layout === FLEET_DASHBOARD_LAYOUT.LIST"
      :layout-options="layoutOptions"
      :layout="layout"
      :page-modified="layout !== FLEET_DASHBOARD_LAYOUT.CARDS"
      :query-placeholder="t('fleet.dashboard.queryPlaceholder')"
      @update:view="updateView"
      @update:layout="setLayout"
      @reset="resetView"
    />

    <div
      v-if="loading"
      class="state-message"
      role="status"
      data-testid="fleet-dashboard-loading"
    >
      <h2>{{ t('fleet.dashboard.loading') }}</h2>
    </div>

    <Banner
      v-else-if="fetchError"
      color="error"
      class="m-0"
      data-testid="fleet-dashboard-error"
    >
      {{ t('fleet.dashboard.failed') }}
    </Banner>

    <div
      v-else-if="!hasAppBundles"
      class="state-message empty"
      data-testid="fleet-dashboard-empty"
    >
      <h2>{{ t('fleet.dashboard.empty.title') }}</h2>
      <p class="text-deemphasized">
        {{ t('fleet.dashboard.empty.message') }}
      </p>
      <RcButton
        v-if="canCreate"
        variant="primary"
        data-testid="fleet-dashboard-empty-create"
        @click="createAppBundle(workspaces[0].value)"
      >
        {{ t('fleet.dashboard.createAppBundle') }}
      </RcButton>
    </div>

    <template v-else>
      <div
        v-if="!workspaceSummaries.length"
        class="state-message"
        data-testid="fleet-dashboard-no-matches"
      >
        <h2>{{ t('fleet.dashboard.noMatches.title') }}</h2>
        <p class="text-deemphasized">
          {{ onlyCluster ? t('fleet.dashboard.noMatches.cluster', { name: onlyCluster }, true) : t('fleet.dashboard.noMatches.message') }}
        </p>
        <RcButton
          variant="link"
          size="inherit"
          data-testid="fleet-dashboard-clear-filter"
          @click="setQuery('')"
        >
          {{ t('fleet.dashboard.noMatches.clear') }}
        </RcButton>
      </div>

      <div
        v-if="workspaceSummaries.length"
        class="workspaces"
      >
        <WorkspaceSection
          v-for="ws in workspaceSummaries"
          :key="ws.id"
          :workspace="ws"
          :layout="layout"
          :list-headers="listHeaders"
          :expanded="isExpanded(ws)"
          :open-buckets="openBuckets[ws.id] || {}"
          :can-create="canCreate"
          @toggle="toggleWorkspace(ws)"
          @toggle-bucket="(bucketId, open) => toggleBucket(ws, bucketId, open)"
          @filter="(query) => filter(ws, query)"
          @open="openDetails"
          @open-count="(count) => openCount(ws.id, count)"
          @create="createAppBundle(ws.id)"
          @dismiss="dismissNotice"
        />
      </div>
    </template>
  </div>
</template>

<style lang="scss" scoped>
.fleet-dashboard {
  display: flex;
  flex-direction: column;
  gap: 24px;

  // The design's workspaces sit closer to each other than to the controls
  .workspaces {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .state-message {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    padding: 64px 24px;
    text-align: center;

    // Its two sentences break where the design breaks them
    &.empty {
      gap: 12px;

      p {
        max-width: 440px;
      }
    }

    h2 {
      margin: 0;
      font-size: 18px;
      font-weight: 600;
      line-height: 22px;
    }

    p {
      margin: 0;
      line-height: 17px;
    }
  }
}
</style>
