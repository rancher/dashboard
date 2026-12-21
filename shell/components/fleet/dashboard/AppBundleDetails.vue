<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useStore } from 'vuex';
import { useRoute } from 'vue-router';
import { BadgeState } from '@components/BadgeState';
import { RcButton } from '@components/RcButton';
import { RcDrawer, RcDrawerCard, RcDrawerHeader } from '@components/RcDrawer';
import Loading from '@shell/components/Loading.vue';
import RichTranslation from '@shell/components/RichTranslation.vue';
import StateDot from '@shell/components/StateDot/index.vue';
import Tabbed from '@shell/components/Tabbed/index.vue';
import Tab from '@shell/components/Tabbed/Tab.vue';
import FleetClusters from '@shell/components/fleet/FleetClusters.vue';
import FleetResources from '@shell/components/fleet/FleetResources.vue';
import FleetApplicationSource from '@shell/components/formatter/FleetApplicationSource.vue';
import { useI18n } from '@shell/composables/useI18n';
import { FLEET } from '@shell/config/types';
import { FLEET as FLEET_LABELS } from '@shell/config/labels-annotations';
import { colorForState, primaryDisplayStatusFromCount, stateDisplay, stateSort } from '@shell/plugins/dashboard-store/resource-class';
import { FilterArgs, PaginationFilterField, PaginationParamFilter, PaginationParamProjectOrNamespace } from '@shell/types/store/pagination.types';
import type { FleetDashboardAppBundle, FleetDashboardClusterGroup } from '@shell/components/fleet/dashboard/types';

interface AppBundleModel extends FleetDashboardAppBundle {
  _detailLocation: { name: string, params: Record<string, string> };
  canUpdate: boolean;
  status?: FleetDashboardAppBundle['status'] & { perClusterResourceCounts?: Record<string, Record<string, number>> };
  resourcesStatusesFor: (clusters: unknown[]) => unknown[];
}

interface BundleDeployment {
  metadata: { labels?: Record<string, string>, state?: { name?: string, error?: boolean, transitioning?: boolean, message?: string } };
}

interface ClusterState {
  stateDisplay: string;
  stateBackground: string;
  sort: string;
  error: boolean;
  message: string;
}

type ClusterStateParts = Omit<ClusterState, 'message'> & { messages: string[] };

const props = withDefaults(defineProps<{
  value: AppBundleModel;
  tab?: string;
}>(), { tab: 'clusters' });

const emit = defineEmits<{ close: [] }>();

const store = useStore();
const route = useRoute();
const { t } = useI18n(store);

/** A filter over this many names answers 500, so the names are asked for in batches */
const NAMES_PER_REQUEST = 50;

const loading = ref(true);
const clusters = ref<{ id: string, metadata: { name: string } }[]>([]);
const bundleDeployments = ref<BundleDeployment[]>([]);

const detailLocation = computed(() => ({
  ...props.value._detailLocation,
  name: 'c-cluster-fleet-application-resource-namespace-id'
}));

const clusterSchema = computed(() => store.getters['management/schemaFor'](FLEET.CLUSTER));

const workspace = computed(() => props.value.metadata.namespace);

/** Where a cluster has no BundleDeployment yet, its resource counts say what they can */
const fromCounts = (clusterId: string): ClusterState => {
  const state = primaryDisplayStatusFromCount(props.value.status?.perClusterResourceCounts?.[clusterId] || {});
  const color = colorForState(state);

  return {
    stateDisplay: stateDisplay(state), stateBackground: color.replace('text-', 'bg-'), sort: stateSort(color, state), error: false, message: ''
  };
};

