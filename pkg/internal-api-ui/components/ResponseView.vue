<script setup lang="ts">
import { computed } from 'vue';
import { useStore } from 'vuex';
import { Banner } from '@components/Banner';
import { RcButton } from '@components/RcButton';
import { useI18n } from '@shell/composables/useI18n';
import { ApiBody, ApiRequest, ApiResponse, HTTP_METHOD } from '../types/api-request';
import { apiRootOf, apiUrlOf } from '../utils/api-url';
import JsonView from './JsonView.vue';

const props = defineProps<{
  request: ApiRequest,
  response: ApiResponse,
  /** The api url the page shows */
  currentUrl: string,
  /** What the page shows, which Back returns to */
  title?: string,
  /** The resource's list, offered after a successful delete */
  listUrl?: string,
  /** A request that succeeded is done with: Close, rather than a follow-on */
  closeWhenDone?: boolean,
}>();

const emit = defineEmits<{
  /** Send the same request again (it never reached the API) */
  retry: [],
  /** Go back to the request's editor to change it */
  edit: [],
  reload: [],
  close: [],
  /** The request succeeded and `closeWhenDone` is set */
  done: [],
  /** Go to an api url */
  navigate: [url: string],
  /** Open an api url in a new tab */
  open: [url: string],
}>();

const FOLLOW_ON = {
  RETRY:           'retry',
  FOLLOW_LOCATION: 'followLocation',
  FOLLOW_SELF:     'followSelf',
  EDIT_RETRY:      'editRetry',
  LIST:            'list',
  RELOAD:          'reload',
} as const;

const { t } = useI18n(useStore());

const reached = computed(() => props.response.status !== undefined);
const failed = computed(() => !reached.value || (props.response.status as number) >= 400);
const body = computed<ApiBody>(() => props.response.body);
const hasJsonBody = computed(() => body.value !== null && typeof body.value === 'object');

const origins = computed(() => {
  try {
    return [new URL(body.value?.links?.self).origin];
  } catch (e) {
    return [];
  }
});

const page = (url?: string) => (url ? apiUrlOf(url, origins.value) : undefined);

const headerLines = computed(() => Object.entries(props.response.headers || {}).map(([name, value]) => `${ name }: ${ value }`).join('\n'));

/**
 * The one thing most worth doing next, by what came back
 */
const followOn = computed<{ action: typeof FOLLOW_ON[keyof typeof FOLLOW_ON], to?: string }>(() => {
  if (!reached.value) {
    return { action: FOLLOW_ON.RETRY };
  }

  // A delete answers with what it deleted, self link and all: the list is where to go, not the resource that's gone
  const list = props.request.method === HTTP_METHOD.DELETE && !failed.value ? page(props.listUrl) : undefined;

  if (list) {
    return { action: FOLLOW_ON.LIST, to: list };
  }

  const location = page(props.response.headers?.location);

  if (location) {
    return { action: FOLLOW_ON.FOLLOW_LOCATION, to: location };
  }

  const self = page(body.value?.links?.self);

  if (self) {
    return { action: FOLLOW_ON.FOLLOW_SELF, to: self };
  }

  if (failed.value) {
    return { action: FOLLOW_ON.EDIT_RETRY };
  }

  return { action: FOLLOW_ON.RELOAD };
});

function next() {
  const { action, to } = followOn.value;

  // A link to the url already shown (an edit's self link) goes nowhere new, so it's a reload
  if (to && to !== props.currentUrl) {
    emit('navigate', to);
  } else if (action === FOLLOW_ON.RETRY) {
    emit('retry');
  } else if (action === FOLLOW_ON.EDIT_RETRY) {
    emit('edit');
  } else {
    emit('reload');
  }
}
</script>

<template>
  <div
    class="response-view"
    data-testid="api-ui-response"
  >
    <h2>{{ t('internalApiUi.response.title', {}, true) }}</h2>

    <Banner
      :color="failed ? 'error' : 'success'"
      data-testid="api-ui-response-status"
    >
      <template v-if="reached">
        {{ t('internalApiUi.response.status', { method: request.method, status: response.status, statusText: response.statusText || '' }, true) }}
      </template>
      <template v-else>
        {{ t('internalApiUi.error.transport', { message: response.message }, true) }}
      </template>
    </Banner>

    <template v-if="reached">
      <h3>{{ t('internalApiUi.response.headers', {}, true) }}</h3>
      <pre
        class="headers"
        data-testid="api-ui-response-headers"
      >{{ headerLines }}</pre>

      <h3>{{ t('internalApiUi.response.body', {}, true) }}</h3>
      <JsonView
        v-if="hasJsonBody"
        :data="body"
        :api-root="apiRootOf(request.url)"
        @navigate="(url) => emit('navigate', url)"
        @open="(url) => emit('open', url)"
      />
      <pre
        v-else-if="typeof body === 'string' && body"
        class="raw"
        data-testid="api-ui-response-raw"
      >{{ body }}</pre>
      <p
        v-else
        class="text-muted"
      >
        {{ t('internalApiUi.response.noBody', {}, true) }}
      </p>
    </template>

    <div
      v-if="closeWhenDone && !failed"
      class="actions"
    >
      <RcButton
        variant="primary"
        data-testid="api-ui-response-done"
        @click="emit('done')"
      >
        {{ t('generic.close') }}
      </RcButton>
    </div>
    <div
      v-else
      class="actions"
    >
      <!-- After a delete the page it was opened on is gone: the list is where to go -->
      <RcButton
        v-if="followOn.action !== FOLLOW_ON.LIST"
        variant="secondary"
        data-testid="api-ui-response-close"
        @click="emit('close')"
      >
        {{ title ? t('internalApiUi.response.backTo', { title }, true) : t('internalApiUi.response.back', {}, true) }}
      </RcButton>
      <RcButton
        variant="primary"
        :data-testid="`api-ui-response-${ followOn.action }`"
        @click="next"
      >
        {{ t(`internalApiUi.response.followOn.${ followOn.action }`, {}, true) }}
      </RcButton>
    </div>
  </div>
</template>

<style lang="scss" scoped>
.response-view {
  display: flex;
  flex-direction: column;
  gap: var(--gap-md);

  h2, h3 {
    margin: 0;
  }

  pre {
    margin: 0;
    white-space: pre-wrap;
    word-break: break-all;
  }

  .actions {
    display: flex;
    justify-content: flex-end;
    gap: var(--gap);
  }
}
</style>
