<script setup lang="ts">
import {
  computed, nextTick, ref, useId, watch
} from 'vue';
import { useStore } from 'vuex';
import { RcButton } from '@components/RcButton';
import { RcIcon } from '@components/RcIcon';
import { useI18n } from '@shell/composables/useI18n';
import { apiPathOf, apiUrlOf } from '../utils/api-url';
import ClusterSwitcher from './ClusterSwitcher.vue';

const props = defineProps<{
  /** The api url the view shows, '' for the introduction */
  url: string,
  canGoBack?: boolean,
  canGoForward?: boolean,
  /** The tab's history, oldest first, and where in it the view is */
  history?: string[],
  at?: number,
  hideClusterSwitcher?: boolean,
}>();

const emit = defineEmits<{
  /** Show this api url ('' for the introduction) */
  go: [url: string],
  back: [],
  forward: [],
  /** To this entry of the tab's history */
  goTo: [index: number],
}>();

const { t } = useI18n(useStore());

const draft = ref(props.url);
const error = ref(false);

watch(() => props.url, (url) => {
  draft.value = url;
  error.value = false;
});

const listId = `api-ui-url-history-${ useId() }`;
const optionId = (i: number) => `${ listId }-${ i }`;

// Each url the tab has shown once, newest first, at its latest place in the history. The url shown now is at its
// current place, so going back onto an earlier copy of it still marks it current
const entries = computed(() => {
  const history = props.history || [];
  const seen = new Set<string>();
  const out: { url: string, index: number }[] = [];

  for (let i = history.length - 1; i >= 0; i--) {
    if (!seen.has(history[i])) {
      seen.add(history[i]);
      out.push({ url: history[i], index: history[i] === history[props.at ?? -1] ? props.at as number : i });
    }
  }

  return out;
});

const listOpen = ref(false);
// What's been typed since the list opened, which narrows it. Opening it shows it all, whatever's in the field
const query = ref('');
const highlighted = ref(-1);

const shown = computed(() => {
  const text = query.value.trim().toLowerCase();

  return text ? entries.value.filter(({ url }) => url.toLowerCase().includes(text)) : entries.value;
});

// Only when there's somewhere else to go
const expanded = computed(() => listOpen.value && entries.value.length > 1 && shown.value.length > 0);

function openList() {
  if (!listOpen.value) {
    listOpen.value = true;
    query.value = '';
    highlighted.value = -1;
  }
}

function closeList() {
  listOpen.value = false;
  highlighted.value = -1;
}

function onInput() {
  openList();
  query.value = draft.value;
  highlighted.value = -1;
}

function move(by: number) {
  if (!expanded.value) {
    openList();

    return;
  }

  highlighted.value = Math.max(-1, Math.min(shown.value.length - 1, highlighted.value + by));
  nextTick(() => document.getElementById(optionId(highlighted.value))?.scrollIntoView?.({ block: 'nearest' }));
}

function pick(index: number) {
  closeList();

  if (index === props.at) {
    reset();
  } else {
    emit('goTo', index);
  }
}

function onEnter() {
  const entry = expanded.value ? shown.value[highlighted.value] : undefined;

  if (entry) {
    pick(entry.index);
  } else {
    closeList();
    go();
  }
}

function onEsc() {
  if (expanded.value) {
    closeList();
  } else {
    reset();
  }
}

/**
 * The typed url, as an api url the page shows: a full url's host is dropped (it's requested through the dashboard). One
 * outside the API roots, or the websocket, isn't requested
 */
function go() {
  const text = draft.value.trim();

  if (!text) {
    error.value = false;
    emit('go', '');

    return;
  }

  const url = apiUrlOf(apiPathOf(text));

  error.value = !url;

  if (url) {
    emit('go', url);
  }
}

function reset() {
  draft.value = props.url;
  error.value = false;
}
</script>

