<script setup lang="ts">
import { computed, ref } from 'vue';
import { useStore } from 'vuex';
import { RcButton } from '@components/RcButton';
import { useI18n } from '@shell/composables/useI18n';
import { ApiRequest, ApiResponse, HTTP_METHOD } from './api-request';
import { apiPathOf } from './api-url';
import { ApiUiContext } from './contexts';
import { OPERATION, Operation } from './operations';
import BodyEditor from './BodyEditor.vue';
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
  /** The API root the target came from, e.g. `/v3` */
  apiRoot?: string,
}>();

const emit = defineEmits<{
  /** `changed`: a request reached the API, so what the page shows may be stale */
  close: [changed: boolean],
}>();

const STAGE = {
  EDIT:     'edit',
  PREVIEW:  'preview',
  RESPONSE: 'response',
} as const;

type Stage = typeof STAGE[keyof typeof STAGE];

// Steve adds these to what it returns for the UI; they aren't part of the resource
const STEVE_ADDED_METADATA = ['fields', 'relationships', 'state'];

const store = useStore();
const { t } = useI18n(store);

// Delete has nothing to edit: its preview is the confirmation
const editable = computed(() => props.operation !== OPERATION.DELETE);

const stage = ref<Stage>(editable.value ? STAGE.EDIT : STAGE.PREVIEW);
const sending = ref(false);
const response = ref<ApiResponse>();
const changed = ref(false);
const bodyValid = ref(true);

/**
 * The resource as the body of a `PUT`. Norman takes only its `resourceFields` (as the old api-ui sent); steve takes
 * the object as it came, less what steve adds for the UI
 */
function editSeed(): Record<string, unknown> {
  const copy = JSON.parse(JSON.stringify(props.target));

  if (props.apiRoot === '/v3') {
    return Object.fromEntries(Object.keys(props.schema?.resourceFields || {}).filter((key) => key in copy).map((key) => [key, copy[key]]));
  }

  delete copy.links;
  delete copy.actions;
  STEVE_ADDED_METADATA.forEach((key) => delete copy.metadata?.[key]);

  return copy;
}

const body = ref<any>(props.operation === OPERATION.EDIT ? editSeed() : undefined);

const request = computed<ApiRequest>(() => {
  const at = (link: string) => apiPathOf(link, props.context, props.clusterId);

  if (props.operation === OPERATION.EDIT) {
    return {
      method: HTTP_METHOD.PUT, url: at(props.target?.links?.update), body: body.value
    };
  }

  return { method: HTTP_METHOD.DELETE, url: at(props.target?.links?.remove) };
});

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
    <template v-if="stage === STAGE.EDIT">
      <h2>{{ t(`internalApiUi.operation.${ operation }`, {}, true) }}</h2>
      <BodyEditor
        v-model:value="body"
        :fields="schema?.resourceFields"
        :operation="operation"
        @update:valid="(valid) => bodyValid = valid"
      />
      <div class="actions">
        <RcButton
          variant="secondary"
          data-testid="api-ui-edit-cancel"
          @click="emit('close', changed)"
        >
          {{ t('internalApiUi.request.cancel', {}, true) }}
        </RcButton>
        <RcButton
          variant="primary"
          data-testid="api-ui-edit-next"
          :disabled="!bodyValid"
          @click="stage = STAGE.PREVIEW"
        >
          {{ t('internalApiUi.editor.next', {}, true) }}
        </RcButton>
      </div>
    </template>
    <RequestPreview
      v-else-if="stage === STAGE.PREVIEW"
      :request="request"
      :sending="sending"
      @send="send"
      @cancel="editable ? stage = STAGE.EDIT : emit('close', changed)"
    />
    <ResponseView
      v-else-if="response"
      :request="request"
      :response="response"
      :context="context"
      :cluster-id="clusterId"
      :list-url="schema?.links?.collection"
      @retry="send"
      @edit="stage = editable ? STAGE.EDIT : STAGE.PREVIEW"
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

  h2 {
    margin: 0;
  }

  .actions {
    display: flex;
    justify-content: flex-end;
    gap: var(--gap);
  }
}
</style>
