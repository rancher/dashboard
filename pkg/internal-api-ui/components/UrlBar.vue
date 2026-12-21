<script setup lang="ts">
import { ref, watch } from 'vue';
import { useStore } from 'vuex';
import { RcButton } from '@components/RcButton';
import { useI18n } from '@shell/composables/useI18n';
import { apiPathOf, apiUrlOf } from '../utils/api-url';
import ClusterSwitcher from './ClusterSwitcher.vue';

const props = defineProps<{
  /** The api url the view shows, '' for the introduction */
  url: string,
  canGoBack?: boolean,
  canGoForward?: boolean,
  hideClusterSwitcher?: boolean,
}>();

const emit = defineEmits<{
  /** Show this api url ('' for the introduction) */
  go: [url: string],
  back: [],
  forward: [],
}>();

const { t } = useI18n(useStore());

const draft = ref(props.url);
const error = ref(false);

watch(() => props.url, (url) => {
  draft.value = url;
  error.value = false;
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
</script>

<template>
  <div
    class="url-bar"
    data-testid="api-ui-url-bar"
  >
    <div class="url-row">
      <!-- Go sits inside the field, at its end -->
      <div class="url-field">
        <input
          v-model="draft"
          type="text"
          class="url"
          :class="{ invalid: error }"
          spellcheck="false"
          :placeholder="t('internalApiUi.urlBar.placeholder', {}, true)"
          :aria-label="t('internalApiUi.urlBar.label', {}, true)"
          :aria-invalid="error"
          data-testid="api-ui-url"
          @keydown.enter.prevent="go"
          @keydown.esc.prevent="reset"
        >
        <RcButton
          variant="secondary"
          size="small"
          class="go"
          data-testid="api-ui-go"
          @click="go"
        >
          {{ t('internalApiUi.urlBar.go', {}, true) }}
        </RcButton>
      </div>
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
    position: relative;
    flex: 1;
    min-width: 0;
  }

  .url {
    width: 100%;
    // Room for Go, so the url doesn't run under it
    padding-right: 64px;
    font-family: monospace;

    &.invalid {
      border-color: var(--error);
    }
  }

  .go {
    position: absolute;
    top: 50%;
    right: 6px;
    transform: translateY(-50%);
  }

  p {
    margin: 0;
  }
}
</style>
