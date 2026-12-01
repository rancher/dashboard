<script setup lang="ts">
import { computed, ref } from 'vue';
import { useStore } from 'vuex';
import { ApiRequest, ApiResponse, HTTP_METHOD } from './api-request';
import { apiPathOf } from './api-url';
import { ApiUiContext } from './contexts';
import { Operation } from './operations';
import RequestPreview from './RequestPreview.vue';
import ResponseView from './ResponseView.vue';

const props = defineProps<{
  operation: Operation,
  /** The response the operation acts on: the resource, or the collection for a create */
  target: any,
  /** The schema of the target's type */
  schema: any,
  context: ApiUiContext,
  clusterId: string,
}>();

const emit = defineEmits<{
  /** `changed`: a request reached the API, so what the page shows may be stale */
  close: [changed: boolean],
}>();

const STAGE = {
  PREVIEW:  'preview',
  RESPONSE: 'response',
} as const;

type Stage = typeof STAGE[keyof typeof STAGE];

const store = useStore();

const stage = ref<Stage>(STAGE.PREVIEW);
const sending = ref(false);
const response = ref<ApiResponse>();
const changed = ref(false);

const request = computed<ApiRequest>(() => ({ method: HTTP_METHOD.DELETE, url: apiPathOf(props.target?.links?.remove, props.context, props.clusterId) }));

/**
 * The store's `request` result (or error) as an `ApiResponse`. `request` wraps a body that isn't JSON as `{ data: <text> }`
 */
function toResponse(res: any): ApiResponse {
  const headers = Object.fromEntries(Object.entries(res?._headers || {}).map(([name, value]) => [name, String(value)]));
  const isJson = /json/.test(headers['content-type'] || '');

  return {
    status:     res._status,
    statusText: res._statusText,
    headers,
    body:       isJson ? res : res?.data,
  };
}

async function send() {
  sending.value = true;

  try {
    const {
      method, url, headers, body
    } = request.value;
    const res = await store.dispatch('management/request', {
      url, method, headers, data: body, redirectUnauthorized: false
    });

    response.value = toResponse(res);
    changed.value = true;
  } catch (e: any) {
    // An API error carries its response (`_status`, body); a transport error doesn't
    response.value = e?._status ? toResponse(e) : { message: e?.message || String(e) };
    changed.value = changed.value || !!e?._status;
  } finally {
    sending.value = false;
    stage.value = STAGE.RESPONSE;
  }
}
</script>

<template>
  <div
    class="write-flow"
    data-testid="api-ui-write-flow"
  >
    <RequestPreview
      v-if="stage === STAGE.PREVIEW"
      :request="request"
      :sending="sending"
      @send="send"
      @cancel="emit('close', changed)"
    />
    <ResponseView
      v-else-if="response"
      :request="request"
      :response="response"
      :context="context"
      :cluster-id="clusterId"
      :list-url="schema?.links?.collection"
      @retry="send"
      @edit="stage = STAGE.PREVIEW"
      @reload="emit('close', true)"
      @close="emit('close', changed)"
    />
  </div>
</template>

<style lang="scss" scoped>
.write-flow {
  display: flex;
  flex-direction: column;
  gap: var(--gap-md);
}
</style>
