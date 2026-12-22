<script setup lang="ts">
import { computed } from 'vue';
import { useStore } from 'vuex';
import { useRouter } from 'vue-router';
import { Banner } from '@components/Banner';
import { RcButton } from '@components/RcButton';
import RichTranslation from '@shell/components/RichTranslation.vue';
import LiveDate from '@shell/components/formatter/LiveDate.vue';
import AppBundleCard from '@shell/components/fleet/dashboard/AppBundleCard.vue';
import AppBundleTable from '@shell/components/fleet/dashboard/AppBundleTable.vue';
import { useI18n } from '@shell/composables/useI18n';
import { FLEET_DASHBOARD_LAYOUT } from '@shell/components/fleet/dashboard/types';
import type {
  FleetDashboardAppBundle, FleetDashboardBadge, FleetDashboardCount, FleetDashboardLayout, FleetDashboardWorkspace
} from '@shell/components/fleet/dashboard/types';
import type { TableViewColumn } from '@shell/types/table-views';

const props = defineProps<{
  workspace: FleetDashboardWorkspace;
  layout: FleetDashboardLayout;
  listHeaders: TableViewColumn[];
  expanded: boolean;
  /** Buckets the user opened or closed, by id; the rest are as they come */
  openBuckets: Record<string, boolean>;
  canCreate: boolean;
}>();

const emit = defineEmits<{
  'toggle': [];
  'toggle-bucket': [bucketId: string, open: boolean];
  'filter': [query: string];
  'open': [appBundle: FleetDashboardAppBundle, tab?: string];
  'open-count': [count: FleetDashboardCount];
  'create': [];
  'dismiss': [clusterIds: string[]];
}>();

const store = useStore();
const router = useRouter();
const { t } = useI18n(store);

const headingId = computed(() => `fleet-dashboard-workspace-${ props.workspace.id }`);

const isOpen = (bucketId: string, openByDefault: boolean) => props.openBuckets[bucketId] ?? openByDefault;

const colorLabel = (badge: FleetDashboardBadge) => t(`fleet.dashboard.badge.${ badge.color }`, { count: badge.count, workspace: props.workspace.label });

const countsKey = computed(() => {
  if (props.workspace.needsAttention) {
    return props.workspace.clusterGroups.total ? 'fleet.dashboard.workspace.affecting' : 'fleet.dashboard.workspace.affectingClusters';
  }

  return 'fleet.dashboard.workspace.deployedOn';
});

const countArgs = computed(() => ({
  clusters:      props.workspace.clusters.count,
  clustersTotal: props.workspace.clusters.total,
  groups:        props.workspace.clusterGroups.count,
  groupsTotal:   props.workspace.clusterGroups.total,
}));

const hrefOf = (count: FleetDashboardCount) => (count.to ? router.resolve(count.to).href : undefined);

const open = (count: FleetDashboardCount) => {
  if (count.to) {
    emit('open-count', count);
  }
};
</script>

