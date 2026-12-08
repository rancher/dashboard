<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useStore } from 'vuex';
import { LabeledInput } from '@components/Form/LabeledInput';
import { RcButton } from '@components/RcButton';
import { RcIconTooltip } from '@components/RcIconTooltip';
import LabeledSelect from '@shell/components/form/LabeledSelect.vue';
import { useI18n } from '@shell/composables/useI18n';
import {
  buildVaiSort, COLLECTION_MODE, CollectionMode, parseVaiSort, queryParams, VaiSort
} from '../utils/collection-query';
import { ApiBody } from '../types/api-request';

const props = defineProps<{
  mode: CollectionMode,
  /** The API url the page requested */
  apiUrl: string,
  /** The collection response: norman's `sort` links */
  response?: ApiBody,
}>();

const emit = defineEmits<{
  /** The norman link to go to */
  navigate: [url: string],
}>();

const { t } = useI18n(useStore());

const norman = computed(() => props.mode === COLLECTION_MODE.NORMAN);

// norman: what it sorts by, and the link to sort by each field or reverse the order. They're followed straight away
const normanSort = computed(() => props.response?.sort);
const normanFields = computed(() => Object.keys(normanSort.value?.links || {}).sort());
const normanAscending = computed(() => normanSort.value?.order !== 'desc');

const rows = ref<VaiSort[]>([]);

watch(() => props.apiUrl, () => {
  rows.value = parseVaiSort(queryParams(props.apiUrl).find(([key]) => key === 'sort')?.[1]);
}, { immediate: true });

const direction = (ascending: boolean) => t(`internalApiUi.collection.sort.${ ascending ? 'ascending' : 'descending' }`, {}, true);

function sortBy(field: string) {
  const link = normanSort.value?.links?.[field];

  if (link) {
    emit('navigate', link);
  }
}

/**
 * The url params these rows set (a new sort starts again from the first page). norman's sort isn't applied this way
 */
function changes(): Record<string, string | undefined> {
  return norman.value ? {} : { sort: buildVaiSort(rows.value), page: undefined };
}

defineExpose({ changes });
</script>

<template>
  <div
    class="collection-sort"
    data-testid="api-ui-sort"
  >
    <h4>
      {{ t('internalApiUi.collection.sort.title', {}, true) }}
      <RcIconTooltip
        v-if="!norman"
        :content="t('internalApiUi.collection.sort.vaiFields', {}, true)"
        data-testid="api-ui-sort-tooltip"
      />
    </h4>
    <div
      v-if="norman"
      class="line"
    >
      <LabeledSelect
        class="grow"
        :value="normanSort?.name"
        :options="normanFields"
        :placeholder="t('internalApiUi.collection.filter.field', {}, true)"
        :aria-label="t('internalApiUi.collection.filter.field', {}, true)"
        data-testid="api-ui-sort-field"
        @update:value="sortBy"
      />
      <RcButton
        v-if="normanSort?.reverse"
        variant="multiAction"
        size="small"
        :left-icon="normanAscending ? 'sort-up' : 'sort-down'"
        :aria-label="direction(normanAscending)"
        :title="direction(normanAscending)"
        data-testid="api-ui-sort-order"
        @click="emit('navigate', normanSort.reverse)"
      />
    </div>
    <template v-else>
      <div
        v-for="(row, i) in rows"
        :key="i"
        class="line"
        data-testid="api-ui-sort-row"
      >
        <LabeledInput
          v-model:value="row.field"
          class="grow"
          placeholder="metadata.name"
          :aria-label="t('internalApiUi.collection.filter.path', {}, true)"
        />
        <RcButton
          variant="multiAction"
          size="small"
          :left-icon="row.ascending ? 'sort-up' : 'sort-down'"
          :aria-label="direction(row.ascending)"
          :title="direction(row.ascending)"
          data-testid="api-ui-sort-direction"
          @click="row.ascending = !row.ascending"
        />
        <RcButton
          variant="multiAction"
          size="small"
          left-icon="close"
          :aria-label="t('internalApiUi.collection.filter.remove', {}, true)"
          data-testid="api-ui-sort-remove"
          @click="rows.splice(i, 1)"
        />
      </div>
      <div>
        <RcButton
          variant="link"
          size="small"
          left-icon="plus"
          data-testid="api-ui-sort-add"
          @click="rows.push({ field: '', ascending: true })"
        >
          {{ t('internalApiUi.collection.sort.add', {}, true) }}
        </RcButton>
      </div>
    </template>
  </div>
</template>

<style lang="scss" scoped>
.collection-sort {
  display: flex;
  flex-direction: column;
  gap: var(--gap);

  h4 {
    margin: 0;
  }

  .line {
    display: flex;
    align-items: center;
    gap: var(--gap);
  }

  .grow {
    flex: 1;
    min-width: 0;
  }
}
</style>
