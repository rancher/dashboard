<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { useStore } from 'vuex';
import { Banner } from '@components/Banner';
import { RcButton } from '@components/RcButton';
import Loading from '@shell/components/Loading.vue';
import RichTranslation from '@shell/components/RichTranslation.vue';
import { useI18n } from '@shell/composables/useI18n';
import { LOCAL_CLUSTER, MANAGEMENT } from '@shell/config/types';
import { STORE } from '@shell/store/store-types';
import { ROWS_PER_PAGE } from '@shell/store/prefs';
import paginationUtils from '@shell/utils/pagination-utils';
import { ucFirst } from '@shell/utils/string';
import { canViewInApi } from '../utils/view-in-api';
import { apiPathOf, apiRootOf, apiUrlOf, clusterOfRoot } from '../utils/api-url';
import { ApiBody, HTTP_METHOD } from '../types/api-request';
import { ApiSchema } from '../types/api-schema';
import {
  COLLECTION_MODE, CollectionMode, PAGE_SIZE_PARAM, PAGING_PARAMS, queryParams, withParams
} from '../utils/collection-query';
import { OPERATION, OfferedOperation, Operation } from '../types/operations';
import { EXCLUDE_PARAM, readSettings } from '../utils/settings';
import { OfferedView, RESOURCE_VIEW, ResourceView } from '../types/views';
import CollectionControls from './CollectionControls.vue';
import ExcludePaths from './ExcludePaths.vue';
import GlobalIntro from './GlobalIntro.vue';
import JsonView from './JsonView.vue';
import UrlBar from './UrlBar.vue';
import ViewActions from './ViewActions.vue';
import ViewSwitcher from './ViewSwitcher.vue';
import WriteFlow from './WriteFlow.vue';

const props = defineProps<{
  /** The api url to show (path and query), or '' for the introduction */
  url: string,
  /** Whether the tab's history has a url before / after this one */
  canGoBack?: boolean,
  canGoForward?: boolean,
  /** The tab's history, oldest first, and where in it the view is: the url input lists it */
  history?: string[],
  at?: number,
  /** In a slide-in panel: no heading or cluster switcher, and a write flow that succeeds is `done` */
  panel?: boolean,
}>();

const emit = defineEmits<{
  /** Go to an api url */
  navigate: [url: string],
  /** The same place, reworded (the default page size added): no new history entry */
  replace: [url: string],
  /** Open an api url in a new tab */
  open: [url: string],
  /** What the view shows, for its tab */
  title: [title: string | undefined],
  /** Through the tab's history */
  back: [],
  forward: [],
  /** To this entry of the tab's history */
  goTo: [index: number],
  /** A write flow's request succeeded, on a `panel` */
  done: [],
}>();

const store = useStore();
const { t } = useI18n(store);

const enabled = computed(() => canViewInApi(store.getters));

const apiUrl = computed(() => props.url);

// The url's path, without its leading `/` or its query
const apiPath = computed(() => props.url.split('?')[0].replace(/^\/+/, ''));

const apiRoot = computed(() => apiRootOf(`/${ apiPath.value }`));

// The path after the API root, e.g. `['configmaps', 'kube-system']` for `/v1/configmaps/kube-system`
const segments = computed(() => (apiRoot.value ? `/${ apiPath.value }`.slice(apiRoot.value.length).split('/').filter(Boolean) : []));

// The cluster a steve path is on: `local` for /v1
const steveCluster = computed(() => clusterOfRoot(apiRoot.value));

// The downstream (or `local`) cluster a `/k8s/clusters/<id>/v1` url is on
const urlCluster = computed(() => (apiRoot.value?.startsWith('/k8s/') ? steveCluster.value : undefined));

const loading = ref(false);
const body = ref<ApiBody>();
const rawText = ref<string>();
// Loading again what's already shown (a Refresh, or a write flow's changes), rather than a new url
const refreshing = computed(() => loading.value && !!(body.value || rawText.value));
const error = ref<{ status?: number, statusText?: string, message?: string }>();
const schema = ref<ApiSchema>();
// On a schemaDefinition page, the schema of the type it defines
const definedSchema = ref<ApiSchema>();
const references = ref<Record<string, string>>({});
const operation = ref<OfferedOperation>();
// The heading's place for a write flow's own controls
const toolbar = ref<HTMLElement>();
const side = ref<HTMLElement>();
const headingActions = ref<HTMLElement>();

