<script setup lang="ts">
import { computed } from 'vue';
import { useStore } from 'vuex';
import ResourceLabeledSelect from '@shell/components/form/ResourceLabeledSelect.vue';
import { LOCAL_CLUSTER, MANAGEMENT } from '@shell/config/types';
import { useI18n } from '@shell/composables/useI18n';
import { STORE } from '@shell/store/store-types';
import { PaginationParamFilter } from '@shell/types/store/pagination.types';
import { ResourceLabeledSelectPaginateSettings, ResourceLabeledSelectSettings } from '@shell/types/components/resourceLabeledSelect';
import { apiRootOf } from '../utils/api-url';
import { PAGINATION_CONTEXT } from '../config/pagination';

const props = defineProps<{
  /** A steve api url, local's (`/v1/...`) or another cluster's (`/k8s/clusters/<id>/v1/...`) */
  url: string,
}>();

const emit = defineEmits<{
  /** The same path and query in the chosen cluster's steve api */
  go: [url: string],
}>();

const { t } = useI18n(useStore());

const root = computed(() => apiRootOf(props.url) || '');
const cluster = computed(() => (root.value === '/v1' ? LOCAL_CLUSTER : root.value.match(/^\/k8s\/clusters\/([^/]+)\/v1$/)?.[1]));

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
    :value="cluster"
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
