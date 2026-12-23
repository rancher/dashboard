<script setup lang="ts">
import { computed } from 'vue';
import { useStore } from 'vuex';
import { RcSegmentationBar } from '@components/RcSegmentationBar';
import type { RcSegmentStatusColor } from '@components/RcSegmentationBar';
import { barColorValue } from '@components/utils/barColors';
import { useI18n } from '@shell/composables/useI18n';
import { stateDisplay } from '@shell/plugins/dashboard-store/resource-class';

const props = withDefaults(defineProps<{
  /** An app bundle's `status.resourceCounts` */
  counts: Record<string, number>;
  /** Just the bar, as a row in the list draws it */
  compact?: boolean;
}>(), { compact: false });

const store = useStore();
const { t } = useI18n(store);

/**
 * The colour of each count Fleet keeps, as the design draws them. Rancher's own state colours make a missing
 * resource and an unknown one warnings too, which reads a failed app bundle as a mildly degraded one
 */
const COLORS: Record<string, RcSegmentStatusColor> = {
  missing:     'error',
  notReady:    'warning',
  modified:    'warning',
  orphaned:    'warning',
  unknown:     'unknown',
  waitApplied: 'info',
  ready:       'success',
};

/** Worst first, as the bar and its legend read left to right */
const ORDER: RcSegmentStatusColor[] = ['error', 'warning', 'unknown', 'info', 'success'];

const label = (key: string) => {
  const translated = `fleet.dashboard.card.resourceState.${ key }`;

  return store.getters['i18n/exists'](translated) ? t(translated) : stateDisplay(key);
};

const parts = computed(() => Object.entries(props.counts)
  .filter(([key, value]) => !key.startsWith('desired') && value > 0)
  .map(([key, value]) => {
    const color = COLORS[key] || 'warning';

    return {
      key, value, color, label: label(key), dot: barColorValue(color)
    };
  })
  .sort((a, b) => ORDER.indexOf(a.color) - ORDER.indexOf(b.color) || a.label.localeCompare(b.label)));
</script>

<template>
  <div
    class="resource-bar"
    :class="{ compact }"
    :data-testid="parts.length ? 'fleet-dashboard-resource-bar' : 'fleet-dashboard-resource-bar-empty'"
  >
    <!-- The legend says it in words -->
    <div
      class="bar"
      :aria-hidden="!compact && parts.length ? 'true' : undefined"
    >
      <RcSegmentationBar :segments="parts" />
    </div>
    <ul
      v-if="!compact && parts.length"
      class="legend"
    >
      <li
        v-for="(part, i) in parts"
        :key="part.key"
      >
        <span
          class="dot"
          :style="{ backgroundColor: part.dot }"
          aria-hidden="true"
        />
        <span>{{ i === 0 ? t('fleet.dashboard.card.resourcesOfState', { state: part.label }) : part.label }}:</span>
        <span class="count">{{ part.value }}</span>
      </li>
    </ul>
    <p
      v-else-if="!compact"
      class="legend text-deemphasized"
    >
      {{ t('fleet.dashboard.card.noResources') }}
    </p>
  </div>
</template>

<style lang="scss" scoped>
.resource-bar {
  display: flex;
  flex-direction: column;
  gap: 8px;

  // The design gives the 4px bar a line of its own
  .bar {
    display: flex;
    align-items: center;
    height: 21px;
  }

  &.compact {
    width: 100%;

    .bar {
      height: auto;
    }
  }

  .legend {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 16px;
    list-style: none;
    margin: 0;
    padding: 0;
    line-height: 20px;

    li {
      display: inline-flex;
      align-items: center;
      gap: 8px;
    }

    .dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
    }
  }
}
</style>