<template>
  <div
    class="url-bar"
    data-testid="api-ui-url-bar"
  >
    <div class="url-row">
      <!-- Go sits inside the field, at its end, and the tab's history below it -->
      <div class="url-field">
        <input
          v-model="draft"
          type="text"
          class="url"
          :class="{ invalid: error }"
          spellcheck="false"
          role="combobox"
          aria-autocomplete="list"
          :aria-expanded="expanded"
          :aria-controls="listId"
          :aria-activedescendant="expanded && highlighted >= 0 ? optionId(highlighted) : undefined"
          :placeholder="t('internalApiUi.urlBar.placeholder', {}, true)"
          :aria-label="t('internalApiUi.urlBar.label', {}, true)"
          :aria-invalid="error"
          data-testid="api-ui-url"
          @click="openList"
          @input="onInput"
          @blur="closeList"
          @keydown.down.prevent="move(1)"
          @keydown.up.prevent="move(-1)"
          @keydown.enter.prevent="onEnter"
          @keydown.esc.prevent="onEsc"
        >
        <div class="url-end">
          <RcButton
            variant="secondary"
            size="small"
            data-testid="api-ui-go"
            @click="go"
          >
            {{ t('internalApiUi.urlBar.go', {}, true) }}
          </RcButton>
          <RcButton
            variant="multiAction"
            size="small"
            left-icon="chevron-left"
            :disabled="!canGoBack"
            :aria-label="t('internalApiUi.urlBar.back', {}, true)"
            data-testid="api-ui-back"
            @click="emit('back')"
          />
          <RcButton
            variant="multiAction"
            size="small"
            left-icon="chevron-right"
            :disabled="!canGoForward"
            :aria-label="t('internalApiUi.urlBar.forward', {}, true)"
            data-testid="api-ui-forward"
            @click="emit('forward')"
          />
        </div>
        <!-- A press keeps the focus in the field, so the list is still there for the click. Only a pointer that moves
             highlights an entry: one resting where the list opens would otherwise take Enter from Go -->

        <ul
          v-show="expanded"
          :id="listId"
          role="listbox"
          class="history"
          :aria-label="t('internalApiUi.urlBar.history', {}, true)"
          data-testid="api-ui-url-history"
        >
          <li
            v-for="(entry, i) in shown"
            :id="optionId(i)"
            :key="entry.index"
            role="option"
            :aria-selected="i === highlighted"
            :class="{ highlighted: i === highlighted, current: entry.index === at }"
            data-testid="api-ui-url-history-entry"
            @mousedown.prevent
            @mousemove="highlighted = i"
            @click="pick(entry.index)"
          >
            <span class="entry-url">{{ entry.url || t('internalApiUi.intro.title', {}, true) }}</span>
            <template v-if="entry.index === at">
              <RcIcon
                type="checkmark"
                size="inherit"
              />
              <span class="sr-only">{{ t('internalApiUi.urlBar.current', {}, true) }}</span>
            </template>
          </li>
        </ul>
      </div>
      <ClusterSwitcher
        v-if="!hideClusterSwitcher"
        :url="url"
        @go="(to) => emit('go', to)"
      />
    </div>
    <p
      v-if="error"
      class="text-error"
      role="alert"
      data-testid="api-ui-url-error"
    >
      {{ t('internalApiUi.urlBar.invalid', {}, true) }}
    </p>
  </div>
</template>

<style lang="scss" scoped>
.url-bar {
  display: flex;
  flex-direction: column;
  gap: 4px;

  // Not the global `.row`, whose :before / :after would take a gap at each end
  .url-row {
    display: flex;
    align-items: center;
    gap: var(--gap);
  }

  // As tall as the cluster switcher beside it
  .url-field {
    position: relative;
    flex: 1;
    align-self: stretch;
    min-width: 0;
  }

  .url {
    width: 100%;
    height: 100%;
    // Room for Go, Back and Forward, so the url doesn't run under them
    padding-right: 116px;
    font-family: monospace;

    &.invalid {
      border-color: var(--error);
    }
  }

  .url-end {
    position: absolute;
    top: 50%;
    right: 6px;
    transform: translateY(-50%);
    display: flex;
    align-items: center;
    gap: 4px;
  }

  .history {
    position: absolute;
    top: 100%;
    left: 0;
    right: 0;
    z-index: z-index('hoverOverContent');
    max-height: 300px;
    overflow-y: auto;
    margin: 4px 0 0;
    padding: 4px 0;
    list-style: none;
    background: var(--dropdown-bg);
    border: 1px solid var(--dropdown-border);
    border-radius: 4px;
    box-shadow: 0 5px 20px var(--shadow);

    li {
      display: flex;
      align-items: center;
      gap: var(--gap);
      padding: 6px 12px;
      cursor: pointer;
      color: var(--dropdown-text);

      // The tint alone is too faint against the list to show where the arrows are (1.4.11)
      &.highlighted {
        background: var(--dropdown-hover-bg);
        outline: 2px solid var(--primary-keyboard-focus);
        outline-offset: -2px;
      }

      &.current {
        font-weight: bold;
      }
    }

    .entry-url {
      flex: 1;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-family: monospace;
    }
  }

  p {
    margin: 0;
  }
}
</style>
