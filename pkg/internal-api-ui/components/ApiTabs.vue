<script setup lang="ts">
import { nextTick, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useStore } from 'vuex';
import { RcButton } from '@components/RcButton';
import { useI18n } from '@shell/composables/useI18n';
import { ApiTab, useApiTabs } from '../composables/useApiTabs';
import { apiUrlOf } from '../utils/api-url';
import ApiUi from './ApiUi.vue';

const route = useRoute();
const router = useRouter();
const { t } = useI18n(useStore());

const {
  tabs, active, urlOf, titleOf, add, select, close, closeAll, navigate, replace, setTitle, canGoBack, canGoForward, back, forward
} = useApiTabs();

const label = (tab: ApiTab) => titleOf(tab) || urlOf(tab) || t('internalApiUi.intro.title', {}, true);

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

const tabButton = (id: string) => document.querySelector<HTMLElement>(`[data-api-tab="${ id }"]`);

// Moving focus along the strip picks the tab too, as the product's other tabs do
function moveFocus(by: number | 'first' | 'last') {
  // From the tab with the focus, which need not be the active one
  const focused = tabs.value.findIndex((tab) => tabButton(tab.id) === document.activeElement);
  const at = focused >= 0 ? focused : tabs.value.indexOf(active.value);
  let to: number;

  if (by === 'first') {
    to = 0;
  } else if (by === 'last') {
    to = tabs.value.length - 1;
  } else {
    to = (at + by + tabs.value.length) % tabs.value.length;
  }

  select(tabs.value[to].id);
  nextTick(() => tabButton(tabs.value[to].id)?.focus());
}

// The close button goes with its tab, so focus moves to the tab that's active now rather than dropping to the page
function closeTab(id: string) {
  close(id);
  nextTick(() => tabButton(active.value.id)?.focus());
}
</script>

<template>
  <div
    class="api-tabs"
    data-testid="api-ui-tabs"
  >
    <!-- The table views tabs' markup and look (`shell/components/TableViews/TableViewTabs.vue`), with a close per tab -->
    <div class="view-tabs-row">
      <div
        class="view-tabs"
        role="tablist"
        :aria-label="t('internalApiUi.tabs.label', {}, true)"
      >
        <div
          v-for="tab in tabs"
          :key="tab.id"
          class="view-tab-wrap"
          :class="{ active: tab.id === active.id }"
        >
          <button
            type="button"
            role="tab"
            class="view-tab"
            :data-api-tab="tab.id"
            :aria-selected="tab.id === active.id"
            :tabindex="tab.id === active.id ? 0 : -1"
            :title="label(tab)"
            data-testid="api-ui-tab"
            @click="select(tab.id)"
            @keydown.left.prevent="moveFocus(-1)"
            @keydown.right.prevent="moveFocus(1)"
            @keydown.home.prevent="moveFocus('first')"
            @keydown.end.prevent="moveFocus('last')"
          >
            {{ label(tab) }}
          </button>
          <button
            type="button"
            class="view-tab-caret"
            tabindex="-1"
            :aria-label="t('internalApiUi.tabs.close', { name: label(tab) }, true)"
            data-testid="api-ui-tab-close"
            @click="closeTab(tab.id)"
          >
            <i
              class="icon icon-close"
              aria-hidden="true"
            />
          </button>
        </div>
        <button
          type="button"
          class="view-tab new-view-tab"
          data-testid="api-ui-tab-new"
          @click="add()"
        >
          <i
            class="icon icon-plus"
            aria-hidden="true"
          />
          {{ t('internalApiUi.tabs.new', {}, true) }}
        </button>
      </div>
      <RcButton
        variant="tertiary"
        size="small"
        data-testid="api-ui-tabs-close-all"
        @click="closeAll"
      >
        {{ t('internalApiUi.tabs.closeAll', {}, true) }}
      </RcButton>
    </div>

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
@import '@shell/components/TableViews/_table-views.scss';

