<script>
import ResourceTable from '@shell/components/ResourceTable';
import Tag from '@shell/components/Tag.vue';
import { BadgeState } from '@components/BadgeState';
import { STATE, NAME, AGE, FLEET_SUMMARY } from '@shell/config/table-headers';
import { FLEET, MANAGEMENT } from '@shell/config/types';

export default {
  components: {
    BadgeState, ResourceTable, Tag
  },

  props: {
    rows: {
      type:     Array,
      required: true,
    },

    schema: {
      type:    Object,
      default: null,
    },

    loading: {
      type:    Boolean,
      default: false,
    },
    useQueryParamsForSimpleFiltering: {
      type:    Boolean,
      default: false
    },
    removeSubRows: {
      type:    Boolean,
      default: false,
    },
    ignoreFilter: {
      type:    Boolean,
      default: false,
    },

    /**
     * One app bundle's state on each cluster, by cluster id: `{ stateDisplay, stateBackground, sort, error, message }`.
     * Adds a column for it, first and sorted on, and its message under the row
     */
    appBundleStates: {
      type:    Object,
      default: null,
    }
  },

  computed: {
    MANAGEMENT_CLUSTER() {
      return MANAGEMENT.CLUSTER;
    },

    headers() {
      const states = this.appBundleStates ? [{
        name:        'appBundleState',
        labelKey:    'fleet.dashboard.details.appBundleState',
        value:       (row) => this.appBundleStates[row.id]?.stateDisplay,
        // Set on each row by the watcher below
        sort:        ['appBundleStateSort', 'nameSort'],
        defaultSort: true,
        search:      false,
      }, NAME, { ...STATE, labelKey: 'fleet.dashboard.details.clusterState' }] : [STATE, NAME];

      const out = [
        ...states,
        {
          name:     'reposReady',
          labelKey: 'tableHeaders.reposReady',
          value:    'status.readyGitRepos',
          sort:     'status.summary.ready',
          search:   false,
        },
        {
          name:     'helmOpsReady',
          labelKey: 'tableHeaders.helmOpsReady',
          value:    'status.readyHelmOps',
          sort:     'status.summary.ready',
          search:   false,
        },
        {
          name:     'bundlesReady',
          labelKey: 'tableHeaders.bundlesReady',
          value:    'status.display.readyBundles',
          sort:     'status.summary.ready',
          search:   false,
        },
        FLEET_SUMMARY,
        {
          name:          'lastSeen',
          labelKey:      'tableHeaders.lastSeen',
          value:         'status.agent.lastSeen',
          sort:          'status.agent.lastSeen',
          search:        false,
          formatter:     'LiveDate',
          // The dashboard counts whole units, as its cards do
          formatterOpts: this.appBundleStates ? { addSuffix: true, wholeUnits: true } : { addSuffix: true },
          width:         120,
        },
        // One app bundle's clusters: how long ago they joined says nothing about it
        ...(this.appBundleStates ? [] : [AGE]),
      ];

      return out;
    },

    pagingParams() {
      const schema = this.$store.getters[`management/schemaFor`](FLEET.CLUSTER);

      return {
        singularLabel: this.$store.getters['type-map/labelFor'](schema),
        pluralLabel:   this.$store.getters['type-map/labelFor'](schema, 99),
      };
    },
  },

  watch: {
    rows:            { handler: 'sortByAppBundleState', immediate: true },
    appBundleStates: 'sortByAppBundleState',
  },

  methods: {
    /** The table sorts by a field of the row, so each cluster carries the order of the app bundle's state on it */
    sortByAppBundleState() {
      if (!this.appBundleStates) {
        return;
      }

      this.rows.forEach((row) => {
        row.appBundleStateSort = this.appBundleStates[row.id]?.sort || '';
      });
    },

    toggleCustomLabels(row) {
      row['displayCustomLabels'] = !row.displayCustomLabels;
    }
  }
};
</script>