const clusterStates = computed<Record<string, ClusterState>>(() => {
  const parts: Record<string, ClusterStateParts> = {};

  bundleDeployments.value.forEach((bd) => {
    const labels = bd.metadata.labels || {};
    const clusterId = `${ labels['fleet.cattle.io/cluster-namespace'] }/${ labels['fleet.cattle.io/cluster'] }`;
    const state = bd.metadata.state || {};
    const color = colorForState(state.name, state.error, state.transitioning);
    const message = state.error || state.transitioning ? state.message || '' : '';
    const neu = {
      stateDisplay:    stateDisplay(state.name),
      stateBackground: color.replace('text-', 'bg-'),
      sort:            stateSort(color, state.name || ''),
      error:           !!state.error,
    };
    const old = parts[clusterId];
    const messages = old?.messages || [];

    if (message && !messages.includes(message)) {
      messages.push(message);
    }

    parts[clusterId] = { ...(!old || neu.sort < old.sort ? neu : old), messages };
  });

  const out: Record<string, ClusterState> = {};

  Object.entries(parts).forEach(([id, { messages, ...state }]) => {
    out[id] = { ...state, message: messages.join('; ') };
  });

  props.value.targetClusterIds.forEach((id) => {
    out[id] = out[id] || fromCounts(id);
  });

  return out;
});

/** Not ready first, so the clusters to look at come first */
const rows = computed(() => [...clusters.value].sort((a, b) => (clusterStates.value[a.id]?.sort || '').localeCompare(clusterStates.value[b.id]?.sort || '')));

const resources = computed(() => props.value.resourcesStatusesFor(clusters.value));

const notReady = computed(() => props.value.notReadyClusterIds);

/** The workspace's cluster groups that hold a cluster it is not ready on */
const groups = computed(() => {
  const names = notReady.value.map((id) => id.substring(id.indexOf('/') + 1));
  const all: FleetDashboardClusterGroup[] = store.getters['management/all'](FLEET.CLUSTER_GROUP) || [];

  return all.filter((g) => g.metadata.namespace === workspace.value && (g.status?.nonReadyClusters || []).some((n) => names.includes(n)));
});

const summaryKey = computed(() => {
  const total = props.value.targetClusterIds.length;

  if (!total) {
    return 'fleet.dashboard.details.summary.none';
  }

  if (!props.value.needsAttention) {
    return 'fleet.dashboard.details.summary.ready';
  }

  if (!notReady.value.length) {
    return 'fleet.dashboard.details.summary.attention';
  }

  return groups.value.length ? 'fleet.dashboard.details.summary.notReadyInGroups' : 'fleet.dashboard.details.summary.notReady';
});

const groupLinks = computed(() => groups.value.map((g) => ({
  id:   g.id,
  name: g.metadata.name,
  to:   {
    name:   'c-cluster-product-resource-namespace-id',
    params: {
      cluster: route.params.cluster as string, product: 'fleet', resource: FLEET.CLUSTER_GROUP, namespace: g.metadata.namespace, id: g.metadata.name
    }
  },
})));

async function readClusters() {
  const byNamespace: Record<string, string[]> = {};

  props.value.targetClusterIds.forEach((id) => {
    const at = id.indexOf('/');
    const namespace = id.substring(0, at);

    byNamespace[namespace] = byNamespace[namespace] || [];
    byNamespace[namespace].push(id.substring(at + 1));
  });

  const requests: Promise<{ data?: { id: string, metadata: { name: string } }[] }>[] = [];

  Object.entries(byNamespace).forEach(([namespace, names]) => {
    for (let i = 0; i < names.length; i += NAMES_PER_REQUEST) {
      const pagination = new FilterArgs({
        filters:              PaginationParamFilter.createMultipleFields(names.slice(i, i + NAMES_PER_REQUEST).map((value) => new PaginationFilterField({ field: 'metadata.name', value }))),
        projectsOrNamespaces: [new PaginationParamProjectOrNamespace({ projectOrNamespace: [namespace] })],
      });

      requests.push(store.dispatch('management/findPage', { type: FLEET.CLUSTER, opt: { transient: true, pagination } }));
    }
  });

  const results = await Promise.allSettled(requests);

  clusters.value = results.flatMap((r) => (r.status === 'fulfilled' ? r.value?.data || [] : []));
}

async function readBundleDeployments() {
  const nameLabel = props.value.type === FLEET.HELM_OP ? FLEET_LABELS.HELM_NAME : FLEET_LABELS.REPO_NAME;
  const pagination = new FilterArgs({
    filters: [
      PaginationParamFilter.createSingleField({ field: `metadata.labels[${ FLEET_LABELS.BUNDLE_NAMESPACE }]`, value: workspace.value }),
      PaginationParamFilter.createSingleField({ field: `metadata.labels[${ nameLabel }]`, value: props.value.metadata.name }),
    ]
  });

  try {
    const res = await store.dispatch('management/findPage', { type: FLEET.BUNDLE_DEPLOYMENT, opt: { transient: true, pagination } });

    bundleDeployments.value = res?.data || [];
  } catch (e) {
    // Users who can't read them get the states the resource counts give
    bundleDeployments.value = [];
  }
}

