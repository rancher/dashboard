<script setup lang="ts">
import { computed } from 'vue';
import { useStore } from 'vuex';
import { RcItemCard, RcItemCardAction } from '@components/RcItemCard';
import { barColorValue } from '@components/utils/barColors';
import ActionMenu from '@shell/components/ActionMenuShell.vue';
import LiveDate from '@shell/components/formatter/LiveDate.vue';
import AppBundleResourceBar from '@shell/components/fleet/dashboard/AppBundleResourceBar.vue';
import AppBundleSourceLink from '@shell/components/fleet/dashboard/AppBundleSourceLink.vue';
import { useI18n } from '@shell/composables/useI18n';
import { FLEET_DASHBOARD_COLORS } from '@shell/components/fleet/dashboard/types';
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

/** The app bundle's own state, as the bar counts its resources' states */
const stateColor = computed(() => {
  const color = props.appBundle.dashboardColor;

  return barColorValue(FLEET_DASHBOARD_COLORS.includes(color) ? color : 'unknown');
});

const summary = computed(() => [
  props.appBundle.stateDisplay,
  clusters.value ? t('fleet.dashboard.card.clusters', { count: clusters.value }) : t('fleet.dashboard.card.noClusters'),
].join(' · '));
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
        v-clean-tooltip="appBundle.nameDisplay"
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
      <RcItemCardAction>
        <ActionMenu
          :resource="appBundle"
          :button-aria-label="t('sortableTable.tableActionsLabel', { resource: appBundle.nameDisplay })"
          data-testid="fleet-dashboard-card-actions"
        />
      </RcItemCardAction>
    </template>
    <template #item-card-sub-header>
      <div
        class="card-summary text-deemphasized"
        data-testid="fleet-dashboard-card-summary"
      >
        <span class="state">
          <span
            class="dot"
            :style="{ backgroundColor: stateColor }"
            aria-hidden="true"
          />
          {{ summary }}
        </span>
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
            :whole-units="true"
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
      <AppBundleSourceLink
        class="card-footer"
        :class="{ 'after-message': !!appBundle.stateDescription }"
        :app-bundle="appBundle"
      />
    </template>
  </RcItemCard>
</template>

<style lang="scss" scoped>
.app-bundle-card {
  height: 100%;

  // RcItemCard's own title, on one line, as a button that opens the details
  .card-title {
    max-width: 100%;
    padding: 0;
    border: 0;
    background: none;
    cursor: pointer;
    min-height: 0;
    font-size: 18px;
    font-weight: 600;
    line-height: 24px;
    color: var(--body-text);
    text-align: left;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;

    &:hover, &:focus-visible {
      color: var(--link);
      text-decoration: underline;
    }
  }

  // The design's title and summary are one block, without RcItemCard's 8px between them
  .card-summary {
    margin-top: -4px;
    line-height: 20px;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    column-gap: 16px;
    row-gap: 4px;

    .state, .last-update {
      display: inline-flex;
      align-items: center;
      gap: 8px;
    }

    .dot {
      flex-shrink: 0;
      width: 8px;
      height: 8px;
      border-radius: 50%;
    }

    .icon-refresh {
      font-size: 16px;
    }
  }

  // RcItemCard spaces its parts 8px apart; the design has 12px above the bar and above the source, 16px under a message
  .card-content {
    width: 100%;
    display: flex;
    flex-direction: column;
    gap: 12px;
    margin-top: 4px;
  }

  .card-footer {
    margin-top: 4px;

    &.after-message {
      margin-top: 8px;
    }
  }

  .card-message {
    margin: 0;
    line-height: 20px;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    word-break: break-word;
  }
}
</style>
