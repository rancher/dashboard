<script setup lang="ts">
import { ref } from 'vue';
import { useStore } from 'vuex';
import { Banner } from '@components/Banner';
import { RcButton } from '@components/RcButton';
import { useI18n } from '@shell/composables/useI18n';
import { COLLECTION_MODE, CollectionMode, withParams } from '../utils/collection-query';
import { ApiBody } from '../types/api-request';
import CollectionFilter from './CollectionFilter.vue';
import CollectionPaging from './CollectionPaging.vue';
import CollectionSort from './CollectionSort.vue';

const props = defineProps<{
  mode: CollectionMode,
  /** The collection response. None when the request failed: there's nothing to page */
  response?: ApiBody,
  /** The API url the page requested */
  apiUrl: string,
  /** The page sizes to offer */
  pageSizeOptions: number[],
  /** norman: the type schema's `collectionFilters` */
  collectionFilters?: Record<string, { modifiers?: string[] }>,
}>();

const emit = defineEmits<{
  /** The API url (or norman link) to go to */
  navigate: [url: string],
}>();

const { t } = useI18n(useStore());

const filter = ref<InstanceType<typeof CollectionFilter>>();
const sort = ref<InstanceType<typeof CollectionSort>>();

// The filter and sort rows as they're set now, in one request
function apply() {
  emit('navigate', withParams(props.apiUrl, { ...filter.value?.changes(), ...sort.value?.changes() }));
}
</script>

<template>
  <Banner
    v-if="mode === COLLECTION_MODE.STEVE_NO_VAI"
    color="info"
    class="m-0"
    data-testid="api-ui-collection-unavailable"
  >
    {{ t('internalApiUi.collection.unavailable', {}, true) }}
  </Banner>
  <div
    v-else
    class="collection-controls"
    data-testid="api-ui-collection-controls"
  >
    <CollectionPaging
      v-if="response"
      :mode="mode"
      :response="response"
      :api-url="apiUrl"
      :page-size-options="pageSizeOptions"
      @navigate="(url) => emit('navigate', url)"
    />
    <CollectionFilter
      ref="filter"
      :mode="mode"
      :api-url="apiUrl"
      :collection-filters="collectionFilters"
    />
    <CollectionSort
      v-if="mode !== COLLECTION_MODE.NORMAN || response?.sort"
      ref="sort"
      :mode="mode"
      :api-url="apiUrl"
      :response="response"
      @navigate="(url) => emit('navigate', url)"
    />
    <RcButton
      variant="primary"
      size="medium"
      class="apply"
      data-testid="api-ui-collection-apply"
      @click="apply"
    >
      {{ t('internalApiUi.collection.apply', {}, true) }}
    </RcButton>
  </div>
</template>

<style lang="scss" scoped>
.collection-controls {
  display: flex;
  flex-direction: column;
  gap: var(--gap-md);
  padding: var(--gap-md);
  border: 1px solid var(--border);
  border-radius: var(--border-radius);

  .apply {
    align-self: flex-end;
  }
}
</style>
