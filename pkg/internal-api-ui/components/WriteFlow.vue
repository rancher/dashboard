<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { useStore } from 'vuex';
import { Banner } from '@components/Banner';
import { RcButton } from '@components/RcButton';
import Loading from '@shell/components/Loading.vue';
import LabeledSelect from '@shell/components/form/LabeledSelect.vue';
import { PATCH_CONTENT_TYPE } from '@shell/apis/resources/patch-content-type';
import { useI18n } from '@shell/composables/useI18n';
import { STORE } from '@shell/store/store-types';
import { ApiBody, ApiRequest, ApiResponse, HTTP_METHOD } from '../types/api-request';
import { ApiSchema, ApiSchemaField } from '../types/api-schema';
import { apiPathOf } from '../utils/api-url';
import { OPERATION, Operation } from '../types/operations';
import BodyEditor from './BodyEditor.vue';
import RequestPreview from './RequestPreview.vue';
import ResponseView from './ResponseView.vue';

const props = defineProps<{
  operation: Operation,
  /** For an action, which of the target's `actions` it runs */
  action?: string,
  /** The response the operation acts on: the resource, or the collection for a create */
  target: ApiBody,
  /** The schema of the target's type */
  schema?: ApiSchema,
  /** The api url the page shows */
  currentUrl: string,
  /** What the page shows, which closing the flow goes back to */
  title?: string,
  /** Where the page wants the editor's Form / JSON switch */
  toolbar?: HTMLElement,
  /** The API root the target came from, e.g. `/v3` */
  apiRoot?: string,
  /** The namespace the page's list is limited to, for a create's seed */
  namespace?: string,
  /** The collection url of each of the schema's `reference[x]` fields' types */
  references?: Record<string, string>,
  /** A request that succeeded ends the flow with `done` */
  closeWhenDone?: boolean,
}>();

const emit = defineEmits<{
  /** `changed`: a request reached the API, so what the page shows may be stale */
  close: [changed: boolean],
  /** The request succeeded and `closeWhenDone` is set */
  done: [],
  /** Go to an api url (a follow-on) */
  navigate: [url: string],
  /** Open an api url in a new tab */
  open: [url: string],
}>();

const STAGE = {
  EDIT:     'edit',
  PREVIEW:  'preview',
  RESPONSE: 'response',
} as const;

type Stage = typeof STAGE[keyof typeof STAGE];

/**
 * The patch types steve accepts, each sent as the `Content-Type`
 */
const PATCH_TYPE = {
  MERGE:           PATCH_CONTENT_TYPE.MERGE,
  STRATEGIC_MERGE: PATCH_CONTENT_TYPE.STRATEGIC_MERGE,
  JSON:            'application/json-patch+json',
} as const;

type PatchType = typeof PATCH_TYPE[keyof typeof PATCH_TYPE];

// Steve adds these to what it returns for the UI; they aren't part of the resource
const STEVE_ADDED_METADATA = ['fields', 'relationships', 'state'];

const store = useStore();
const { t } = useI18n(store);

// An action's input type, from the schema's `resourceActions` (`collectionActions` on a collection). Without one, the
// action is sent with no body
const actionInput = computed<string | undefined>(() => {
  if (props.operation !== OPERATION.ACTION) {
    return undefined;
  }

  const actions = props.target?.type === 'collection' ? props.schema?.collectionActions : props.schema?.resourceActions;

  return actions?.[props.action || '']?.input || undefined;
});

// Delete, and an action without input, have nothing to edit: the preview is the confirmation
const editable = computed(() => props.operation !== OPERATION.DELETE && (props.operation !== OPERATION.ACTION || !!actionInput.value));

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

const body = ref<ApiBody>(props.operation === OPERATION.EDIT ? editSeed() : undefined);

const patchType = ref<PatchType>(PATCH_TYPE.MERGE);
const patchTypeOptions = [
  { label: t('internalApiUi.editor.patchType.merge', {}, true), value: PATCH_TYPE.MERGE },
  { label: t('internalApiUi.editor.patchType.strategicMerge', {}, true), value: PATCH_TYPE.STRATEGIC_MERGE },
  { label: t('internalApiUi.editor.patchType.json', {}, true), value: PATCH_TYPE.JSON },
];
// A JSON patch is a list of operations, the other types a partial object
const patchSeed = (type: PatchType) => (type === PATCH_TYPE.JSON ? [] : {});

if (props.operation === OPERATION.PATCH) {
  body.value = patchSeed(patchType.value);
}

/**
 * Merge and strategic merge take the same body, so it's kept between them. To or from a JSON patch the body can't
 * carry over and starts again
 */
function changePatchType(type: PatchType) {
  if ((type === PATCH_TYPE.JSON) !== (patchType.value === PATCH_TYPE.JSON)) {
    body.value = patchSeed(type);
  }

  patchType.value = type;
}

// A new key starts the JSON editor again when a patch type change replaces the body
const editorKey = computed(() => (props.operation === OPERATION.PATCH && patchType.value === PATCH_TYPE.JSON ? 'json-patch' : 'body'));

