<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useStore } from 'vuex';
import { Banner } from '@components/Banner';
import Loading from '@shell/components/Loading.vue';
import RichTranslation from '@shell/components/RichTranslation.vue';
import { useI18n } from '@shell/composables/useI18n';
import { MANAGEMENT } from '@shell/config/types';
import { ROWS_PER_PAGE } from '@shell/store/prefs';
import paginationUtils from '@shell/utils/pagination-utils';
import { ucFirst } from '@shell/utils/string';
import { canViewInApi } from '@shell/utils/view-in-api';
import { API_UI_CONTEXT, ApiUiContext } from './contexts';
import { apiPathOf, apiRootOf, pageForApiUrl } from './api-url';
import { HTTP_METHOD } from './api-request';
import {
  COLLECTION_MODE, CollectionMode, PAGE_SIZE_PARAM, PAGING_PARAMS, queryParams, withParams
} from './collection-query';
import { OPERATION, OfferedOperation, Operation } from './operations';
import { OfferedView, RESOURCE_VIEW, ResourceView } from './views';
import CollectionControls from './CollectionControls.vue';
import GlobalIntro from './GlobalIntro.vue';
import HeaderBar from './HeaderBar.vue';
import JsonView from './JsonView.vue';
import WriteFlow from './WriteFlow.vue';

const props = defineProps<{
  context: ApiUiContext
}>();

const store = useStore();
const route = useRoute();
const router = useRouter();
const { t } = useI18n(store);

const enabled = computed(() => canViewInApi(store.getters));

const apiPath = computed(() => {
  const segments = route.params.apiPath;

  return Array.isArray(segments) ? segments.join('/') : segments || '';
});

// Taken from the full path rather than `route.query`, so repeated params (several `filter`) keep their order and encoding
const apiUrl = computed(() => {
  const { search } = new URL(route.fullPath, window.location.origin);

  return `/${ apiPath.value }${ search }`;
});

const apiRoot = computed(() => apiRootOf(`/${ apiPath.value }`));

const routeClusterId = computed(() => route.params.cluster as string);

