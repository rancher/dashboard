<script setup lang="ts">
import { computed, ref } from 'vue';
import { useStore } from 'vuex';
import { RcButton } from '@components/RcButton';
import ButtonGroup from '@shell/components/ButtonGroup.vue';
import CopyToClipboard from '@shell/components/CopyToClipboard.vue';
import RichTranslation from '@shell/components/RichTranslation.vue';
import { useI18n } from '@shell/composables/useI18n';
import { ApiRequest } from '../types/api-request';

const props = defineProps<{
  request: ApiRequest,
  sending?: boolean,
}>();

const emit = defineEmits<{
  send: [],
  cancel: [],
}>();

const PREVIEW_FORMAT = {
  HTTP: 'http',
  CURL: 'curl',
} as const;

type PreviewFormat = typeof PREVIEW_FORMAT[keyof typeof PREVIEW_FORMAT];

const { t } = useI18n(useStore());

const format = ref<PreviewFormat>(PREVIEW_FORMAT.HTTP);
const formats = [
  { label: t('internalApiUi.request.http', {}, true), value: PREVIEW_FORMAT.HTTP },
  { label: t('internalApiUi.request.curl', {}, true), value: PREVIEW_FORMAT.CURL },
];

const hasBody = computed(() => props.request.body !== undefined);
const body = computed(() => (hasBody.value ? JSON.stringify(props.request.body, null, 2) : ''));

// What's sent: JSON in and out, unless the request names its own content type (e.g. a patch type)
const headers = computed<Record<string, string>>(() => ({
  Accept: 'application/json',
  ...(hasBody.value ? { 'Content-Type': 'application/json' } : {}),
  ...props.request.headers,
}));

const absoluteUrl = computed(() => new URL(props.request.url, window.location.origin).href);

const http = computed(() => [
  `${ props.request.method } ${ props.request.url } HTTP/1.1`,
  `Host: ${ window.location.host }`,
  ...Object.entries(headers.value).map(([name, value]) => `${ name }: ${ value }`),
  ...(hasBody.value ? ['', body.value] : []),
].join('\n'));

// Single quoted for the shell, so only a single quote needs escaping
const quote = (value: string) => `'${ value.replace(/'/g, `'\\''`) }'`;

// Shell variables the user sets to an API key's access and secret key
const KEY_VARIABLES = {
  accessKey: '$CATTLE_ACCESS_KEY',
  secretKey: '$CATTLE_SECRET_KEY',
};

const curl = computed(() => [
  `curl -u "${ KEY_VARIABLES.accessKey }:${ KEY_VARIABLES.secretKey }"`,
  `-X ${ props.request.method }`,
  ...Object.entries(headers.value).map(([name, value]) => `-H ${ quote(`${ name }: ${ value }`) }`),
  ...(hasBody.value ? [`-d ${ quote(JSON.stringify(props.request.body)) }`] : []),
  quote(absoluteUrl.value),
].join(' \\\n  '));

const preview = computed(() => (format.value === PREVIEW_FORMAT.CURL ? curl.value : http.value));
</script>

<template>
  <div
    class="request-preview"
    data-testid="api-ui-request-preview"
  >
    <div class="heading">
      <h2>{{ t('internalApiUi.request.title', {}, true) }}</h2>
      <ButtonGroup
        v-model:value="format"
        :options="formats"
        size="small"
        data-testid="api-ui-request-format"
      />
    </div>

    <!-- Before the command, which can't be run without them -->
    <RichTranslation
      v-if="format === PREVIEW_FORMAT.CURL"
      k="internalApiUi.request.curlKeyHint"
      :args="KEY_VARIABLES"
      tag="p"
      class="text-muted"
      data-testid="api-ui-request-key-hint"
    >
      <template #accountLink="{ content }">
        <router-link :to="{ name: 'account' }">
          {{ content }}
        </router-link>
      </template>
      <template #createKeyLink="{ content }">
        <router-link :to="{ name: 'account-create-key' }">
          {{ content }}
        </router-link>
      </template>
    </RichTranslation>

    <div class="preview">
      <pre data-testid="api-ui-request-text">{{ preview }}</pre>
      <CopyToClipboard
        :text="preview"
        class="copy"
      />
    </div>

    <div class="actions">
      <RcButton
        variant="secondary"
        data-testid="api-ui-request-cancel"
        :disabled="sending"
        @click="emit('cancel')"
      >
        {{ t('internalApiUi.request.cancel', {}, true) }}
      </RcButton>
      <RcButton
        variant="primary"
        data-testid="api-ui-request-send"
        :disabled="sending"
        @click="emit('send')"
      >
        <template
          v-if="sending"
          #before
        >
          <i
            class="icon icon-spinner icon-spin"
            aria-hidden="true"
          />
        </template>
        {{ t('internalApiUi.request.send', {}, true) }}
      </RcButton>
    </div>
  </div>
</template>

<style lang="scss" scoped>
// Fills the height its parent gives it, the request scrolling inside. Never shorter than the preview box's minimum, so
// the buttons stay below it and the page scrolls instead
.request-preview {
  display: flex;
  flex-direction: column;
  gap: var(--gap-md);
  flex: 1;

  .heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--gap-md);

    h2 {
      margin: 0;
    }
  }

  .preview {
    position: relative;
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 200px;
    // Its minimum is the 200px, not the length of the request in it
    contain: size;

    pre {
      flex: 1;
      min-height: 0;
      overflow: auto;
      margin: 0;
      white-space: pre-wrap;
      word-break: break-all;
    }

    .copy {
      position: absolute;
      top: 8px;
      right: 8px;
    }
  }

  p {
    margin: 0;
  }

  .actions {
    display: flex;
    justify-content: flex-end;
    gap: var(--gap);
  }
}
</style>
