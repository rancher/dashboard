<script setup lang="ts">
import { useStore } from 'vuex';
import SortableTable from '@shell/components/SortableTable';
import ProgressBarMulti from '@shell/components/ProgressBarMulti.vue';
import { useI18n } from '@shell/composables/useI18n';
import { colorForState } from '@shell/plugins/dashboard-store/resource-class';
import type { FleetDashboardAppBundle } from '@shell/components/fleet/dashboard/types';
import type { TableViewColumn } from '@shell/types/table-views';

defineProps<{
  rows: FleetDashboardAppBundle[];
  headers: TableViewColumn[];
  tableKey: string;
}>();

const emit = defineEmits<{
  open: [appBundle: FleetDashboardAppBundle, tab?: string];
}>();

const store = useStore();
const { t } = useI18n(store);

const resourceParts = (row: FleetDashboardAppBundle) => Object.entries(row.status?.resourceCounts || {})
  .filter(([key, value]) => !key.startsWith('desired') && value > 0)
  .map(([key, value]) => ({ value, color: colorForState(key).replace('text-', 'bg-') }));
</script>

<template>
  <SortableTable
    :rows="rows"
    :headers="headers"
    key-field="_key"
    :search="false"
    :table-actions="true"
    :row-actions="true"
    :sub-rows="false"
    :paging="rows.length > 50"
    :component-testid="`fleet-dashboard-list-${ tableKey }`"
    :data-testid="`fleet-dashboard-list-${ tableKey }`"
    default-sort-by="state"
  >
    <template #cell:name="{ row }">
      <button
        type="button"
        class="cell-link"
        :aria-label="t('fleet.dashboard.card.open', { name: row.nameDisplay })"
        data-testid="fleet-dashboard-list-name"
        @click="emit('open', row)"
      >
        {{ row.nameDisplay }}
      </button>
    </template>
    <template #cell:clustersReady="{ row }">
      <button
        v-if="row.status?.desiredReadyClusters"
        type="button"
        class="cell-link"
        :class="{ 'text-warning': (row.status.readyClusters || 0) < row.status.desiredReadyClusters }"
        :aria-label="t('fleet.dashboard.list.openClusters', { name: row.nameDisplay, ready: row.status.readyClusters || 0, total: row.status.desiredReadyClusters })"
        data-testid="fleet-dashboard-list-clusters"
        @click="emit('open', row, 'clusters')"
      >
        {{ row.status.readyClusters || 0 }}/{{ row.status.desiredReadyClusters }}
      </button>
      <span
        v-else
        class="text-muted"
      >&mdash;</span>
    </template>
    <template #cell:resources="{ row }">
      <div
        v-if="row.status?.resourceCounts?.desiredReady"
        class="resources"
      >
        <ProgressBarMulti
          :values="resourceParts(row)"
          aria-hidden="true"
        />
        <span>{{ t('fleet.dashboard.list.resourcesReady', { ready: row.status.resourceCounts.ready || 0, total: row.status.resourceCounts.desiredReady }) }}</span>
      </div>
      <span
        v-else
        class="text-muted"
      >&mdash;</span>
    </template>
  </SortableTable>
</template>

<style lang="scss" scoped>
.cell-link {
  padding: 0;
  border: 0;
  background: none;
  color: var(--link);
  font: inherit;
  text-align: left;
  cursor: pointer;

  &:hover {
    text-decoration: underline;
  }

  &:focus-visible {
    @include focus-outline;
  }
}

.resources {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  min-width: 100px;
}
</style>