// Responses that arrive after the user has moved on are dropped
let latestRequest = 0;

const request = (url: string) => store.dispatch(`${ STORE.MANAGEMENT }/request`, { url, redirectUnauthorized: false });

/**
 * A type's schema, or undefined: a type without one (404) or that the user can't read (403) is shown without it.
 * Any other failure is logged too
 *
 * @param type the schema's id
 * @returns the schema, or undefined
 */
function requestSchema(type: string): Promise<ApiSchema | undefined> {
  return request(`${ apiRoot.value }/schemas/${ type }`).catch((e: any) => {
    if (![403, 404].includes(e?._status)) {
      console.info(`internal-api-ui: the schema for ${ type } couldn't be fetched`, e); // eslint-disable-line no-console
    }

    return undefined;
  });
}

// Whether each downstream cluster's steve has its SQL cache (vai), asked once per cluster
const vaiClusters = ref<Record<string, boolean>>({});
const vaiChecks: Record<string, Promise<void>> = {};

function checkVai(): Promise<void> {
  const cluster = steveCluster.value;

  if (!cluster || cluster === LOCAL_CLUSTER) {
    return Promise.resolve();
  }

  // No `ui-sql-cache` feature (a 404) is a steve where it was removed because the cache is always on
  vaiChecks[cluster] = vaiChecks[cluster] || paginationUtils.isDownstreamSteveCacheEnabled({ dispatch: store.dispatch }, cluster)
    .catch((e: any) => {
      if (e?._status === 404) {
        return true;
      }

      console.info(`internal-api-ui: cluster ${ cluster }'s SQL cache couldn't be checked, so its collections get no filter, sort or page controls`, e); // eslint-disable-line no-console

      return false;
    })
    .then((vai: boolean) => {
      vaiClusters.value = { ...vaiClusters.value, [cluster]: !!vai };
    });

  return vaiChecks[cluster];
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

  const vai = steveCluster.value === LOCAL_CLUSTER ? true : vaiClusters.value[steveCluster.value as string];

  return vai === undefined ? undefined : (vai ? COLLECTION_MODE.STEVE_VAI : COLLECTION_MODE.STEVE_NO_VAI);
});

const pageSizeOptions = computed<number[]>(() => (store.getters['prefs/options'](ROWS_PER_PAGE) || []).map((size: any) => parseInt(size, 10)).filter((size: number) => size > 0));

// One segment after the root (`/v1/pods`, `/v3/users`) is always a collection
const typeCollectionPath = computed(() => segments.value.length === 1);

/**
 * Whether this is a steve list in one namespace (`/v1/<type>/<namespace>`): two segments, of a namespaced type. A
 * cluster-scoped type's two segments are a resource
 */
async function isNamespaceList(): Promise<boolean> {
  if (!steveCluster.value || segments.value.length !== 2 || pathView.value) {
    return false;
  }

  return !!(await requestSchema(segments.value[0]))?.attributes?.namespaced;
}

/**
 * This url with the user's page size added, when it isn't paged yet. A collection is never asked for unbounded
 */
function pagedUrl(url = apiUrl.value): string | undefined {
  const mode = collectionMode.value;

  if (!mode) {
    return undefined;
  }

  const params = queryParams(url).map(([key]) => key);

  if (PAGING_PARAMS[mode].some((param) => params.includes(param))) {
    return undefined;
  }

  const pageSize = parseInt(store.getters['prefs/get'](ROWS_PER_PAGE), 10) || 100;

  return withParams(url, { [PAGE_SIZE_PARAM[mode]]: pageSize });
}

// A steve resource or list: not its root, schemas or schema definitions
const excludable = computed(() => {
  if (!apiRoot.value || apiRoot.value === '/v3') {
    return false;
  }

  const [kind] = segments.value;

  return !!kind && kind !== 'schemas' && kind !== 'schemaDefinitions';
});

const excluding = computed(() => queryParams(apiUrl.value).some(([key]) => key === EXCLUDE_PARAM));

