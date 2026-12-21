<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useStore } from 'vuex';
import { LabeledInput } from '@components/Form/LabeledInput';
import { RcButton } from '@components/RcButton';
import { RcIconTooltip } from '@components/RcIconTooltip';
import LabeledSelect from '@shell/components/form/LabeledSelect.vue';
import { useI18n } from '@shell/composables/useI18n';
import {
  buildVaiFilter, COLLECTION_MODE, CollectionMode, normanFilterParam, normanFilters, normanFilterValues, parseVaiFilter, queryParams, VAI_OPERATOR_NAMES, VAI_OPERATORS
} from '../utils/collection-query';

const props = defineProps<{
  mode: CollectionMode,
  /** The API url the page requested */
  apiUrl: string,
  /** norman: the type schema's `collectionFilters` */
  collectionFilters?: Record<string, { modifiers?: string[] }>,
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

// What a vai operator does, for its option and its tooltip. norman's modifiers (`eq`, `prefix`, ...) say it themselves
const meaning = (operator: string) => (norman.value ? undefined : t(`internalApiUi.collection.filter.operator.${ VAI_OPERATOR_NAMES[operator as keyof typeof VAI_OPERATOR_NAMES] }`, {}, true));

const operatorOptions = (row: Row) => {
  // Objects, not plain strings: LabeledSelect only closes on picking the chosen option again when the option has a
  // `value`. Left open, the next click elsewhere just closes it and the focus goes back to the select
  if (norman.value) {
    return (props.collectionFilters?.[row.field]?.modifiers || ['eq']).map((modifier) => ({ label: modifier, value: modifier }));
  }

  return VAI_OPERATORS.map((operator) => ({ label: `${ operator }  ${ meaning(operator) }`, value: operator }));
};

const hasValue = (row: Row) => norman.value || !['exists', '!exists'].includes(row.operator);

function add() {
  rows.value.push({
    field: '', operator: norman.value ? 'eq' : '=', value: ''
  });
}

/**
 * The url params these rows set (a new filter starts again from the first page)
 */
function changes(): Record<string, string[] | undefined> {
  const complete = rows.value.filter((row) => row.field.trim());

  if (!norman.value) {
    return {
      filter: [...kept.value, ...complete.map((row) => buildVaiFilter({
        field: row.field.trim(), operator: VAI_OPERATORS.find((operator) => operator === row.operator) || '=', value: row.value
      }))],
      page: undefined,
    };
  }

  const params: Record<string, string[] | undefined> = Object.fromEntries(normanFilters(props.apiUrl, props.collectionFilters).map(({ param }) => [param, undefined]));

  complete.forEach((row) => {
    const filter = {
      field: row.field, modifier: row.operator, value: row.value
    };
    const param = normanFilterParam(filter);

    params[param] = [...(params[param] || []), ...normanFilterValues(filter)];
  });

  return { ...params, marker: undefined };
}

defineExpose({ changes });
</script>

<template>
  <div
    class="collection-filter"
    data-testid="api-ui-filter"
  >
    <h4>
      {{ t('internalApiUi.collection.filter.title', {}, true) }}
      <RcIconTooltip
        v-if="!norman"
        :content="t('internalApiUi.collection.filter.vaiFields', {}, true)"
        data-testid="api-ui-filter-tooltip"
      />
    </h4>
    <div
      v-for="(param, i) in kept"
      :key="`kept-${ i }`"
      class="line"
      data-testid="api-ui-filter-kept"
    >
      <code class="grow">filter={{ param }}</code>
      <RcButton
        variant="multiAction"
        size="small"
        left-icon="close"
        :aria-label="t('internalApiUi.collection.filter.remove', {}, true)"
        @click="kept.splice(i, 1)"
      />
    </div>
    <div
      v-for="(row, i) in rows"
      :key="i"
      class="filter-row"
      data-testid="api-ui-filter-row"
    >
      <LabeledSelect
        v-if="norman"
        v-model:value="row.field"
        :options="fieldOptions"
        :placeholder="t('internalApiUi.collection.filter.field', {}, true)"
        :aria-label="t('internalApiUi.collection.filter.field', {}, true)"
        @update:value="row.operator = 'eq'"
      />
      <LabeledInput
        v-else
        v-model:value="row.field"
        placeholder="metadata.name"
        :aria-label="t('internalApiUi.collection.filter.path', {}, true)"
      />
      <div class="line">
        <LabeledSelect
          v-model:value="row.operator"
          class="operator"
          :title="meaning(row.operator)"
          :options="operatorOptions(row)"
          :aria-label="t('internalApiUi.collection.filter.operator.label', {}, true)"
          data-testid="api-ui-filter-operator"
        >
          <!-- Just the symbol once chosen: its meaning is the tooltip -->
          <template #selected-option="option">
            {{ option.value ?? option.label }}
          </template>
        </LabeledSelect>
        <LabeledInput
          v-if="hasValue(row)"
          v-model:value="row.value"
          class="grow"
          :placeholder="['in', 'notin'].includes(row.operator) ? 'a,b' : t('internalApiUi.collection.filter.value', {}, true)"
          :aria-label="t('internalApiUi.collection.filter.value', {}, true)"
        />
        <span
          v-else
          class="grow"
        />
        <RcButton
          variant="multiAction"
          size="small"
          left-icon="close"
          :aria-label="t('internalApiUi.collection.filter.remove', {}, true)"
          data-testid="api-ui-filter-remove"
          @click="rows.splice(i, 1)"
        />
      </div>
    </div>
    <div>
      <RcButton
        variant="link"
        size="small"
        left-icon="plus"
        data-testid="api-ui-filter-add"
        @click="add"
      >
        {{ t('internalApiUi.collection.filter.add', {}, true) }}
      </RcButton>
    </div>
  </div>
</template>

<style lang="scss" scoped>
.collection-filter {
  display: flex;
  flex-direction: column;
  gap: var(--gap);

  h4 {
    margin: 0;
  }

  .filter-row {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .line {
    display: flex;
    align-items: center;
    gap: var(--gap);
  }

  .operator {
    width: 80px;
    flex: none;
  }

  .grow {
    flex: 1;
    min-width: 0;
  }
}
</style>