const createTypes = computed<string[]>(() => Object.keys(props.target?.createTypes || {}));
const createType = ref<string>(props.schema && createTypes.value.includes(props.schema.id) ? props.schema.id : createTypes.value[0]);
// The schema whose fields make the form: the target's, the type being created (a createTypes choice can change it) or
// the action's input type
const bodySchema = ref<ApiSchema | undefined>(props.operation === OPERATION.ACTION ? undefined : props.schema);
const schemaError = ref<{ type: string, message: string }>();
const seedError = ref<string>();
const preparing = ref(false);

const get = (url: string) => store.dispatch(`${ STORE.MANAGEMENT }/request`, { url, redirectUnauthorized: false });

const describeError = (e: any): string => (e?._status ? `${ e._status } ${ e._statusText || '' }`.trim() : e?.message || String(e));

/**
 * The non-null defaults of the fields `include` lets in
 */
function defaultsOf(fields: Record<string, ApiSchemaField> | null = {}, include: (field: ApiSchemaField) => boolean = () => true): Record<string, unknown> {
  return Object.fromEntries(Object.entries(fields || {})
    .filter(([, field]) => include(field) && field?.default !== undefined && field.default !== null)
    .map(([name, field]) => [name, field.default]));
}

/**
 * An empty value of a schemaDefinition field's type, filled with what its own definition requires
 */
function emptyValue(field: ApiSchemaField, definitions: Record<string, ApiSchema>, seen: Set<string>): unknown {
  switch (field?.type) {
  case 'string':
    return '';
  case 'int':
    return 0;
  case 'boolean':
    return false;
  case 'array':
    return [];
  case 'map':
    return {};
  default:
    return field?.type && definitions[field.type] ? requiredOf(field.type, definitions, seen) : {};
  }
}

/**
 * The fields a schemaDefinition marks required, recursively. `seen` stops a definition that contains itself
 */
function requiredOf(definitionId: string, definitions: Record<string, ApiSchema>, seen: Set<string>): Record<string, unknown> {
  if (seen.has(definitionId)) {
    return {};
  }

  const next = new Set(seen).add(definitionId);

  return Object.fromEntries(Object.entries(definitions[definitionId]?.resourceFields || {})
    .filter(([, field]) => field?.required)
    .map(([name, field]) => [name, emptyValue(field, definitions, next)]));
}

/**
 * Where a create starts. Norman: the schema's defaults, and what the collection says new resources get
 * (`createDefaults`). Steve: what the type's schemaDefinition requires, plus `metadata.name` and, when namespaced,
 * `metadata.namespace`: openapi doesn't mark them required (`generateName` is the alternative), but most creates fail
 * without them
 */
async function createSeed(type: string, typeSchema?: ApiSchema): Promise<Record<string, unknown>> {
  if (props.apiRoot === '/v3') {
    return { ...defaultsOf(typeSchema?.resourceFields, (field) => !!field?.create), ...props.target?.createDefaults };
  }

  seedError.value = undefined;

  const definition = await get(`${ props.apiRoot }/schemaDefinitions/${ type }`).catch((e: any) => {
    // A 5xx is steve not having the definition yet (`SchemasNotRefreshed`) or failing to build it, so the seed is
    // short of the required fields
    if (createType.value !== type) {
      return undefined;
    }

    if (!e?._status || e._status >= 500) {
      seedError.value = e?._status ? `${ e._status } ${ e.message || e._statusText || '' }`.trim() : e?.message || String(e);
    } else {
      console.error(`internal-api-ui: schemaDefinition for ${ type } not fetched`, e); // eslint-disable-line no-console
    }

    return undefined;
  });
  const required: Record<string, any> = definition ? requiredOf(definition.definitionType, definition.definitions || {}, new Set()) : {};
  const {
    group, version, kind, namespaced
  } = typeSchema?.attributes || {};

  return {
    apiVersion: group ? `${ group }/${ version }` : version,
    kind,
    ...required,
    metadata:   {
      ...required.metadata,
      name: '',
      ...(namespaced ? { namespace: props.namespace || '' } : {}),
    },
  };
}

async function prepareCreate() {
  const type = createType.value;

  preparing.value = true;

  const seed = await createSeed(type, bodySchema.value);

  if (createType.value === type) {
    body.value = seed;
    preparing.value = false;
  }
}

/**
 * Another of the collection's create types: its schema gives the form, and the body is seeded afresh for it. What the
 * user entered for the previous type is dropped
 */
async function changeCreateType(type: string) {
  createType.value = type;
  schemaError.value = undefined;
  preparing.value = true;

  const typeSchema = await get(`${ props.apiRoot }/schemas/${ type }`).catch((e: any) => {
    if (createType.value === type) {
      schemaError.value = { type, message: describeError(e) };
    }

    return undefined;
  });

  // A later choice supersedes this one
  if (createType.value === type) {
    bodySchema.value = typeSchema;
    await prepareCreate();
  }
}

/**
 * An action's input starts from its input type's defaults
 */
async function prepareAction(inputType: string) {
  preparing.value = true;

  try {
    bodySchema.value = await get(`${ props.apiRoot }/schemas/${ inputType }`);
  } catch (e: any) {
    schemaError.value = { type: inputType, message: describeError(e) };
  }

  body.value = defaultsOf(bodySchema.value?.resourceFields);
  preparing.value = false;
}