function editConfig() {
  emit('close');
  props.value.goToEdit();
}

onMounted(async() => {
  const reads: Promise<void>[] = [];

  if (clusterSchema.value && props.value.targetClusterIds.length) {
    reads.push(readClusters());
  }

  if (store.getters['management/schemaFor'](FLEET.BUNDLE_DEPLOYMENT)) {
    reads.push(readBundleDeployments());
  }

  await Promise.allSettled(reads);
  loading.value = false;
});
</script>

<template>
  <RcDrawer @close="emit('close')">
    <template #header>
      <RcDrawerHeader :title="value.id">
        <StateDot
          :color="value.dashboardColor"
          class="mmr-3"
        />
        <router-link
          class="label"
          :to="detailLocation"
          data-testid="fleet-dashboard-details-link"
        >
          {{ value.id }}
        </router-link>
        <span class="kind">&nbsp;-&nbsp;{{ value.kind }}</span>
      </RcDrawerHeader>
    </template>
    <Tabbed
      data-testid="fleet-dashboard-details"
      :default-tab="tab"
      :resource="value"
      :use-hash="false"
      :remove-borders="true"
    >
      <Tab
        :label="t('fleet.dashboard.details.clusters')"
        name="clusters"
        :weight="3"
      >
        <RcDrawerCard>
          <div
            class="summary"
            data-testid="fleet-dashboard-details-summary"
          >
            <BadgeState
              :color="value.stateBackground"
              :label="value.stateDisplay"
            />
            <RichTranslation
              :k="summaryKey"
              :args="{ count: notReady.length, total: value.targetClusterIds.length }"
            >
              <template #groups>
                <template
                  v-for="(group, i) in groupLinks"
                  :key="group.id"
                >
                  <router-link :to="group.to">
                    {{ group.name }}
                  </router-link><span v-if="i < groupLinks.length - 1">, </span>
                </template>
              </template>
            </RichTranslation>
          </div>
          <Loading
            v-if="loading"
            mode="relative"
          />
          <FleetClusters
            v-else-if="value.targetClusterIds.length"
            :table-view-tabs="false"
            :schema="clusterSchema"
            :rows="rows"
            :app-bundle-states="clusterStates"
            :table-actions="false"
            :row-actions="false"
            :search="true"
            :ignore-filter="true"
            paging-label="sortableTable.paging.resource"
            data-testid="fleet-dashboard-details-clusters"
          />
        </RcDrawerCard>
      </Tab>
      <Tab
        :label="t('fleet.dashboard.details.resources')"
        name="resources"
        :weight="2"
      >
        <RcDrawerCard>
          <Loading
            v-if="loading"
            mode="relative"
          />
          <FleetResources
            v-else
            :table-views="true"
            :table-view-tabs="false"
            :rows="resources"
            :search="true"
          />
        </RcDrawerCard>
      </Tab>
      <Tab
        :label="t('fleet.dashboard.details.source')"
        name="source"
        :weight="1"
      >
        <RcDrawerCard>
          <FleetApplicationSource
            v-if="value.source.value"
            :row="value"
          />
          <div
            v-else
            class="text-muted"
          >
            &mdash;
          </div>
        </RcDrawerCard>
      </Tab>
    </Tabbed>
    <template
      v-if="value.canUpdate"
      #footer
    >
      <div class="footer">
        <RcButton
          variant="secondary"
          data-testid="fleet-dashboard-details-edit"
          @click="editConfig"
        >
          {{ t('fleet.dashboard.details.editConfig') }}
        </RcButton>
      </div>
    </template>
  </RcDrawer>
</template>

<style lang="scss" scoped>
.kind {
  font-weight: normal;
}

.summary {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 16px;
}

.footer {
  display: flex;
  justify-content: flex-end;
  width: 100%;
}
</style>
