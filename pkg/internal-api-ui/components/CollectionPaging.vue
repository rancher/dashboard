<script setup lang="ts">
import { computed } from 'vue';
import { useStore } from 'vuex';
import { RcButton } from '@components/RcButton';
import LabeledSelect from '@shell/components/form/LabeledSelect.vue';
import { useI18n } from '@shell/composables/useI18n';
import {
  COLLECTION_MODE, CollectionMode, PAGE_SIZE_PARAM, queryParams, withParams
} from './collection-query';

const props = defineProps<{
  mode: CollectionMode,
  /** The collection response */
  response: any,
  /** The API url the page requested */
  apiUrl: string,
  /** The page sizes to offer */
  pageSizeOptions: number[],
}>();

const emit = defineEmits<{
  /** The API url (or norman link) to go to */
  navigate: [url: string],
}>();

const { t } = useI18n(useStore());

const norman = computed(() => props.mode === COLLECTION_MODE.NORMAN);

const param = (name: string) => queryParams(props.apiUrl).find(([key]) => key === name)?.[1];

const pageSize = computed<number | undefined>(() => {
  const fromUrl = parseInt(param(PAGE_SIZE_PARAM[props.mode]) || '', 10);

  return fromUrl > 0 ? fromUrl : props.response?.pagination?.limit;
});

const page = computed(() => Math.max(1, parseInt(param('page') || '', 10) || 1));

// vai leaves `count` out when it's 0
const count = computed<number>(() => props.response?.count ?? 0);

const pages = computed(() => (pageSize.value ? Math.max(1, Math.ceil(count.value / pageSize.value)) : 1));

const toPage = (to: number) => withParams(props.apiUrl, { page: to });

/**
 * norman links to its pages (`previous`, which the old api-ui read as `prev`). vai's are built from `page` and `count`
 */
const buttons = computed<{ id: string, icon: 'chevron-beginning' | 'chevron-left' | 'chevron-right' | 'chevron-end', url?: string }[]>(() => {
  if (norman.value) {
    const {
      previous, next, last, first
    } = props.response?.pagination || {};

    // norman always gives first and last: they're only somewhere else when there's a page before or after
    return [
      {
        id: 'first', icon: 'chevron-beginning', url: previous ? first : undefined
      },
      {
        id: 'prev', icon: 'chevron-left', url: previous
      },
      {
        id: 'next', icon: 'chevron-right', url: next
      },
      {
        id: 'last', icon: 'chevron-end', url: next ? last : undefined
      },
    ];
  }

  const before = page.value > 1;
  const after = page.value < pages.value;

  return [
    {
      id: 'first', icon: 'chevron-beginning', url: before ? toPage(1) : undefined
    },
    {
      id: 'prev', icon: 'chevron-left', url: before ? toPage(page.value - 1) : undefined
    },
    {
      id: 'next', icon: 'chevron-right', url: after ? toPage(page.value + 1) : undefined
    },
    {
      id: 'last', icon: 'chevron-end', url: after ? toPage(pages.value) : undefined
    },
  ];
});

const summary = computed(() => {
  if (norman.value) {
    const total = props.response?.pagination?.total;

    return total === undefined ? '' : t('internalApiUi.collection.total', { total }, true);
  }

  return t('internalApiUi.collection.page', {
    page: page.value, pages: pages.value, count: count.value
  }, true);
});

const sizeOptions = computed(() => [...new Set([...props.pageSizeOptions, ...(pageSize.value ? [pageSize.value] : [])])]
  .sort((a, b) => a - b)
  .map((size) => ({ label: String(size), value: size })));

// A new page size starts again from the first page
function setPageSize(size: number) {
  emit('navigate', withParams(props.apiUrl, { [PAGE_SIZE_PARAM[props.mode]]: size, [norman.value ? 'marker' : 'page']: undefined }));
}
</script>

<template>
  <div
    class="collection-paging"
    data-testid="api-ui-paging"
  >
    <div class="buttons">
      <RcButton
        v-for="button in buttons"
        :key="button.id"
        variant="multiAction"
        size="small"
        :left-icon="button.icon"
        :disabled="!button.url"
        :aria-label="t(`sortableTable.ariaLabel.${ button.id }PageBtn`)"
        :data-testid="`api-ui-paging-${ button.id }`"
        @click="button.url && emit('navigate', button.url)"
      />
      <span
        class="summary"
        data-testid="api-ui-paging-summary"
      >{{ summary }}</span>
    </div>
    <LabeledSelect
      class="page-size"
      :label="t('internalApiUi.collection.pageSize', {}, true)"
      :value="pageSize"
      :options="sizeOptions"
      data-testid="api-ui-page-size"
      @update:value="setPageSize"
    />
  </div>
</template>

<style lang="scss" scoped>
.collection-paging {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--gap-md);

  .buttons {
    display: flex;
    align-items: center;
    gap: var(--gap);
  }

  .page-size {
    width: 160px;
  }
}
</style>