// The table views tabs' styles (`TableViewTabs.vue`), less what's only for their drag, rename and menus
@keyframes view-tab-scroll-shadow {
  0%, 88% {
    opacity: 1;
  }

  100% {
    opacity: 0;
  }
}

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

  // The rule belongs to the row, so it spans the width however far the tabs scroll; Close all sits at its end
  .view-tabs-row {
    display: flex;
    align-items: center;
    gap: var(--gap-md);
    width: 100%;
    border-bottom: 1px solid var(--border);
  }

  .view-tabs {
    display: flex;
    align-items: stretch;
    gap: 24px;
    flex: 1;
    min-width: 0;
    // Naming one axis sets the other to `auto`
    overflow-x: auto;
    overflow-y: hidden;
    // Room for focus rings, which a scroll box clips. None on the right, where it would show a ring passing behind
    // New tab
    padding: 3px 0 3px 3px;
    margin: -3px 0 -4px -3px;

    > * {
      flex: none;
    }

    scrollbar-width: thin;

    &::-webkit-scrollbar {
      height: 4px;
    }

    &::-webkit-scrollbar-thumb {
      border-radius: 2px;
      background: var(--scrollbar-thumb, var(--border));
    }

    &::-webkit-scrollbar-track {
      background: transparent;
    }
  }

  .view-tab-wrap {
    user-select: none;
    display: flex;
    align-items: center;
    gap: 8px;
    height: 32px;
    border-bottom: 2px solid transparent;

    // One ring around the name and its close together
    &:has(> .view-tab:focus-visible) {
      border-radius: var(--border-radius);
      outline: none;
      box-shadow: 0 0 0 1px var(--body-bg), 0 0 0 3px var(--primary-keyboard-focus);
    }

    .view-tab:focus,
    .view-tab:focus-visible,
    .view-tab-caret:focus,
    .view-tab-caret:focus-visible {
      outline: none !important;
    }

    // Like the product's other tabs: every tab a link, the active one marked by its rule
    &.active {
      border-bottom-color: var(--active, var(--primary));

      .view-tab,
      .view-tab-caret {
        color: var(--active, var(--primary));
      }
    }
  }

  .view-tab {
    position: relative;
    display: flex;
    align-items: center;
    gap: 8px;
    height: 100%;
    // The global button rule's 40px min-height
    min-height: 32px;
    background: transparent;
    border: none;
    padding: 0;
    cursor: pointer;
    color: var(--link);
    font-size: 14px;
    line-height: 20px;
    white-space: nowrap;

    // Sticky at the end of the strip, casting the scroll shadow over the tabs passing under it
    &.new-view-tab {
      position: sticky;
      // Painted above the tabs passing under it
      z-index: 1;
      gap: 8px;
      height: auto;
      min-height: 32px;
      // Room on its left for tabs to pass under, given back as margin
      padding: 3px 3px 3px 8px;
      // Covers the strip's full height and padding, including the pixel an active tab's underline hangs over the rule
      right: 0;
      margin: -3px 0 -3px -8px;
      align-self: stretch;
      // Square, so tabs don't show through rounded corners
      border-radius: 0;
      // The row's rule drawn back over the page colour, as a background layer
      background-color: var(--body-bg);
      background-image: linear-gradient(var(--border), var(--border));
      background-repeat: no-repeat;
      background-position: left calc(100% - 3px);
      background-size: 100% 1px;
      color: var(--link);

      &::before {
        content: "";
        position: absolute;
        top: 0;
        // Stops at the row's rule, which doesn't scroll
        bottom: 4px;
        right: 100%;
        width: 8px;
        pointer-events: none;
        background: linear-gradient(90deg, transparent 0%, color-mix(in srgb, var(--body-text) 8%, transparent) 100%);
        opacity: 0;
        animation: view-tab-scroll-shadow linear both;
        animation-timeline: scroll(nearest inline);

        @supports not (animation-timeline: scroll()) {
          opacity: 1;
        }
      }

      // Drawn, since the scroller would clip an outline
      &:focus-visible {
        outline: none;
      }

      &:focus-visible::after {
        content: "";
        position: absolute;
        inset: 0;
        pointer-events: none;
        border: 2px solid var(--primary-keyboard-focus);
        border-radius: var(--border-radius);
      }

      .icon {
        @include toolbar-icon(14px, 14px);
      }
    }
  }

  // The table views' caret, here closing the tab
  .view-tab-wrap .view-tab-caret {
    display: flex;
    align-items: center;
    background: transparent;
    border: none;
    cursor: pointer;
    color: var(--link);
    height: 100%;
    min-height: 32px;
    padding: 0;

    // The close glyph is heavier than the caret's chevron at the same size
    .icon {
      font-size: 12px;
    }
  }
}
</style>
