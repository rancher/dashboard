<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useStore } from 'vuex';
import { LabeledInput } from '@components/Form/LabeledInput';
import { RcButton } from '@components/RcButton';
import ButtonGroup from '@shell/components/ButtonGroup.vue';
import LabeledSelect from '@shell/components/form/LabeledSelect.vue';
import { useI18n } from '@shell/composables/useI18n';
import {
  buildVaiSort, COLLECTION_MODE, CollectionMode, parseVaiSort, queryParams, VaiSort, withParams
} from './collection-query';

const props = defineProps<{
  mode: CollectionMode,
  /** The API url the page requested */
  apiUrl: string,
  /** The collection response: norman's `sort` links */
  response?: any,
}>();

const emit = defineEmits<{
  /** The API url (or norman link) to go to */
  navigate: [url: string],
}>();

const { t } = useI18n(useStore());

const norman = computed(() => props.mode === COLLECTION_MODE.NORMAN);

const directions = [
  { label: t('internalApiUi.collection.sort.ascending', {}, true), value: true },
  { label: t('internalApiUi.collection.sort.descending', {}, true), value: false },
];

// norman: what it sorts by, and the link to sort by each field or reverse the order
const normanSort = computed(() => props.response?.sort);
const normanFields = computed(() => Object.keys(normanSort.value?.links || {}).sort());

const rows = ref<VaiSort[]>([]);

watch(() => props.apiUrl, () => {
  rows.value = parseVaiSort(queryParams(props.apiUrl).find(([key]) => key === 'sort')?.[1]);
}, { immediate: true });

function sortBy(field: string) {
  const link = normanSort.value?.links?.[field];

  if (link) {
    emit('navigate', link);
  }
}

// A new sort starts again from the first page
function apply() {
  emit('navigate', withParams(props.apiUrl, { sort: buildVaiSort(rows.value), page: undefined }));
}
</script>

<template>
  <div
    class="collection-sort"
    data-testid="api-ui-sort"
  >
    <h3>{{ t('internalApiUi.collection.sort.title', {}, true) }}</h3>
    <div
      v-if="norman"
      class="row"
    >
      <LabeledSelect
        class="field"
        :label="t('internalApiUi.collection.filter.field', {}, true)"
        :value="normanSort?.name"
        :options="normanFields"
        data-testid="api-ui-sort-field"
        @update:value="sortBy"
      />
      <ButtonGroup
        v-if="normanSort?.reverse"
        :value="normanSort.order !== 'desc'"
        :options="directions"
        size="small"
        data-testid="api-ui-sort-order"
        @update:value="(ascending) => ascending !== (normanSort.order !== 'desc') && emit('navigate', normanSort.reverse)"
      />
    </div>
    <template v-else>
      <div
        v-for="(row, i) in rows"
        :key="i"
        class="row"
        data-testid="api-ui-sort-row"
      >
        <LabeledInput
          v-model:value="row.field"
          class="field"
          :label="t('internalApiUi.collection.filter.path', {}, true)"
          placeholder="metadata.name"
        />
        <ButtonGroup
          v-model:value="row.ascending"
          :options="directions"
          size="small"
        />
        <RcButton
          variant="tertiary"
          size="small"
          @click="rows.splice(i, 1)"
        >
          {{ t('internalApiUi.collection.filter.remove', {}, true) }}
        </RcButton>
      </div>
      <div class="actions">
        <RcButton
          variant="secondary"
          size="small"
          data-testid="api-ui-sort-add"
          @click="rows.push({ field: '', ascending: true })"
        >
          {{ t('internalApiUi.collection.sort.add', {}, true) }}
        </RcButton>
        <RcButton
          variant="primary"
          size="small"
          data-testid="api-ui-sort-apply"
          @click="apply"
        >
          {{ t('internalApiUi.collection.apply', {}, true) }}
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

  h3 {
    margin: 0;
  }

  .row {
    display: flex;
    align-items: center;
    gap: var(--gap);
  }

  .field {
    flex: 1;
  }

  .actions {
    display: flex;
    gap: var(--gap);
  }
}
</style>