/**
 * The url with the user's excluded paths added, when it's a steve resource or list that names none of its own
 */
function excludedUrl(url: string): string {
  const paths = readSettings().exclude;

  if (!excludable.value || !paths.length || queryParams(url).some(([key]) => key === EXCLUDE_PARAM)) {
    return url;
  }

  return withParams(url, { [EXCLUDE_PARAM]: paths });
}

/**
 * An edit sends the whole resource back, so one shown without some of its paths is fetched again with them all
 */
async function chooseOperation(chosen: OfferedOperation) {
  const self = body.value?.links?.self;

  if (chosen.operation !== OPERATION.EDIT || !excluding.value || !self) {
    operation.value = chosen;

    return;
  }

  const requestId = latestRequest;

  try {
    const target = await request(apiPathOf(self));

    if (requestId === latestRequest) {
      operation.value = { ...chosen, target };
    }
  } catch (e: any) {
    if (requestId === latestRequest) {
      error.value = e?._status ? { status: e._status, statusText: e._statusText } : { message: e?.message || String(e) };
    }
  }
}

/**
 * Go to an api url, or a norman link whatever its host
 */
function navigate(url: string) {
  const target = apiUrlOf(apiPathOf(url));

  if (target) {
    emit('navigate', target);
  }
}

/**
 * The schema of the response's type: what can be done with it
 */
function loadTypeSchema(response: ApiBody): Promise<ApiSchema | undefined> {
  const type = response?.type === 'collection' ? response.resourceType : response?.type;

  if (!type || !apiRoot.value) {
    return Promise.resolve(undefined);
  }

  return requestSchema(type);
}

/**
 * The collection urls of the types the type's schema references (`reference[cluster]`), to link those values. They only
 * add links, so the response is shown without waiting for them
 */
