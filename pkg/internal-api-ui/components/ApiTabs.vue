<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useStore } from 'vuex';
import { RcButton } from '@components/RcButton';
import { RcTabStrip, type RcTabStripApi, type RcTabStripTab } from '@components/RcTabStrip';
import { useI18n } from '@shell/composables/useI18n';
import { ApiTab, useApiTabs } from '../composables/useApiTabs';
import { apiUrlOf } from '../utils/api-url';
import ApiUi from './ApiUi.vue';

const route = useRoute();
const router = useRouter();
const { t } = useI18n(useStore());

const {
  tabs, active, urlOf, titleOf, add, select, close, closeAll, reorder, navigate, replace, setTitle, canGoBack, canGoForward, back, forward
} = useApiTabs();

const strip = ref<RcTabStripApi>();

const label = (tab: ApiTab) => titleOf(tab) || urlOf(tab) || t('internalApiUi.intro.title', {}, true);

const stripTabs = computed<RcTabStripTab[]>(() => tabs.value.map((tab) => ({
  id: tab.id, label: label(tab), title: label(tab), testid: 'api-ui-tab'
})));

// The page's `api` query param (the first, if it's repeated)
const queryUrl = () => {
  const api = route.query.api;

  return (Array.isArray(api) ? api[0] : api) || '';
};

// A url arriving in the page's own url (View in API, a shared link) opens a tab for it, unless it's the active tab's
// own: a reload, or the page keeping the url in step below. One the page can't show isn't requested, and is replaced
// by the active tab's
watch(() => route.query.api, () => {
  const url = queryUrl();

  if (!url || url === urlOf(active.value)) {
    return;
  }

  if (apiUrlOf(url)) {
    add(url);
  } else {
    router.replace({ query: urlOf(active.value) ? { api: urlOf(active.value) } : {} });
  }
}, { immediate: true });

// The page's url follows the active tab, without adding to the browser's history (each tab has its own)
watch(() => urlOf(active.value), (url) => {
  if (url !== queryUrl()) {
    router.replace({ query: url ? { api: url } : {} });
  }
}, { immediate: true });

// The new tab is focused and brought into view: it opens after the active one, which may be off screen
function addTab() {
  add();
  strip.value?.focusTab(active.value.id);
}

// The close button goes with its tab, so focus moves to the tab that's active now rather than dropping to the page
function closeTab(id: string) {
  close(id);
  strip.value?.focusTab(active.value.id);
}
</script>

<template>
  <div
    class="api-tabs"
    data-testid="api-ui-tabs"
  >
    <RcTabStrip
      ref="strip"
      :tabs="stripTabs"
      :active-id="active.id"
      :aria-label="t('internalApiUi.tabs.label', {}, true)"
      reorderable
      :add-label="t('internalApiUi.tabs.new', {}, true)"
      add-testid="api-ui-tab-new"
      @select="select"
      @add="addTab"
      @reorder="reorder"
      @close-key="closeTab"
    >
      <!-- Out of the tab sequence: Delete on the tab closes it -->
      <template #tab-trailing="{ tab }">
        <button
          type="button"
          class="view-tab-caret"
          tabindex="-1"
          :aria-label="t('internalApiUi.tabs.close', { name: tab.label }, true)"
          data-testid="api-ui-tab-close"
          @click="closeTab(tab.id)"
        >
          <i
            class="icon icon-close"
            aria-hidden="true"
          />
        </button>
      </template>
      <template #row-end>
        <RcButton
          variant="tertiary"
          size="small"
          data-testid="api-ui-tabs-close-all"
          @click="closeAll"
        >
          {{ t('internalApiUi.tabs.closeAll', {}, true) }}
        </RcButton>
      </template>
    </RcTabStrip>

    <ApiUi
      :key="active.id"
      :url="urlOf(active)"
      :can-go-back="canGoBack"
      :can-go-forward="canGoForward"
      @navigate="navigate"
      @back="back"
      @forward="forward"
      @replace="replace"
      @open="(url) => add(url, false)"
      @title="setTitle"
    />
  </div>
</template>

<style lang="scss" scoped>
@import '@components/RcTabStrip/_rc-tab-strip.scss';

// Each tab's close button
@include rc-tab-strip-action('.view-tab-caret');

.api-tabs {
  display: flex;
  flex-direction: column;
  gap: var(--gap-md);
  // The window's height below the header (and the layout's 20px above the page), so the view's response scrolls
  // inside it rather than the page growing. The plain layout gives its pages no space below them
  box-sizing: border-box;
  height: calc(100vh - var(--header-height) - 20px);
  padding-bottom: 20px;

  // Too narrow for the sidebar beside the response: the page grows and scrolls instead
  @media (max-width: 1000px) {
    height: auto;
    padding-bottom: 40px;
  }
}
</style>