<template>
  <ResourceTable
    v-bind="$attrs"
    :schema="schema"
    :headers="headers"
    :rows="rows"
    :sub-rows="true"
    :loading="loading"
    :use-query-params-for-simple-filtering="useQueryParamsForSimpleFiltering"
    :ignore-filter="ignoreFilter"
    key-field="_key"
  >
    <template #cell:workspace="{row}">
      <span v-if="row.type !== MANAGEMENT_CLUSTER && row.metadata.namespace">{{ row.metadata.namespace }}</span>
      <span
        v-else
        class="text-muted"
      >&mdash;</span>
    </template>

    <template #cell:reposReady="{row}">
      <span
        v-if="!row.repoInfo"
        class="text-muted"
      >&mdash;</span>
      <span
        v-else-if="row.repoInfo.unready"
        class="text-warning"
        data-testid="fleet-clusters-repos-unready"
      >{{ row.repoInfo.ready }}/{{ row.repoInfo.total }}</span>
      <span v-else>{{ row.repoInfo.total }}</span>
    </template>

    <template #cell:helmOpsReady="{row}">
      <span
        v-if="!row.helmOpsInfo"
        class="text-muted"
      >&mdash;</span>
      <span
        v-else-if="row.helmOpsInfo.unready"
        class="text-warning"
      >{{ row.helmOpsInfo.ready }}/{{ row.helmOpsInfo.total }}</span>
      <span v-else>{{ row.helmOpsInfo.total }}</span>
    </template>

    <template #cell:bundlesReady="{row}">
      <span
        v-if="row.bundleInfo.noValidData"
        class="text-muted"
      >&mdash;</span>
      <span
        v-else-if="row.bundleInfo.ready !== row.bundleInfo.total"
        class="text-warning"
      >{{ row.bundleInfo.ready }}/{{ row.bundleInfo.total }}</span>
      <span
        v-else
        :class="{'text-error': !row.bundleInfo.total}"
      >{{ row.bundleInfo.total }}</span>
    </template>

    <template #cell:appBundleState="{row}">
      <BadgeState
        v-if="appBundleStates[row.id]"
        :color="appBundleStates[row.id].stateBackground"
        :label="appBundleStates[row.id].stateDisplay"
      />
      <span
        v-else
        class="text-muted"
      >&mdash;</span>
    </template>

    <template
      v-if="appBundleStates"
      #sub-row="{fullColspan, row, onRowMouseEnter, onRowMouseLeave}"
    >
      <tr
        class="sub-row state-description"
        :data-testid="`fleet-clusters-app-bundle-message-${ row.id }`"
        @mouseenter="onRowMouseEnter"
        @mouseleave="onRowMouseLeave"
      >
        <!-- Kept with no message too: the table leaves the line under a row to its sub-row -->
        <td
          v-if="appBundleStates[row.id]?.message"
          :colspan="fullColspan"
          class="text-deemphasized"
        >
          {{ appBundleStates[row.id].message }}
        </td>
      </tr>
    </template>
    <template
      v-else-if="!removeSubRows"
      #additional-sub-row="{fullColspan, row, onRowMouseEnter, onRowMouseLeave, showSubRow}"
    >
      <tr
        class="labels-row additional-sub-row"
        :class="{ 'has-sub-row': showSubRow}"
        @mouseenter="onRowMouseEnter"
        @mouseleave="onRowMouseLeave"
      >
        <template v-if="row.customLabels && row.customLabels.length">
          <td>&nbsp;</td>
          <td>&nbsp;</td>
          <td :colspan="fullColspan-2">
            <span
              v-if="row.customLabels && row.customLabels.length"
              class="mt-5"
            > {{ t('fleet.cluster.labels') }}:
              <span
                v-for="(label, i) in row.customLabels"
                :key="i"
                class="mt-5 labels"
              >
                <Tag
                  v-if="i < 7"
                  class="mr-5 label"
                >
                  {{ label }}
                </Tag>
                <Tag
                  v-else-if="i > 6 && row.displayCustomLabels"
                  class="mr-5 label"
                >
                  {{ label }}
                </Tag>
              </span>
              <a
                v-if="row.customLabels && row.customLabels.length > 7"
                href="#"
                @click.prevent="toggleCustomLabels(row)"
              >
                {{ t(`fleet.cluster.${row.displayCustomLabels? 'hideLabels' : 'showLabels'}`) }}
              </a>
            </span>
          </td>
        </template>
      </tr>
    </template>
    <template
      v-else
      #sub-row
    >
      <tr
        class="sub-row"
      />
    </template>
  </ResourceTable>
</template>

<style lang='scss' scoped>
  .labels-row {
    td {
      padding-top:0;
      .tag {
        margin-right: 5px;
        display: inline-block;
        margin-top: 2px;
      }
    }
  }
  .labels {
    display: inline;
    flex-wrap: wrap;

    .label {
      display: inline-block;
      margin-top: 2px;
    }
  }
</style>