if (props.operation === OPERATION.CREATE) {
  prepareCreate();
} else if (actionInput.value) {
  prepareAction(actionInput.value);
}

// They're the page schema's references: a create type or an action input with its own schema has none
const formReferences = computed(() => (bodySchema.value !== props.schema ? {} : Object.fromEntries(Object.entries(props.references || {}).map(([field, url]) => [field, apiPathOf(url)]))));

// The editor's JSON and the request preview fill the page and scroll inside; the form and the response grow and the page
// scrolls
const editorView = ref<'form' | 'json'>();
const fill = computed(() => (stage.value === STAGE.EDIT && editorView.value === 'json') || stage.value === STAGE.PREVIEW);

const root = ref<HTMLElement>();

// The control that moved the flow on goes with its stage, so focus moves to the new stage's first control rather than
// dropping to the page. The editor's is there once it's prepared
watch([stage, preparing], () => nextTick(() => {
  root.value?.querySelector<HTMLElement>('button:not([disabled]), input:not([disabled]), textarea, [contenteditable="true"], [tabindex="0"]')?.focus();
}), { immediate: true, flush: 'post' });

const createTypeOptions = computed(() => createTypes.value.map((type) => ({ label: type, value: type })));

const request = computed<ApiRequest>(() => {
  const at = (link: string) => apiPathOf(link);

  if (props.operation === OPERATION.CREATE) {
    return {
      method: HTTP_METHOD.POST, url: at(props.target?.createTypes?.[createType.value]), body: body.value
    };
  }

  if (props.operation === OPERATION.EDIT) {
    return {
      method: HTTP_METHOD.PUT, url: at(props.target?.links?.update), body: body.value
    };
  }

  if (props.operation === OPERATION.PATCH) {
    return {
      method: HTTP_METHOD.PATCH, url: at(props.target?.links?.patch), headers: { 'Content-Type': patchType.value }, body: body.value
    };
  }

  if (props.operation === OPERATION.ACTION) {
    return {
      method: HTTP_METHOD.POST, url: at(props.target?.actions?.[props.action || '']), body: actionInput.value ? body.value : undefined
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
    const res = await store.dispatch(`${ STORE.MANAGEMENT }/request`, {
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
    ref="root"
    class="write-flow"
    :class="{ fill }"
    data-testid="api-ui-write-flow"
  >
    <template v-if="stage === STAGE.EDIT">
      <LabeledSelect
        v-if="operation === OPERATION.CREATE && createTypes.length > 1"
        :label="t('internalApiUi.editor.createType', {}, true)"
        :options="createTypeOptions"
        :value="createType"
        data-testid="api-ui-create-type"
        @update:value="changeCreateType"
      />
      <LabeledSelect
        v-if="operation === OPERATION.PATCH"
        :label="t('internalApiUi.editor.patchTypeLabel', {}, true)"
        :options="patchTypeOptions"
        :value="patchType"
        data-testid="api-ui-patch-type"
        @update:value="changePatchType"
      />
      <Banner
        v-if="schemaError"
        color="warning"
        data-testid="api-ui-schema-error"
      >
        {{ t('internalApiUi.editor.schemaError', schemaError, true) }}
      </Banner>
      <Banner
        v-if="seedError"
        color="error"
        data-testid="api-ui-seed-error"
      >
        {{ t('internalApiUi.editor.seedError', { type: createType, message: seedError }, true) }}
      </Banner>
      <div
        v-if="preparing"
        class="preparing"
      >
        <Loading mode="relative" />
      </div>
      <BodyEditor
        v-else
        :key="editorKey"
        v-model:value="body"
        :json-only="operation === OPERATION.PATCH"
        :references="formReferences"
        :fields="bodySchema?.resourceFields"
        :operation="operation"
        :toolbar="toolbar"
        @update:valid="(valid) => bodyValid = valid"
        @update:view="(view) => editorView = view"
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
          :disabled="preparing || !bodyValid"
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
      :current-url="currentUrl"
      :title="title"
      :list-url="schema?.links?.collection"
      :close-when-done="closeWhenDone"
      @retry="send"
      @edit="stage = editable ? STAGE.EDIT : STAGE.PREVIEW"
      @reload="emit('close', true)"
      @close="emit('close', changed)"
      @done="emit('done')"
      @navigate="(url) => emit('navigate', url)"
      @open="(url) => emit('open', url)"
    />
  </div>
</template>

<style lang="scss" scoped>
// As tall as it needs, the page scrolling, with space below its buttons at the page's end. Filling the page's height
// instead for the JSON editor and the request preview, which scroll themselves
.write-flow {
  display: flex;
  flex-direction: column;
  gap: var(--gap-md);
  flex: none;
  padding-bottom: 20px;

  &.fill {
    flex: 1;
    min-height: 0;
    padding-bottom: 0;
  }

  .preparing {
    position: relative;
    min-height: 200px;
  }

  .actions {
    display: flex;
    justify-content: flex-end;
    gap: var(--gap);
  }
}
</style>
