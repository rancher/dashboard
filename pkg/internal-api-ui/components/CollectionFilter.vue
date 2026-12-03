<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useStore } from 'vuex';
import { LabeledInput } from '@components/Form/LabeledInput';
import { RcButton } from '@components/RcButton';
import LabeledSelect from '@shell/components/form/LabeledSelect.vue';
import { useI18n } from '@shell/composables/useI18n';
import {
  buildVaiFilter, COLLECTION_MODE, CollectionMode, normanFilterParam, normanFilters, parseVaiFilter, queryParams, VAI_OPERATOR_NAMES, VAI_OPERATORS, withParams
} from './collection-query';

const props = defineProps<{
  mode: CollectionMode,
  /** The API url the page requested */
  apiUrl: string,
  /** norman: the type schema's `collectionFilters` */
  collectionFilters?: Record<string, { modifiers?: string[] }>,
}>();

const emit = defineEmits<{
  /** The API url to go to */
  navigate: [url: string],
}>();

interface Row {
  field: string,
  operator: string,
  value: string,
}

const { t } = useI18n(useStore());

const norman = computed(() => props.mode === COLLECTION_MODE.NORMAN);

const rows = ref<Row[]>([]);
// vai `filter` params a row can't show (an OR list): kept as they are
const kept = ref<string[]>([]);

// norman's filter fields arrive with the schema, after the url
watch(() => [props.apiUrl, props.collectionFilters], () => {
  if (norman.value) {
    rows.value = normanFilters(props.apiUrl, props.collectionFilters).map(({ field, modifier, value }) => ({
      field, operator: modifier, value
    }));
    kept.value = [];

    return;
  }

  const params = queryParams(props.apiUrl).filter(([key]) => key === 'filter').map(([, value]) => value);

  rows.value = params.map(parseVaiFilter).filter((row): row is NonNullable<typeof row> => !!row);
  kept.value = params.filter((param) => !parseVaiFilter(param));
}, { immediate: true });

const fieldOptions = computed(() => Object.keys(props.collectionFilters || {}).sort());

const operatorOptions = (row: Row) => {
  if (norman.value) {
    return props.collectionFilters?.[row.field]?.modifiers || ['eq'];
  }

  return VAI_OPERATORS.map((operator) => ({ label: t(`internalApiUi.collection.filter.operator.${ VAI_OPERATOR_NAMES[operator] }`, {}, true), value: operator }));
};

const hasValue = (row: Row) => norman.value || !['exists', '!exists'].includes(row.operator);

function add() {
  rows.value.push({
    field: '', operator: norman.value ? 'eq' : '=', value: ''
  });
}

// A new filter starts again from the first page
function apply() {
  const complete = rows.value.filter((row) => row.field.trim());

  if (!norman.value) {
    emit('navigate', withParams(props.apiUrl, {
      filter: [...kept.value, ...complete.map((row) => buildVaiFilter({
        field: row.field.trim(), operator: VAI_OPERATORS.find((operator) => operator === row.operator) || '=', value: row.value
      }))],
      page: undefined,
    }));

    return;
  }

  const changes: Record<string, string[] | undefined> = Object.fromEntries(normanFilters(props.apiUrl, props.collectionFilters).map(({ param }) => [param, undefined]));

  complete.forEach((row) => {
    const param = normanFilterParam({
      field: row.field, modifier: row.operator, value: row.value
    });

    changes[param] = [...(changes[param] || []), row.value];
  });

  emit('navigate', withParams(props.apiUrl, { ...changes, marker: undefined }));
}
</script>

<template>
  <div
    class="collection-filter"
    data-testid="api-ui-filter"
  >
    <h3>{{ t('internalApiUi.collection.filter.title', {}, true) }}</h3>
    <div
      v-for="(param, i) in kept"
      :key="`kept-${ i }`"
      class="kept"
      data-testid="api-ui-filter-kept"
    >
      <code>filter={{ param }}</code>
      <RcButton
        variant="tertiary"
        size="small"
        :aria-label="t('internalApiUi.collection.filter.remove', {}, true)"
        @click="kept.splice(i, 1)"
      >
        {{ t('internalApiUi.collection.filter.remove', {}, true) }}
      </RcButton>
    </div>
    <div
      v-for="(row, i) in rows"
      :key="i"
      class="row"
      data-testid="api-ui-filter-row"
    >
      <LabeledSelect
        v-if="norman"
        v-model:value="row.field"
        class="field"
        :label="t('internalApiUi.collection.filter.field', {}, true)"
        :options="fieldOptions"
        @update:value="row.operator = 'eq'"
      />
      <LabeledInput
        v-else
        v-model:value="row.field"
        class="field"
        :label="t('internalApiUi.collection.filter.path', {}, true)"
        placeholder="metadata.name"
      />
      <LabeledSelect
        v-model:value="row.operator"
        class="operator"
        :label="t('internalApiUi.collection.filter.operator.label', {}, true)"
        :options="operatorOptions(row)"
      />
      <LabeledInput
        v-if="hasValue(row)"
        v-model:value="row.value"
        class="value"
        :label="t('internalApiUi.collection.filter.value', {}, true)"
        :placeholder="['in', 'notin'].includes(row.operator) ? 'a,b' : ''"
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
        data-testid="api-ui-filter-add"
        @click="add"
      >
        {{ t('internalApiUi.collection.filter.add', {}, true) }}
      </RcButton>
      <RcButton
        variant="primary"
        size="small"
        data-testid="api-ui-filter-apply"
        @click="apply"
      >
        {{ t('internalApiUi.collection.apply', {}, true) }}
      </RcButton>
    </div>
  </div>
</template>

<style lang="scss" scoped>
.collection-filter {
  display: flex;
  flex-direction: column;
  gap: var(--gap);

  h3 {
    margin: 0;
  }

  .row, .kept {
    display: flex;
    align-items: center;
    gap: var(--gap);
  }

  .field, .value {
    flex: 1;
  }

  .operator {
    width: 200px;
  }

  .actions {
    display: flex;
    gap: var(--gap);
  }
}
</style>
