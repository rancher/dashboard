<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useStore } from 'vuex';
import ResourceLabeledSelect from '@shell/components/form/ResourceLabeledSelect.vue';
import { LOCAL_CLUSTER, MANAGEMENT } from '@shell/config/types';
import { useI18n } from '@shell/composables/useI18n';
import { STORE } from '@shell/store/store-types';
import { PaginationParamFilter } from '@shell/types/store/pagination.types';
import { ResourceLabeledSelectPaginateSettings, ResourceLabeledSelectSettings } from '@shell/types/components/resourceLabeledSelect';
import { apiRootOf, clusterOfRoot } from '../utils/api-url';
import { PAGINATION_CONTEXT } from '../config/pagination';

const props = defineProps<{
  /** A steve api url, local's (`/v1/...`) or another cluster's (`/k8s/clusters/<id>/v1/...`) */
  url: string,
}>();

const emit = defineEmits<{
  /** The same path and query in the chosen cluster's steve api */
  go: [url: string],
}>();

const store = useStore();
const { t } = useI18n(store);

const root = computed(() => apiRootOf(props.url) || '');
const cluster = computed(() => clusterOfRoot(root.value));

/**
 * Whether the user can see the url's cluster: false shows no value, as the select would offer it no option for
 * it (e.g. User Base, which sees no clusters). Asked once per cluster, outside the store's cluster cache
 */
const visible = ref<boolean>();

watch(cluster, async(id) => {
  visible.value = undefined;
  if (!id) {
    return;
  }

  let seen = true;

  try {
    await store.dispatch(`${ STORE.MANAGEMENT }/find`, {
      type: MANAGEMENT.CLUSTER, id, opt: { transient: true, watch: false }
    });
  } catch (e: any) {
    // Only an answer that the user can't see it hides it. Anything else (a dropped connection, a 5xx) keeps the value
    if (e?._status === 403 || e?._status === 404) {
      seen = false;
    } else {
      console.error(`internal-api-ui: couldn't check cluster ${ id }`, e); // eslint-disable-line no-console
    }
  }

  if (cluster.value === id) {
    visible.value = seen;
  }
}, { immediate: true });

// Every cluster, as an api browser can reach any of them: none hidden for being local or harvester
const allSettings: ResourceLabeledSelectSettings = { updateResources: (clusters) => clusters.map((c) => ({ value: c.id, label: c.nameDisplay })) };

const paginatedSettings: ResourceLabeledSelectPaginateSettings = {
  // Runs over the accumulated pages, some already mapped. Paginated results are raw JSON, not models
  updateResources: (clusters) => clusters.map((c) => (c.value !== undefined ? c : { value: c.id, label: c.spec?.displayName || c.id })),
  requestSettings: (opts) => {
    const { filter } = opts.opts;

    opts.filters = filter ? [PaginationParamFilter.createSingleField({
      field: 'spec.displayName', value: filter, exact: false
    })] : [];
    opts.groupByNamespace = false;
    opts.sort = [{ asc: true, field: 'spec.displayName' }];

    return opts;
  },
};

function choose(id: string) {
  if (!id || id === cluster.value) {
    return;
  }

  const rest = props.url.slice(root.value.length);

  emit('go', `${ id === LOCAL_CLUSTER ? '/v1' : `/k8s/clusters/${ id }/v1` }${ rest }`);
}
</script>

<template>
  <ResourceLabeledSelect
    v-if="cluster"
    class="cluster-switcher"
    :value="visible === false ? null : cluster"
    :resource-type="MANAGEMENT.CLUSTER"
    :in-store="STORE.MANAGEMENT"
    :context="PAGINATION_CONTEXT"
    :all-resources-settings="allSettings"
    :paginated-resource-settings="paginatedSettings"
    :aria-label="t('internalApiUi.urlBar.cluster', {}, true)"
    data-testid="api-ui-cluster"
    @update:value="choose"
  />
</template>

<style lang="scss" scoped>
.cluster-switcher {
  width: 200px;
  flex: none;
}
</style>
