<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useStore } from 'vuex';
import { RcButton } from '@components/RcButton';
import { RcCombobox, type RcComboboxOption } from '@components/RcCombobox';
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

/**
 * Each url the tab has shown once, newest first, by its latest place in the history (the option's id). Only when
 * there's somewhere else to go
 */
const entries = computed<RcComboboxOption[]>(() => {
  const history = props.history || [];
  const seen = new Set<string>();
  const out: RcComboboxOption[] = [];

  for (let i = history.length - 1; i >= 0; i--) {
    if (!seen.has(history[i])) {
      seen.add(history[i]);
      out.push({ id: i, label: history[i] || t('internalApiUi.intro.title', {}, true) });
    }
  }

  return out.length > 1 ? out : [];
});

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

function pick(option: RcComboboxOption) {
  if (option.id === props.at) {
    reset();
  } else {
    emit('goTo', Number(option.id));
  }
}
</script>

<template>
  <div
    class="url-bar"
    data-testid="api-ui-url-bar"
  >
    <div class="url-row">
      <!-- The tab's history below it, Go inside it at its end -->
      <RcCombobox
        v-model="draft"
        class="url-field"
        :options="entries"
        :current-id="at"
        :invalid="error"
        :list-label="t('internalApiUi.urlBar.history', {}, true)"
        :current-label="t('internalApiUi.urlBar.current', {}, true)"
        spellcheck="false"
        :placeholder="t('internalApiUi.urlBar.placeholder', {}, true)"
        :aria-label="t('internalApiUi.urlBar.label', {}, true)"
        data-testid="api-ui-url"
        @select="pick"
        @enter="go"
        @escape="reset"
      >
        <template #input-end>
          <RcButton
            variant="secondary"
            size="small"
            data-testid="api-ui-go"
            @click="go"
          >
            {{ t('internalApiUi.urlBar.go', {}, true) }}
          </RcButton>
        </template>
      </RcCombobox>
      <ClusterSwitcher
        v-if="!hideClusterSwitcher"
        :url="url"
        @go="(to) => emit('go', to)"
      />
      <RcButton
        variant="multiAction"
        size="large"
        left-icon="chevron-left"
        :disabled="!canGoBack"
        :aria-label="t('internalApiUi.urlBar.back', {}, true)"
        data-testid="api-ui-back"
        @click="emit('back')"
      />
      <RcButton
        variant="multiAction"
        size="large"
        left-icon="chevron-right"
        :disabled="!canGoForward"
        :aria-label="t('internalApiUi.urlBar.forward', {}, true)"
        data-testid="api-ui-forward"
        @click="emit('forward')"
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

  .url-field {
    flex: 1;
    --rc-combobox-font-family: monospace;
  }

  p {
    margin: 0;
  }
}
</style>
