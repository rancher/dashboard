<script>
import ProgressBarMulti from '@shell/components/ProgressBarMulti';
import { ucFirst } from '@shell/utils/string';
import { colorForState, stateSort } from '@shell/plugins/dashboard-store/resource-class';
import { sortBy } from '@shell/utils/sort';
import { FLEET } from '@shell/config/types';

export default {
  components: { ProgressBarMulti },

  props: {
    row: {
      type:     Object,
      required: true
    },

    clusterId: {
      type:     String,
      required: false,
      default:  null,
    },
  },

  data() {
    return { open: false };
  },

  computed: {
    summary() {
      if (this.clusterId) {
        return this.row.statusResourceCountsForCluster(this.clusterId);
      }

      return this.row.status?.resourceCounts || {};
    },

    show() {
      return this.stateParts.length > 0 && (this.row.type === FLEET.CLUSTER || this.row.targetClusters?.length);
    },

    stateParts() {
      const summary = this.summary;
      const keys = Object.keys(summary).filter((x) => !x.startsWith('desired'));

      const out = keys.map((key) => {
        const textColor = colorForState(key);

        return {
          label: ucFirst(key),
          color: textColor.replace(/text-/, 'bg-'),
          textColor,
          value: summary[key],
          sort:  stateSort(textColor, key),
        };
      }).filter((x) => x.value > 0);

      return sortBy(out, 'sort:desc');
    },

  },

  methods: {
    toggle() {
      if (this.open) {
        this.$refs.dropdown.hide();
      } else {
        this.$refs.dropdown.show();
      }
    },

    hideUnlessFocusInPopover(event) {
      if (!event.relatedTarget?.contains(this.$refs.details)) {
        this.$refs.dropdown.hide();
      }
    },
  },
};
</script>

<template>
  <v-dropdown
    v-if="show"
    ref="dropdown"
    class="text-center hand"
    placement="top"
    :show-group="row.id"
    :triggers="show ? ['click'] : []"
    no-auto-focus
    offset="1"
    @update:shown="open = $event"
  >
    <div
      class="summary-trigger"
      role="button"
      tabindex="0"
      :aria-expanded="open"
      data-testid="fleet-summary-graph-trigger"
      @keydown.space.prevent
      @keyup.enter.space.stop="toggle"
      @keyup.esc="$refs.dropdown.hide()"
      @blur="hideUnlessFocusInPopover"
    >
      <ProgressBarMulti
        :values="stateParts"
        class="mb-5"
      />
      <span v-if="summary.desiredReady === summary.ready">{{ summary.ready }}</span>
      <span v-else>{{ summary.ready }} of {{ summary.desiredReady }}</span>
    </div>

    <template #popper>
      <table
        v-if="show"
        ref="details"
        class="fixed"
        data-testid="fleet-summary-graph-details"
      >
        <tbody>
          <tr
            v-for="(obj, i) in stateParts"
            :key="i"
          >
            <td
              class="text-left pr-20"
              :class="{ [obj.textColor]: true }"
            >
              {{ obj.label }}
            </td>
            <td class="text-right">
              {{ obj.value }}
            </td>
          </tr>
        </tbody>
      </table>
    </template>
  </v-dropdown>
  <div
    v-else
    class="text-center text-muted"
  >
    &mdash;
  </div>
</template>

<style lang="scss">
.col-scale {
  position: relative;

  .trigger {
    width: 100%;
  }
}

.scale {
  margin: 0;
  padding: 0;
  line-height: initial;
}

.hand {
  .progress, .progress > .piece {
    height: 6px;
    border-right: 1px solid var(--body-bg);
  }

  .summary-trigger:focus-visible {
    @include focus-outline;
    outline-offset: 2px;
  }
}
</style>