<template>
  <section
    class="workspace"
    :aria-labelledby="headingId"
    :data-testid="`fleet-dashboard-workspace-${ workspace.id }`"
  >
    <h2
      :id="headingId"
      class="workspace-title"
    >
      <button
        type="button"
        class="toggle"
        :aria-expanded="expanded"
        :data-testid="`fleet-dashboard-workspace-toggle-${ workspace.id }`"
        @click="emit('toggle')"
      >
        <i
          class="icon"
          :class="expanded ? 'icon-chevron-down' : 'icon-chevron-right'"
          aria-hidden="true"
        />
        {{ t('fleet.dashboard.workspace.title', { name: workspace.label }) }}
      </button>
    </h2>

    <div class="workspace-summary">
      <div class="counts">
        <span
          v-if="!workspace.appBundles.length"
          class="text-deemphasized"
        >{{ t('fleet.dashboard.workspace.empty') }}</span>
        <span v-else>{{ t('fleet.dashboard.workspace.appBundles', { count: workspace.appBundles.length }) }}</span>
        <span
          v-if="workspace.badges.length"
          class="badges"
        >
          <button
            v-for="badge in workspace.badges"
            :key="badge.color"
            type="button"
            class="state-badge"
            :class="[`bg-${ badge.color }`, { pressed: badge.pressed }]"
            :aria-label="colorLabel(badge)"
            :aria-pressed="badge.pressed"
            :data-testid="`fleet-dashboard-badge-${ workspace.id }-${ badge.color }`"
            @click="emit('filter', badge.query)"
          >
            {{ badge.count }}
          </button>
        </span>
        <span
          v-if="workspace.onClusters"
          class="sentence"
          :data-testid="`fleet-dashboard-counts-${ workspace.id }`"
        >{{ t('fleet.dashboard.workspace.onCluster', { count: workspace.onClusters.length, names: workspace.onClusters.join(', ') }) }}</span>
        <RichTranslation
          v-else-if="workspace.appBundles.length"
          :k="countsKey"
          :args="countArgs"
          class="sentence"
          :data-testid="`fleet-dashboard-counts-${ workspace.id }`"
        >
          <template #clusters="{ content }">
            <a
              v-if="workspace.clusters.to"
              :href="hrefOf(workspace.clusters)"
              class="link"
              :data-testid="`fleet-dashboard-clusters-${ workspace.id }`"
              @click.prevent="open(workspace.clusters)"
            >{{ content }}</a>
            <span v-else>{{ content }}</span>
          </template>
          <template #groups="{ content }">
            <a
              v-if="workspace.clusterGroups.to"
              :href="hrefOf(workspace.clusterGroups)"
              class="link"
              :data-testid="`fleet-dashboard-cluster-groups-${ workspace.id }`"
              @click.prevent="open(workspace.clusterGroups)"
            >{{ content }}</a>
            <span v-else>{{ content }}</span>
          </template>
        </RichTranslation>
      </div>
      <RcButton
        v-if="expanded && canCreate"
        variant="tertiary"
        size="small"
        :data-testid="`fleet-dashboard-create-${ workspace.id }`"
        @click="emit('create')"
      >
        {{ t('fleet.dashboard.createAppBundle') }}
      </RcButton>
    </div>

    <div
      v-if="expanded"
      class="workspace-body"
    >
      <Banner
        v-if="workspace.notices.length"
        color="warning"
        class="m-0"
        :closable="true"
        :data-testid="`fleet-dashboard-notices-${ workspace.id }`"
        @close="emit('dismiss', workspace.notices.map((n) => n.clusterId))"
      >
        <ul class="notices">
          <li
            v-for="notice in workspace.notices"
            :key="notice.clusterId"
            :data-testid="`fleet-dashboard-notice-${ notice.clusterId }`"
          >
            <RichTranslation
              k="fleet.dashboard.notice.notReporting"
              :args="{ count: notice.appBundles }"
            >
              <template #cluster>
                <router-link :to="notice.to">
                  {{ notice.clusterName }}
                </router-link>
              </template>
              <template #since>
                <LiveDate
                  :value="notice.lastSeen"
                  :add-suffix="true"
                  :show-tooltip="true"
                />
              </template>
            </RichTranslation>
          </li>
        </ul>
      </Banner>

      <template
        v-for="bucket in workspace.buckets"
        :key="bucket.id"
      >
        <div
          class="bucket"
          :class="{ ungrouped: !bucket.label }"
          :data-testid="`fleet-dashboard-bucket-${ workspace.id }-${ bucket.id }`"
        >
          <h3
            v-if="bucket.label"
            class="bucket-title"
          >
            <button
              type="button"
              class="toggle"
              :aria-expanded="isOpen(bucket.id, bucket.openByDefault)"
              :data-testid="`fleet-dashboard-bucket-toggle-${ workspace.id }-${ bucket.id }`"
              @click="emit('toggle-bucket', bucket.id, !isOpen(bucket.id, bucket.openByDefault))"
            >
              <i
                class="icon"
                :class="isOpen(bucket.id, bucket.openByDefault) ? 'icon-chevron-down' : 'icon-chevron-right'"
                aria-hidden="true"
              />
              <span>{{ bucket.label }}</span>
              <span class="bucket-count">{{ bucket.appBundles.length }}</span>
            </button>
          </h3>
          <template v-if="!bucket.label || isOpen(bucket.id, bucket.openByDefault)">
            <ul
              v-if="layout === FLEET_DASHBOARD_LAYOUT.CARDS"
              class="cards"
            >
              <li
                v-for="appBundle in bucket.appBundles"
                :key="appBundle.id"
              >
                <AppBundleCard
                  :app-bundle="appBundle"
                  @open="emit('open', $event)"
                />
              </li>
            </ul>
            <AppBundleTable
              v-else
              :rows="bucket.appBundles"
              :headers="listHeaders"
              :table-key="`${ workspace.id }-${ bucket.id }`"
              @open="(appBundle, tab) => emit('open', appBundle, tab)"
            />
          </template>
        </div>
      </template>
    </div>
  </section>
</template>

<style lang="scss" scoped>
.workspace {
  display: flex;
  flex-direction: column;
  gap: 12px;

  .toggle {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    cursor: pointer;

    &:focus-visible {
      @include focus-outline;
    }
  }

  .workspace-title {
    margin: 0;
    font-size: 18px;
    line-height: 24px;
  }

  .workspace-summary {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px 16px;
    padding-left: 24px;

    .counts {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px;
    }

    .badges {
      display: inline-flex;
      gap: 6px;
    }

    .state-badge {
      min-width: 24px;
      min-height: 0;
      height: 24px;
      padding: 0 8px;
      border: 0;
      border-radius: 12px;
      font-size: 12px;
      line-height: 24px;
      cursor: pointer;

      &:focus-visible {
        @include focus-outline;
      }

      // The ring in the page's text colour, around a gap, reads on every badge colour in both themes
      &.pressed {
        box-shadow: 0 0 0 2px var(--body-bg), 0 0 0 4px var(--body-text);
      }
    }
  }

  .workspace-body {
    display: flex;
    flex-direction: column;
    gap: 16px;
    padding-left: 24px;
  }

  // Each line is a sentence of its own, so it reads without bullets
  .notices {
    display: flex;
    flex-direction: column;
    gap: 4px;
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .bucket {
    display: flex;
    flex-direction: column;
    gap: 16px;
    padding: 16px;
    border-radius: var(--border-radius-md);
    background: var(--box-bg);

    &.ungrouped {
      padding: 0;
      background: none;
    }

    .bucket-title {
      margin: 0;
      font-size: 16px;
      line-height: 24px;
    }

    .bucket-count {
      min-width: 20px;
      padding: 0 6px;
      border-radius: 10px;
      font-size: 12px;
      line-height: 20px;
      text-align: center;
      background: var(--body-bg);
      color: var(--body-text);
    }
  }

  .cards {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(360px, 1fr));
    gap: 16px;
    list-style: none;
    margin: 0;
    padding: 0;
  }
}
</style>