const clusterMismatch = computed(() => {
  if (props.context !== API_UI_CONTEXT.CLUSTER || !apiPath.value) {
    return false;
  }

  return apiPath.value.match(/^k8s\/clusters\/([^/]+)\//)?.[1] !== routeClusterId.value;
});

const loading = ref(false);
const body = ref<any>();
const rawText = ref<string>();
const error = ref<{ status?: number, statusText?: string, message?: string }>();
const schema = ref<any>();
// On a schemaDefinition page, the schema of the type it defines
const definedSchema = ref<any>();
const references = ref<Record<string, string>>({});
const operation = ref<OfferedOperation>();

// Responses that arrive after the user has moved on are dropped
let latestRequest = 0;

const request = (url: string) => store.dispatch('management/request', { url, redirectUnauthorized: false });

// The cluster a steve path is on: `local` for /v1
const steveCluster = computed(() => (!apiRoot.value || apiRoot.value === '/v3' ? undefined : apiRoot.value.match(/^\/k8s\/clusters\/([^/]+)\/v1$/)?.[1] || 'local'));

// Whether each downstream cluster's steve has its SQL cache (vai), asked once per cluster
const vaiClusters = ref<Record<string, boolean>>({});

async function checkVai() {
  const cluster = steveCluster.value;

  if (!cluster || cluster === 'local' || cluster in vaiClusters.value) {
    return;
  }

  // No `ui-sql-cache` feature (a 404) is a steve where it was removed because the cache is always on
  const vai = await paginationUtils.isDownstreamSteveCacheEnabled({ dispatch: store.dispatch }, cluster).catch((e: any) => e?._status === 404);

  vaiClusters.value = { ...vaiClusters.value, [cluster]: !!vai };
}

/**
 * How this API's collections page, filter and sort. Upstream steve always has its SQL cache (the shell's `ui-sql-cache`
 * note); a downstream cluster is asked, as the dashboard does (`checkVai`). Undefined until it has answered
 */
const collectionMode = computed<CollectionMode | undefined>(() => {
  if (!apiRoot.value) {
    return undefined;
  }

  if (apiRoot.value === '/v3') {
    return COLLECTION_MODE.NORMAN;
  }

  const vai = steveCluster.value === 'local' ? true : vaiClusters.value[steveCluster.value as string];

  return vai === undefined ? undefined : (vai ? COLLECTION_MODE.STEVE_VAI : COLLECTION_MODE.STEVE_NO_VAI);
});

const pageSizeOptions = computed<number[]>(() => (store.getters['prefs/options'](ROWS_PER_PAGE) || []).map((size: any) => parseInt(size, 10)).filter((size: number) => size > 0));

// One segment after the root (`/v1/pods`, `/v3/users`) is always a collection
const typeCollectionPath = computed(() => !!apiRoot.value && `/${ apiPath.value }`.slice(apiRoot.value.length).split('/').filter(Boolean).length === 1);

/**
 * This url's page with the user's page size added, when it isn't paged yet. A collection is never asked for unbounded
 */
function pagedPage(): string | undefined {
  const mode = collectionMode.value;

  if (!mode) {
    return undefined;
  }

  const params = queryParams(apiUrl.value).map(([key]) => key);

  if (PAGING_PARAMS[mode].some((param) => params.includes(param))) {
    return undefined;
  }

  const pageSize = parseInt(store.getters['prefs/get'](ROWS_PER_PAGE), 10) || 100;

  return pageForApiUrl(withParams(apiUrl.value, { [PAGE_SIZE_PARAM[mode]]: pageSize }), props.context, routeClusterId.value);
}

/**
 * Open an API url (or a norman link, whatever its host) on this page
 */
function navigate(url: string) {
  const page = pageForApiUrl(apiPathOf(url, props.context, routeClusterId.value), props.context, routeClusterId.value);

  if (page) {
    router.push(page);
  }
}

/**
 * The schema of the response's type (what can be done with it), and the collection urls of the types it references
 * (`reference[cluster]`), to link those values
 */
async function loadSchema(response: any, requestId: number) {
  const type = response?.type === 'collection' ? response.resourceType : response?.type;

  if (!type || !apiRoot.value) {
    return;
  }

  const typeSchema = await request(`${ apiRoot.value }/schemas/${ type }`).catch(() => undefined);
  const referenced: Record<string, string> = {};

  for (const [field, def] of Object.entries<any>(typeSchema?.resourceFields || {})) {
    const refType = def?.type?.match(/^(?:array\[)?reference\[(?:.*\/)?([^\]/]+)\]/)?.[1];

    if (refType) {
      referenced[field] = refType;
    }
  }

  const collections: Record<string, string> = {};

  await Promise.all([...new Set(Object.values(referenced))].map(async(refType) => {
    const refSchema = await request(`${ apiRoot.value }/schemas/${ refType }`).catch(() => undefined);

    if (refSchema?.links?.collection) {
      collections[refType] = refSchema.links.collection;
    }
  }));

  if (requestId !== latestRequest) {
    return;
  }

  schema.value = typeSchema;
  references.value = Object.fromEntries(Object.entries(referenced)
    .filter(([, refType]) => collections[refType])
    .map(([field, refType]) => [field, collections[refType]]));
}

/**
 * The view a page is from its path, where the response can't say: a schema's `type` is `schema`, not the type it describes
 */
const pathView = computed<{ view: ResourceView, type?: string } | undefined>(() => {
  if (!apiRoot.value) {
    return undefined;
  }

  const [kind, type, ...rest] = `/${ apiPath.value }`.slice(apiRoot.value.length).split('/').filter(Boolean);

  if (!kind) {
    return { view: RESOURCE_VIEW.ROOT };
  }

  if (type && !rest.length) {
    if (kind === 'schemas') {
      return { view: RESOURCE_VIEW.SCHEMA, type };
    }

    if (kind === 'schemaDefinitions') {
      return { view: RESOURCE_VIEW.SCHEMA_DEFINITION, type };
    }
  }

  return undefined;
});

async function loadDefinedSchema(type: string, requestId: number) {
  const typeSchema = await request(`${ apiRoot.value }/schemas/${ type }`).catch(() => undefined);

  if (requestId === latestRequest) {
    definedSchema.value = typeSchema;
  }
}

/**
 * `request` wraps a body that isn't JSON as `{ data: <text> }`, so show that as the text it was
 */
function showBody(response: any) {
  if (/json/.test(response?._headers?.['content-type'] || '')) {
    body.value = response;
    rawText.value = undefined;
  } else {
    body.value = undefined;
    rawText.value = typeof response?.data === 'string' ? response.data : undefined;
  }
}

async function load() {
  const requestId = ++latestRequest;

  loading.value = true;
  error.value = undefined;
  references.value = {};

  try {
    const response = await request(apiUrl.value);

    if (requestId !== latestRequest) {
      return;
    }

    // A collection the path didn't show (a steve list in one namespace) is paged once its response says what it is
    if (response?.type === 'collection' && pathView.value?.view !== RESOURCE_VIEW.ROOT) {
      const paged = pagedPage();

      if (paged) {
        router.replace(paged);

        return;
      }
    }

    showBody(response);
    loadSchema(response, requestId);

    if (pathView.value?.view === RESOURCE_VIEW.SCHEMA_DEFINITION && pathView.value.type) {
      loadDefinedSchema(pathView.value.type, requestId);
    }
  } catch (e: any) {
    if (requestId !== latestRequest) {
      return;
    }

    // An API error carries its response (`_status`, body); a transport error doesn't
    if (e?._status) {
      showBody(e);
      error.value = { status: e._status, statusText: e._statusText };
    } else {
      error.value = { message: e?.message || String(e) };
    }
  } finally {
    if (requestId === latestRequest) {
      loading.value = false;
    }
  }
}

/**
 * The type's label from the dashboard's type map, when the store for this API knows the type
 */
function typeLabel(type: string, count: number): string {
  const inStore = props.context === API_UI_CONTEXT.CLUSTER ? 'cluster' : (apiRoot.value === '/v3' ? 'rancher' : 'management');
  const storeSchema = store.getters[`${ inStore }/schemaFor`](type);

  return ucFirst(storeSchema ? store.getters['type-map/labelFor'](storeSchema, count) : type);
}

// A steve list in one namespace: /v1/<type>/<namespace>
const listNamespace = computed(() => {
  if (body.value?.type !== 'collection' || !apiRoot.value || apiRoot.value === '/v3') {
    return undefined;
  }

  return `/${ apiPath.value }`.slice(apiRoot.value.length).split('/')[2] || undefined;
});

/**
 * What the user can do with this response. The schema says what the API supports; the response's own links say what
 * this user may do. Steve leaves out links the user can't use. Norman doesn't, so norman can offer what then gets a 403.
 * Actions are the ones the response lists in its `actions`: those this user can run on it now
 */
const operations = computed<OfferedOperation[]>(() => {
  const response = body.value;

  if (!schema.value || !response || error.value) {
    return [];
  }

  const actions: OfferedOperation[] = Object.keys(response.actions || {}).sort().map((action) => ({ operation: OPERATION.ACTION, action }));

  if (response.type === 'collection') {
    const collectionMethods: string[] = schema.value.collectionMethods || [];

    // `createTypes` is only there for users who may create
    const create = collectionMethods.includes(HTTP_METHOD.POST) && Object.keys(response.createTypes || {}).length ? [{ operation: OPERATION.CREATE }] : [];

    return [...create, ...actions];
  }

  const resourceMethods: string[] = schema.value.resourceMethods || [];
  const offered: [Operation, string, string][] = [
    [OPERATION.EDIT, HTTP_METHOD.PUT, 'update'],
    [OPERATION.PATCH, HTTP_METHOD.PATCH, 'patch'],
    [OPERATION.DELETE, HTTP_METHOD.DELETE, 'remove'],
  ];

  return [
    ...offered.filter(([, method, link]) => resourceMethods.includes(method) && response.links?.[link]).map(([operation]) => ({ operation })),
    ...actions,
  ];
});

const title = computed(() => {
  const response = body.value;

  if (!response?.type || error.value) {
    return undefined;
  }

  let out: string;

  if (response.type === 'collection') {
    const types = typeLabel(response.resourceType, 2);

    out = listNamespace.value ? t('internalApiUi.title.collectionInNamespace', { types, namespace: listNamespace.value }, true) : types;
  } else {
    const type = typeLabel(response.type, 1);
    const name = response.metadata?.name || response.name || response.id;
    const namespace = response.metadata?.namespace || response.namespaceId;

    out = t(namespace ? 'internalApiUi.title.resourceInNamespace' : 'internalApiUi.title.resource', {
      type, name, namespace
    }, true);
  }

  if (props.context === API_UI_CONTEXT.CLUSTER) {
    const cluster = store.getters['management/byId'](MANAGEMENT.CLUSTER, routeClusterId.value)?.nameDisplay || routeClusterId.value;

    out = t('internalApiUi.title.inCluster', { title: out, cluster }, true);
  }

  return out;
});

const currentView = computed<{ view: ResourceView, type?: string } | undefined>(() => {
  const response = body.value;

  if (!response?.type || error.value) {
    return undefined;
  }

  if (pathView.value) {
    return pathView.value;
  }

  return response.type === 'collection' ? { view: RESOURCE_VIEW.LIST, type: response.resourceType } : { view: RESOURCE_VIEW.RESOURCE, type: response.type };
});

/**
 * The other views of the page's type (its list, schema and schemaDefinition), or a root's schema list
 */
const views = computed<OfferedView[]>(() => {
  const current = currentView.value;

  if (!current || !apiRoot.value) {
    return [];
  }

  const pageFor = (path: string) => pageForApiUrl(path, props.context, routeClusterId.value);

  if (current.view === RESOURCE_VIEW.ROOT) {
    const page = pageFor(`${ apiRoot.value }/schemas`);

    return page ? [{ view: RESOURCE_VIEW.SCHEMAS, page }] : [];
  }

  const typeSchema = current.view === RESOURCE_VIEW.SCHEMA ? body.value : (current.view === RESOURCE_VIEW.SCHEMA_DEFINITION ? definedSchema.value : schema.value);
  const collection = typeSchema?.links?.collection;
  // schemaDefinitions are steve only
  const steve = apiRoot.value !== '/v3';

  const offered: [ResourceView, string | undefined][] = [
    [RESOURCE_VIEW.RESOURCE, current.view === RESOURCE_VIEW.RESOURCE ? route.fullPath : undefined],
    [RESOURCE_VIEW.LIST, collection ? pageFor(apiPathOf(collection, props.context, routeClusterId.value)) : undefined],
    [RESOURCE_VIEW.SCHEMA, pageFor(`${ apiRoot.value }/schemas/${ current.type }`)],
    [RESOURCE_VIEW.SCHEMA_DEFINITION, steve ? pageFor(`${ apiRoot.value }/schemaDefinitions/${ current.type }`) : undefined],
  ];

  return offered.filter((entry): entry is [ResourceView, string] => !!entry[1]).map(([view, page]) => ({ view, page }));
});

/**
 * A collection's filter, sort and page controls: on norman's paged collections and vai backed ones (they have a
 * `revision`, which steve lists that aren't vai backed, such as its schemas, don't; vai leaves out a `count` of 0), or
 * the note that steve without vai has none
 */
const showCollectionControls = computed(() => {
  const response = body.value;

  if (operation.value || pathView.value?.view === RESOURCE_VIEW.ROOT) {
    return false;
  }

  // vai refuses a filter or sort it can't use (a field it doesn't index): keep the controls so it can be changed
  if (error.value) {
    return collectionMode.value === COLLECTION_MODE.STEVE_VAI && queryParams(apiUrl.value).some(([key]) => key === 'filter' || key === 'sort');
  }

  if (response?.type !== 'collection') {
    return false;
  }

  switch (collectionMode.value) {
  case COLLECTION_MODE.NORMAN:
    return !!response.pagination;
  case COLLECTION_MODE.STEVE_VAI:
    return response.revision !== undefined;
  case COLLECTION_MODE.STEVE_NO_VAI:
    return true;
  default:
    return false;
  }
});

function closeOperation(changed: boolean) {
  operation.value = undefined;

  if (changed) {
    load();
  }
}

watch([apiUrl, enabled, clusterMismatch], async() => {
  const watchId = ++latestRequest;

  body.value = undefined;
  rawText.value = undefined;
  error.value = undefined;
  schema.value = undefined;
  definedSchema.value = undefined;
  operation.value = undefined;
  loading.value = false;

  if (!enabled.value || clusterMismatch.value) {
    return;
  }

  if (!apiPath.value) {
    if (props.context === API_UI_CONTEXT.CLUSTER) {
      const root = pageForApiUrl(`/k8s/clusters/${ routeClusterId.value }/v1`, props.context, routeClusterId.value);

      if (root) {
        router.replace(root);
      }
    }

    return;
  }

  await checkVai();

  if (watchId !== latestRequest) {
    return;
  }

  if (typeCollectionPath.value) {
    const paged = pagedPage();

    if (paged) {
      router.replace(paged);

      return;
    }
  }

  load();
}, { immediate: true });
</script>

<template>
  <div class="api-ui">
    <Banner
      v-if="!enabled"
      color="warning"
      data-testid="api-ui-disabled"
    >
      <RichTranslation
        k="internalApiUi.disabled"
        tag="span"
      >
        <template #prefsLink="{ content }">
          <router-link :to="{ name: 'prefs' }">
            {{ content }}
          </router-link>
        </template>
      </RichTranslation>
    </Banner>

    <Banner
      v-else-if="clusterMismatch"
      color="error"
      data-testid="api-ui-cluster-mismatch"
    >
      {{ t('internalApiUi.clusterMismatch', { cluster: routeClusterId, path: apiUrl }, true) }}
    </Banner>

    <GlobalIntro v-else-if="!apiPath && context === API_UI_CONTEXT.GLOBAL" />

    <template v-else-if="apiPath">
      <HeaderBar
        :title="title"
        :url="apiUrl"
        :loading="loading"
        :operations="operation ? [] : operations"
        :views="operation ? [] : views"
        :current-view="currentView?.view"
        @reload="load"
        @operation="(chosen) => operation = chosen"
        @view="(page) => router.push(page)"
      />

      <CollectionControls
        v-if="showCollectionControls && collectionMode"
        :mode="collectionMode"
        :response="error ? undefined : body"
        :api-url="apiUrl"
        :page-size-options="pageSizeOptions"
        :collection-filters="schema?.collectionFilters"
        @navigate="navigate"
      />

      <div
        v-if="loading && !body"
        class="loading"
        data-testid="api-ui-loading"
      >
        <Loading mode="relative" />
      </div>

      <Banner
        v-if="error"
        color="error"
        data-testid="api-ui-error"
      >
        <template v-if="error.status">
          {{ t('internalApiUi.error.status', { status: error.status, statusText: error.statusText || '' }, true) }}
        </template>
        <template v-else>
          {{ t('internalApiUi.error.transport', { message: error.message }, true) }}
        </template>
      </Banner>

      <WriteFlow
        v-if="operation && body"
        :operation="operation.operation"
        :action="operation.action"
        :target="operation.target || body"
        :schema="schema"
        :context="context"
        :cluster-id="routeClusterId"
        :api-root="apiRoot"
        :namespace="listNamespace"
        :references="references"
        @close="closeOperation"
      />
      <JsonView
        v-else-if="body"
        :data="body"
        :context="context"
        :cluster-id="routeClusterId"
        :api-root="apiRoot"
        :schema-id="schema?.id"
        :references="references"
        link-actions
        @action="(action, target) => operation = { operation: OPERATION.ACTION, action, target }"
      />
      <pre
        v-else-if="rawText"
        class="raw"
        data-testid="api-ui-raw"
      >{{ rawText }}</pre>
    </template>
  </div>
</template>

<style lang="scss" scoped>
.api-ui {
  display: flex;
  flex-direction: column;
  gap: var(--gap-md);

  .loading {
    position: relative;
    min-height: 200px;
  }

  .raw {
    white-space: pre-wrap;
    word-break: break-all;
  }
}
</style>
