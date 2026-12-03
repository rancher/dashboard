<script setup lang="ts">
import { useStore } from 'vuex';
import { Banner } from '@components/Banner';
import { useI18n } from '@shell/composables/useI18n';
import { COLLECTION_MODE, CollectionMode } from './collection-query';
import CollectionFilter from './CollectionFilter.vue';
import CollectionPaging from './CollectionPaging.vue';
import CollectionSort from './CollectionSort.vue';

defineProps<{
  mode: CollectionMode,
  /** The collection response. None when the request failed: there's nothing to page */
  response?: any,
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
    <CollectionFilter
      :mode="mode"
      :api-url="apiUrl"
      :collection-filters="collectionFilters"
      @navigate="(url) => emit('navigate', url)"
    />
    <CollectionSort
      v-if="mode !== COLLECTION_MODE.NORMAN || response?.sort"
      :mode="mode"
      :api-url="apiUrl"
      :response="response"
      @navigate="(url) => emit('navigate', url)"
    />
    <CollectionPaging
      v-if="response"
      :mode="mode"
      :response="response"
      :api-url="apiUrl"
      :page-size-options="pageSizeOptions"
      @navigate="(url) => emit('navigate', url)"
    />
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
}
</style>
