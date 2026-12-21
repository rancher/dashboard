<script setup lang="ts">
import { computed } from 'vue';
import { useStore } from 'vuex';
import { RcItemCard } from '@components/RcItemCard';
import ActionMenu from '@shell/components/ActionMenuShell.vue';
import LiveDate from '@shell/components/formatter/LiveDate.vue';
import AppBundleResourceBar from '@shell/components/fleet/dashboard/AppBundleResourceBar.vue';
import AppBundleSourceLink from '@shell/components/fleet/dashboard/AppBundleSourceLink.vue';
import { useI18n } from '@shell/composables/useI18n';
import type { FleetDashboardAppBundle } from '@shell/components/fleet/dashboard/types';

const props = defineProps<{
  appBundle: FleetDashboardAppBundle;
}>();

const emit = defineEmits<{
  open: [appBundle: FleetDashboardAppBundle];
}>();

const store = useStore();
const { t } = useI18n(store);

const resourceCounts = computed(() => props.appBundle.status?.resourceCounts || {});

const clusters = computed(() => props.appBundle.status?.desiredReadyClusters ?? props.appBundle.targetClusterIds.length);

const summary = computed(() => {
  const parts = [props.appBundle.stateDisplay];
  const desired = resourceCounts.value.desiredReady || 0;

  if (desired) {
    parts.push(t('fleet.dashboard.card.resourcesReady', { ready: resourceCounts.value.ready || 0, total: desired }));
  }

  parts.push(clusters.value ? t('fleet.dashboard.card.clusters', { count: clusters.value }) : t('fleet.dashboard.card.noClusters'));

  return parts.join(' · ');
});
</script>

<template>
  <RcItemCard
    :id="appBundle.id"
    class="app-bundle-card"
    variant="small"
    :header="{ title: { text: appBundle.nameDisplay } }"
    :data-testid="`fleet-dashboard-card-${ appBundle.id }`"
  >
    <template #item-card-header-title>
      <button
        type="button"
        class="card-title"
        :aria-label="t('fleet.dashboard.card.open', { name: appBundle.nameDisplay })"
        data-testid="fleet-dashboard-card-title"
        @click="emit('open', appBundle)"
      >
        {{ appBundle.nameDisplay }}
      </button>
    </template>
    <template #item-card-actions>
      <ActionMenu
        :resource="appBundle"
        :button-aria-label="t('sortableTable.tableActionsLabel', { resource: appBundle.nameDisplay })"
        data-testid="fleet-dashboard-card-actions"
      />
    </template>
    <template #item-card-sub-header>
      <div
        class="card-summary text-deemphasized"
        data-testid="fleet-dashboard-card-summary"
      >
        <span>{{ summary }}</span>
        <span
          v-if="appBundle.lastUpdateTime"
          class="last-update"
        >
          <i
            class="icon icon-refresh"
            aria-hidden="true"
          />
          <span class="sr-only">{{ t('fleet.dashboard.list.lastUpdate') }}</span>
          <LiveDate
            :value="appBundle.lastUpdateTime"
            :add-suffix="true"
            :show-tooltip="true"
          />
        </span>
      </div>
    </template>
    <template #item-card-content>
      <div class="card-content">
        <AppBundleResourceBar :counts="resourceCounts" />
        <p
          v-if="appBundle.stateDescription"
          v-clean-tooltip="appBundle.stateDescription"
          class="card-message text-deemphasized"
          data-testid="fleet-dashboard-card-message"
        >
          {{ appBundle.stateDescription }}
        </p>
      </div>
    </template>
    <template #item-card-footer>
      <AppBundleSourceLink :app-bundle="appBundle" />
    </template>
  </RcItemCard>
</template>

<style lang="scss" scoped>
.app-bundle-card {
  height: 100%;

  .card-title {
    padding: 0;
    border: 0;
    background: none;
    cursor: pointer;
    min-height: 0;
    font-size: 16px;
    line-height: 24px;
    color: var(--body-text);
    text-align: left;
    word-break: break-word;

    &:hover, &:focus-visible {
      color: var(--link);
      text-decoration: underline;
    }
  }

  .card-summary {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    column-gap: 16px;
    row-gap: 4px;

    .last-update {
      display: inline-flex;
      align-items: center;
      gap: 4px;
    }
  }

  .card-content {
    width: 100%;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .card-message {
    margin: 0;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    word-break: break-word;
  }
}
</style>