async function loadReferences(typeSchema: ApiSchema | undefined, requestId: number) {
  const referenced: Record<string, string> = {};

  for (const [field, def] of Object.entries(typeSchema?.resourceFields || {})) {
    const refType = def?.type?.match(/^(?:array\[)?reference\[(?:.*\/)?([^\]/]+)\]/)?.[1];

    if (refType) {
      referenced[field] = refType;
    }
  }

  const collections: Record<string, string> = {};

  await Promise.all(Array.from(new Set(Object.values(referenced))).map(async(refType) => {
    const refSchema = await requestSchema(refType);

    if (refSchema?.links?.collection) {
      collections[refType] = refSchema.links.collection;
    }
  }));

  if (requestId !== latestRequest) {
    return;
  }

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

  const [kind, type, ...rest] = segments.value;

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


/**
 * `request` wraps a body that isn't JSON as `{ data: <text> }`, so show that as the text it was
 */
function showBody(response: ApiBody) {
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

  try {
    const response = await request(apiUrl.value);

    if (requestId !== latestRequest) {
      return;
    }

    // A collection the path didn't show (norman's nested ones, e.g. a cluster's nodes, which norman caps at 1000) is paged
    // once its response says what it is
    if (response?.type === 'collection' && pathView.value?.view !== RESOURCE_VIEW.ROOT) {
      await checkVai();

      if (requestId !== latestRequest) {
        return;
      }

      const paged = pagedUrl();

      if (paged) {
        emit('replace', paged);

        return;
      }
    }

    // Shown together with its type's schema (and on a schema definition, the defined type's), so the views, operations
    // and links don't arrive after it
    const definedType = pathView.value?.view === RESOURCE_VIEW.SCHEMA_DEFINITION ? pathView.value.type : undefined;
    const [typeSchema, defined] = await Promise.all([
      loadTypeSchema(response),
      definedType ? requestSchema(definedType) : undefined,
    ]);

    if (requestId !== latestRequest) {
      return;
    }

    schema.value = typeSchema;
    definedSchema.value = defined;
    showBody(response);
    loadReferences(typeSchema, requestId);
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
  const inStore = apiRoot.value === '/v3' ? STORE.RANCHER : STORE.MANAGEMENT;
  const storeSchema = store.getters[`${ inStore }/schemaFor`](type);

  return ucFirst(storeSchema ? store.getters['type-map/labelFor'](storeSchema, count) : type);
}

// A steve list in one namespace: /v1/<type>/<namespace>
const listNamespace = computed(() => {
  if (body.value?.type !== 'collection' || !apiRoot.value || apiRoot.value === '/v3') {
    return undefined;
  }

  return segments.value[1];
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

  if (urlCluster.value) {
    const cluster = store.getters[`${ STORE.MANAGEMENT }/byId`](MANAGEMENT.CLUSTER, urlCluster.value)?.nameDisplay || urlCluster.value;

    out = t('internalApiUi.title.inCluster', { title: out, cluster }, true);
  }

  return out;
});

// While a write flow is open the heading says what it does, e.g. "Create: ConfigMaps". The tab keeps the title
const heading = computed(() => {
  const open = operation.value;

  if (!open || !title.value) {
    return title.value;
  }

  const verb = open.operation === OPERATION.ACTION ? open.action : t(`internalApiUi.operation.${ open.operation }`, {}, true);

  return t('internalApiUi.title.operation', { operation: verb, title: title.value }, true);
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

// What a response starts folded to: its fields, but a list's items or a schema definition's definitions. A root starts open
const foldExcept = computed<string[] | undefined>(() => {
  switch (currentView.value?.view) {
  case RESOURCE_VIEW.RESOURCE:
  case RESOURCE_VIEW.SCHEMA:
    return [];
  case RESOURCE_VIEW.LIST:
    return ['data'];
  case RESOURCE_VIEW.SCHEMA_DEFINITION:
    return ['definitions'];
  default:
    return undefined;
  }
});

/**
 * The other views of the page's type (its list, schema and schemaDefinition), or a root's schema list
 */
const views = computed<OfferedView[]>(() => {
  const current = currentView.value;

  if (!current || !apiRoot.value) {
    return [];
  }

  if (current.view === RESOURCE_VIEW.ROOT) {
    return [{ view: RESOURCE_VIEW.SCHEMAS, url: `${ apiRoot.value }/schemas` }];
  }

  const typeSchema = current.view === RESOURCE_VIEW.SCHEMA ? body.value : (current.view === RESOURCE_VIEW.SCHEMA_DEFINITION ? definedSchema.value : schema.value);
  const collection = typeSchema?.links?.collection;
  // schemaDefinitions are steve only
  const steve = apiRoot.value !== '/v3';
  // A schema's own schema (and definition) only describes schemas: not offered from a schema or the schema list
  const describesSchemas = (view: ResourceView) => current.type === 'schema' && current.view !== view;

  const offered: [ResourceView, string | undefined][] = [
    [RESOURCE_VIEW.RESOURCE, current.view === RESOURCE_VIEW.RESOURCE ? apiUrl.value : undefined],
    [RESOURCE_VIEW.LIST, collection ? apiUrlOf(apiPathOf(collection)) : undefined],
    [RESOURCE_VIEW.SCHEMA, describesSchemas(RESOURCE_VIEW.SCHEMA) ? undefined : `${ apiRoot.value }/schemas/${ current.type }`],
    [RESOURCE_VIEW.SCHEMA_DEFINITION, steve && !describesSchemas(RESOURCE_VIEW.SCHEMA_DEFINITION) ? `${ apiRoot.value }/schemaDefinitions/${ current.type }` : undefined],
  ];

  return offered.filter((entry): entry is [ResourceView, string] => !!entry[1]).map(([view, url]) => ({ view, url }));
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

// The side column, when it has something to hold. Never during a write flow, which takes the whole width
const hasSide = computed(() => !!(body.value || error.value || rawText.value) && !operation.value &&
  (!!operations.value.length || excludable.value || (showCollectionControls.value && !!collectionMode.value)));

// The url typed again is a refresh, the introduction's has nothing to refresh
function go(url: string) {
  if (url === apiUrl.value) {
    if (url) {
      load();
    }
  } else {
    emit('navigate', url);
  }
}

// Focus goes back to the operations the flow replaced, once a refresh has finished: the side is inert while it runs
async function closeOperation(changed: boolean) {
  operation.value = undefined;

  if (changed) {
    await load();
  }

  await nextTick();
  side.value?.querySelector<HTMLElement>('[data-testid="api-ui-actions"] button, [data-testid="api-ui-operation"]')?.focus();
}

/**
 * The heading row is inert (and Refresh disabled) while a request runs, which drops a keyboard user's focus to the page.
 * It goes back to the control they used once the request is done, or the row's first one if that one was re-rendered.
 * Watched before the DOM updates, so the control still has the focus when it's taken
 */
let focusBeforeLoad: HTMLElement | null = null;

watch(loading, async(on) => {
  if (on) {
    const active = document.activeElement;

    focusBeforeLoad = active instanceof HTMLElement && headingActions.value?.contains(active) ? active : null;

    return;
  }

  const before = focusBeforeLoad;

  focusBeforeLoad = null;
  await nextTick();

  // Nothing to do unless the focus is still where `inert` left it
  if (!before || (document.activeElement && document.activeElement !== document.body)) {
    return;
  }

  (before.isConnected ? before : headingActions.value?.querySelector<HTMLElement>('button:not([disabled])'))?.focus();
});

// After the url watcher has cleared the old response: before it, a new url's title is made from the old response
// A panel's title is its heading, which it doesn't show itself
watch(() => (props.panel ? heading.value : title.value), (neu) => emit('title', neu), { immediate: true, flush: 'post' });

// The title's cluster name, as only a page of clusters may be in the store
watch(urlCluster, (id) => {
  if (id && !store.getters[`${ STORE.MANAGEMENT }/byId`](MANAGEMENT.CLUSTER, id)) {
    store.dispatch(`${ STORE.MANAGEMENT }/find`, { type: MANAGEMENT.CLUSTER, id }).catch((e: any) => {
      // The title then shows the cluster's id
      console.info(`internal-api-ui: cluster ${ id } couldn't be fetched for its name`, e); // eslint-disable-line no-console
    });
  }
}, { immediate: true });

watch([apiUrl, enabled], async() => {
  const watchId = ++latestRequest;

  body.value = undefined;
  rawText.value = undefined;
  error.value = undefined;
  schema.value = undefined;
  definedSchema.value = undefined;
  references.value = {};
  operation.value = undefined;
  loading.value = false;

  if (!enabled.value || !apiPath.value) {
    return;
  }

  loading.value = true;

  // A collection the path shows is paged before it's requested, so needs the paging mode first. Any other url goes now,
  // the check alongside
  const vaiChecked = checkVai();
  const collectionPath = typeCollectionPath.value || await isNamespaceList();

  if (collectionPath) {
    await vaiChecked;
  }

  if (watchId !== latestRequest) {
    return;
  }

  const url = excludedUrl((collectionPath && pagedUrl()) || apiUrl.value);

  if (url !== apiUrl.value) {
    emit('replace', url);

    return;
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

    <UrlBar
      v-if="enabled"
      :url="apiUrl"
      :can-go-back="canGoBack"
      :can-go-forward="canGoForward"
      :history="history"
      :at="at"
      :hide-cluster-switcher="panel"
      @go="go"
      @back="emit('back')"
      @forward="emit('forward')"
      @go-to="(index) => emit('goTo', index)"
    />

    <GlobalIntro
      v-if="enabled && !apiPath"
      @navigate="navigate"
      @open="(url) => emit('open', url)"
    />

    <template v-else-if="enabled">
      <!-- No visible title: the tab (or the panel's header) names what's shown. The page still needs a heading -->
      <h1
        v-if="!panel"
        class="sr-only"
        data-testid="api-ui-heading"
      >
        {{ title || apiUrl }}
      </h1>
      <!-- Across both columns, so the side starts level with the response -->
      <div class="heading">
        <div
          ref="headingActions"
          class="heading-actions"
          :class="{ refreshing }"
          :inert="refreshing || undefined"
        >
          <ViewSwitcher
            :views="operation ? [] : views"
            :current-view="currentView?.view"
            @view="navigate"
          />
          <!-- Once the first response is in, so it doesn't show before what it refreshes -->
          <RcButton
            v-if="(body || error || rawText) && !operation"
            v-clean-tooltip="t('internalApiUi.header.refresh', {}, true)"
            variant="multiAction"
            size="medium"
            data-testid="api-ui-refresh"
            :left-icon="loading ? undefined : 'refresh'"
            :disabled="loading"
            :aria-label="t('internalApiUi.header.refresh', {}, true)"
            @click="load"
          >
            <template
              v-if="loading"
              #before
            >
              <i
                class="icon icon-spinner icon-spin"
                aria-hidden="true"
              />
            </template>
          </RcButton>
        </div>
        <!-- A write flow's editor puts its Form / JSON switch here -->
        <div
          ref="toolbar"
          class="toolbar"
        />
      </div>

      <div
        class="view"
        :class="{ 'one-column': !hasSide }"
      >
        <div class="main">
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
            class="m-0"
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
            :current-url="apiUrl"
            :title="title"
            :toolbar="toolbar"
            :api-root="apiRoot"
            :namespace="listNamespace"
            :references="references"
            :close-when-done="panel"
            @close="closeOperation"
            @done="emit('done')"
            @navigate="navigate"
            @open="(url) => emit('open', url)"
          />
          <!-- A Refresh keeps the response on screen, under the loading indicator -->
          <div
            v-else-if="body || rawText"
            class="viewer"
          >
            <JsonView
              v-if="body"
              fill
              :data="body"
              :api-root="apiRoot"
              :schema-id="schema?.id"
              :references="references"
              :fold-except="foldExcept"
              link-actions
              @action="(action, target) => operation = { operation: OPERATION.ACTION, action, target }"
              @navigate="navigate"
              @open="(url) => emit('open', url)"
            />
            <pre
              v-else
              class="raw"
              data-testid="api-ui-raw"
            >{{ rawText }}</pre>
            <div
              v-if="refreshing"
              data-testid="api-ui-refreshing"
            >
              <Loading mode="relative" />
            </div>
          </div>
        </div>

        <!-- What can be done with the view, once the first response is in -->
        <aside
          v-if="hasSide"
          ref="side"
          class="side"
          :class="{ refreshing }"
          :inert="refreshing || undefined"
          data-testid="api-ui-side"
        >
          <ViewActions
            v-if="operations.length"
            :operations="operations"
            @operation="chooseOperation"
          />

          <ExcludePaths
            v-if="excludable"
            :api-url="apiUrl"
            @navigate="navigate"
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
        </aside>
      </div>
    </template>
  </div>
</template>

<style lang="scss" scoped>
// The tab's height, which the response fills and scrolls inside. Anything taller than it (a write flow, a long sidebar)
// overflows and the page scrolls as before
.api-ui {
  display: flex;
  flex-direction: column;
  gap: var(--gap-md);
  flex: 1;
  min-height: 0;

  .heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: var(--gap-md);
    // Its buttons' height, kept while there are no buttons yet, so the view doesn't move when they arrive
    min-height: 32px;
  }

  // Disabled (inert) while the view reloads
  .refreshing {
    opacity: 0.5;
  }

  .heading-actions {
    display: flex;
    align-items: center;
    gap: var(--gap);
  }

  .view {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: minmax(0, 1fr) 320px;
    grid-template-rows: minmax(0, 1fr);
    gap: var(--gap-md);

    &.one-column {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  .main, .side {
    display: flex;
    flex-direction: column;
    gap: var(--gap-md);
    min-width: 0;
    min-height: 0;
  }

  // As the Apps & Marketplace Charts page's filter panel (`FilterPanel.vue`). Down to the bottom, as the response is,
  // its controls scrolling inside it when they're taller
  .side {
    overflow-y: auto;
    padding: 16px;
    border-radius: 6px;
    background: var(--sortable-table-header-bg);
  }

  // Left of the write flow's Form / JSON switch
  .toolbar {
    margin-left: auto;
  }

  // Too narrow for two columns: the controls go above the view, and the page grows with the response
  @media (max-width: 1000px) {
    .view {
      grid-template-columns: minmax(0, 1fr);
      grid-template-rows: auto;
    }

    .side {
      order: -1;
    }
  }

  // The new url's loading indicator fills the viewer's place, as the response will
  .loading {
    position: relative;
    flex: 1;
    min-height: 200px;
  }

  // Holds the response, and the loading indicator over it while it's refreshed
  .viewer {
    position: relative;
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
  }

  .raw {
    white-space: pre-wrap;
    word-break: break-all;
  }
}
</style>
