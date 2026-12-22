<script setup lang="ts">
import { computed } from 'vue';
import { useStore } from 'vuex';
import ProgressBarMulti from '@shell/components/ProgressBarMulti.vue';
import StateDot from '@shell/components/StateDot/index.vue';
import { useI18n } from '@shell/composables/useI18n';
import { colorForState, stateDisplay } from '@shell/plugins/dashboard-store/resource-class';
import { FLEET_DASHBOARD_COLORS } from '@shell/components/fleet/dashboard/types';
import type { FleetDashboardColor } from '@shell/components/fleet/dashboard/types';

const props = defineProps<{
  /** An app bundle's `status.resourceCounts` */
  counts: Record<string, number>;
  /** The bar's colour while no resources are counted. Without one, as when the state can't tell, it is just its grey track */
  color?: FleetDashboardColor;
}>();

const store = useStore();
const { t } = useI18n(store);

/** Worst first, as the bar and its legend read left to right */
const parts = computed(() => Object.entries(props.counts)
  .filter(([key, value]) => !key.startsWith('desired') && value > 0)
  .map(([key, value]) => {
    const color = colorForState(key).replace('text-', '') as FleetDashboardColor;

    return {
      key, color, value, label: stateDisplay(key), bg: `bg-${ color }`
    };
  })
  .sort((a, b) => FLEET_DASHBOARD_COLORS.indexOf(a.color) - FLEET_DASHBOARD_COLORS.indexOf(b.color) || a.label.localeCompare(b.label)));

/** One colour, or none, is drawn as a plain bar: ProgressBarMulti fades a bar that is all green, and the design keeps it solid */
const solid = computed(() => {
  if (parts.value.length > 1) {
    return null;
  }

  return parts.value[0]?.bg || (props.color ? `bg-${ props.color }` : 'track');
});
</script>

<template>
  <div
    class="resource-bar"
    :data-testid="parts.length ? 'fleet-dashboard-resource-bar' : 'fleet-dashboard-resource-bar-empty'"
  >
    <div
      v-if="solid"
      class="bar solid"
      :class="solid"
      aria-hidden="true"
    />
    <ProgressBarMulti
      v-else
      class="bar"
      :values="parts"
      color-key="bg"
      aria-hidden="true"
    />
    <ul
      v-if="parts.length"
      class="legend"
    >
      <li
        v-for="(part, i) in parts"
        :key="part.key"
      >
        <StateDot :color="part.color" />
        <span>{{ i === 0 ? t('fleet.dashboard.card.resourcesOfState', { state: part.label }) : part.label }}:</span>
        <span class="count">{{ part.value }}</span>
      </li>
    </ul>
  </div>
</template>

<style lang="scss" scoped>
.resource-bar {
  display: flex;
  flex-direction: column;
  gap: 12px;

  // The bar spans the card rather than the list cell's 100px
  .bar {
    width: 100%;
  }

  // As ProgressBarMulti draws its bar
  .solid {
    height: 10px;
    border-radius: 90px;

    &.track {
      background-color: var(--progress-bg);
    }
  }

  .legend {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 16px;
    list-style: none;
    margin: 0;
    padding: 0;

    li {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
  }
}
</style>
