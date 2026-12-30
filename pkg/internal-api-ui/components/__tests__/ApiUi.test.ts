import { flushPromises, RouterLinkStub, shallowMount, VueWrapper } from '@vue/test-utils';
import { defineComponent, h } from 'vue';
import { ROWS_PER_PAGE, VIEW_IN_API } from '@shell/store/prefs';
import { SETTINGS_STORAGE_KEY } from '../../utils/settings';
import ApiUi from '../ApiUi.vue';
import CollectionControls from '../CollectionControls.vue';
import ExcludePaths from '../ExcludePaths.vue';
import GlobalIntro from '../GlobalIntro.vue';
import UrlBar from '../UrlBar.vue';
import ViewActions from '../ViewActions.vue';
import ViewSwitcher from '../ViewSwitcher.vue';
import WriteFlow from '../WriteFlow.vue';

jest.mock('vuex', () => ({
  ...jest.requireActual('vuex'),
  useStore: () => mockStore,
}));

jest.mock('@shell/composables/useI18n', () => ({ useI18n: () => ({ t: (key: string, args?: any) => mockTranslate(key, args) }) }));

jest.mock('@shell/utils/pagination-utils', () => ({
  __esModule: true,
  default:    { isDownstreamSteveCacheEnabled: (...args: any[]) => mockVaiCheck(...args) }
}));

const TRANSLATIONS: Record<string, string> = {
  'internalApiUi.title.resource':              '{type} {name}',
  'internalApiUi.title.resourceInNamespace':   '{type} {name} in {namespace}',
  'internalApiUi.title.collectionInNamespace': '{types} in {namespace}',
  'internalApiUi.title.inCluster':             '{title} ({cluster})',
  'internalApiUi.title.operation':             '{operation}: {title}',
  'internalApiUi.error.status':                'The API responded {status} {statusText}',
  'internalApiUi.error.transport':             'The request didn\'t reach the API: {message}',
  'internalApiUi.operation.create':            'Create',
  'internalApiUi.operation.edit':              'Put',
  'internalApiUi.operation.patch':             'Patch',
  'internalApiUi.operation.delete':            'Delete',
  'internalApiUi.header.refresh':              'Refresh',
};

const mockTranslate = (key: string, args: Record<string, any> = {}) => (TRANSLATIONS[key] ?? key).replace(/\{(\w+)\}/g, (_match, name) => args[name]);

const mockVaiCheck = jest.fn();

const mockStore: any = {
  getters:  {},
  dispatch: jest.fn()
};

const LABELS: Record<string, Record<string, [string, string]>> = {
  management: {
    configmap: ['ConfigMap', 'ConfigMaps'],
    pod:       ['Pod', 'Pods'],
    cluster:   ['Cluster', 'Clusters'],
  },
  rancher: {
    cluster: ['Rancher Cluster', 'Rancher Clusters'],
    node:    ['Node', 'Nodes'],
    user:    ['User', 'Users'],
  },
};

const JSON_HEADERS = { 'content-type': 'application/json' };
const RESOURCE_URL = '/v1/configmaps/default/x';
const CLUSTER_TYPE = 'management.cattle.io.cluster';

interface State {
  prefs: Record<string, any>,
  prefsThrow: boolean,
  clusters: Record<string, any>,
  responses: Record<string, any>,
  vai: Record<string, () => Promise<boolean>>,
  find: (arg: any) => Promise<any>,
}

let state: State;
let info: jest.SpyInstance;
const mounted: VueWrapper<any>[] = [];

const deferred = <T = any>() => {
  let resolve!: (value: T) => void;
  let reject!: (error: any) => void;
  const promise = new Promise<T>((_resolve, _reject) => {
    resolve = _resolve;
    reject = _reject;
  });

  return {
    promise, resolve, reject
  };
};

const respond = (url: string, response: any) => {
  state.responses[url] = { ...response, _headers: JSON_HEADERS };
};

const respondError = (url: string, status: number, statusText = '', response: any = {}) => {
  // The store rejects with the API's response, not an Error
  // eslint-disable-next-line prefer-promise-reject-errors
  state.responses[url] = () => Promise.reject({
    ...response, _status: status, _statusText: statusText, _headers: JSON_HEADERS
  });
};

// A response that's answered when the test says so
const defer = (url: string) => {
  const pending = deferred();

  state.responses[url] = () => pending.promise;

  return {
    resolve: (response: any) => pending.resolve({ ...response, _headers: JSON_HEADERS }),
    reject:  (error: any) => pending.reject(error),
  };
};

const requested = (): string[] => mockStore.dispatch.mock.calls
  .filter(([action]: [string]) => action === 'management/request')
  .map(([, arg]: [string, any]) => arg.url);

const emittedValues = (wrapper: VueWrapper<any>, event: string) => (wrapper.emitted(event) || []).map(([value]) => value);

const configMap = (extra: any = {}) => ({
  type:     'configmap',
  id:       'default/x',
  metadata: { name: 'x', namespace: 'default' },
  links:    {
    self:   'https://rancher.example/v1/configmaps/default/x',
    update: 'https://rancher.example/v1/configmaps/default/x',
    patch:  'https://rancher.example/v1/configmaps/default/x',
    remove: 'https://rancher.example/v1/configmaps/default/x',
  },
  ...extra
});

const schemaOf = (type: string, extra: any = {}) => ({
  id:    type,
  type:  'schema',
  links: { collection: `https://rancher.example/v1/${ type }s` },
  ...extra
});

const stevePage = (extra: any = {}) => ({
  type: 'collection', resourceType: 'configmap', data: [], revision: '1', count: 1, ...extra
});

const normanPage = (extra: any = {}) => ({
  type: 'collection', resourceType: 'user', data: [], pagination: { limit: 25, total: 3 }, ...extra
});

const JsonViewStub = defineComponent({
  name:  'JsonView',
  props: {
    data:        { type: Object, default: undefined },
    apiRoot:     { type: String, default: undefined },
    schemaId:    { type: String, default: undefined },
    references:  { type: Object, default: undefined },
    foldExcept:  { type: Array, default: undefined },
    linkActions: Boolean,
    fill:        Boolean,
  },
  emits: ['action', 'navigate', 'open'],
  setup() {
    return () => h('div', { class: 'json-view-stub' });
  }
});

// The shell button as far as the heading's Refresh needs: its props, its click and its `before` slot
const RcButtonStub = defineComponent({
  name:  'RcButton',
  props: {
    variant:   { type: String, default: undefined },
    size:      { type: String, default: undefined },
    leftIcon:  { type: String, default: undefined },
    disabled:  Boolean,
    ariaLabel: { type: String, default: undefined },
  },
  emits: ['click'],
  setup(props, { emit, slots }) {
    return () => h('button', { disabled: props.disabled, onClick: () => emit('click') }, [slots.before?.(), slots.default?.()]);
  }
});

// The operations the sidebar holds, as buttons the focus can land on
const ViewActionsButtons = (template: 'single' | 'split') => defineComponent({
  name:  'ViewActions',
  props: { operations: { type: Array, default: () => [] } },
  emits: ['operation'],
  setup() {
    return () => (template === 'single' ? h('div', [h('button', { 'data-testid': 'api-ui-operation' }, 'Op')]) : h('div', { 'data-testid': 'api-ui-actions' }, [h('button', { class: 'own' }, 'Own'), h('button', { class: 'item' }, 'Item')]));
  }
});

async function mountApi(url: string, options: { props?: Record<string, any>, stubs?: Record<string, any>, attachTo?: HTMLElement } = {}) {
  const wrapper = shallowMount(ApiUi, {
    props:    { url, ...options.props },
    attachTo: options.attachTo,
    global:   {
      renderStubDefaultSlot: true,
      stubs:                 {
        JsonView: JsonViewStub, RcButton: RcButtonStub, ...options.stubs
      },
      mocks: { t: (key: string, args?: any) => mockTranslate(key, args) }
    }
  });

  mounted.push(wrapper);
  await flushPromises();

  return wrapper;
}

const json = (wrapper: VueWrapper<any>) => wrapper.findComponent(JsonViewStub);
const actions = (wrapper: VueWrapper<any>) => wrapper.findComponent(ViewActions);
const refresh = (wrapper: VueWrapper<any>) => wrapper.find('[data-testid="api-ui-refresh"]');
const refreshButton = (wrapper: VueWrapper<any>) => wrapper.findComponent(RcButtonStub);

async function clickRefresh(wrapper: VueWrapper<any>) {
  await refresh(wrapper).trigger('click');
  await flushPromises();
}

// What the tab would be named
const lastTitle = (wrapper: VueWrapper<any>) => emittedValues(wrapper, 'title').at(-1);
const switcher = (wrapper: VueWrapper<any>) => wrapper.findComponent(ViewSwitcher);
const writeFlow = (wrapper: VueWrapper<any>) => wrapper.findComponent(WriteFlow);
const side = (wrapper: VueWrapper<any>) => wrapper.find('[data-testid="api-ui-side"]');

async function chooseOperation(wrapper: VueWrapper<any>, operation: any) {
  actions(wrapper).vm.$emit('operation', operation);
  await flushPromises();
}

// A steve configmap page with the schema its operations come from: by default one that can be put, so ViewActions shows
async function mountResource(options: { schema?: any, response?: any, url?: string, props?: Record<string, any>, attachTo?: HTMLElement } = {}) {
  const url = options.url || RESOURCE_URL;

  respond(url, options.response || configMap());
  respond('/v1/schemas/configmap', schemaOf('configmap', options.schema ?? { resourceMethods: ['PUT'] }));

  return mountApi(url, { props: options.props, attachTo: options.attachTo });
}

beforeEach(() => {
  state = {
    prefs:      { [VIEW_IN_API]: true, [ROWS_PER_PAGE]: '25' },
    prefsThrow: false,
    clusters:   {},
    responses:  {},
    vai:        {},
    find:       () => Promise.resolve({}),
  };

  localStorage.clear();
  localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify({ exclude: [] }));

  mockVaiCheck.mockReset();
  mockVaiCheck.mockImplementation((_ctx: any, cluster: string) => (state.vai[cluster] ? state.vai[cluster]() : Promise.resolve(true)));

  mockStore.dispatch = jest.fn((action: string, arg: any) => {
    if (action === 'management/request') {
      const entry = state.responses[arg.url];

      if (entry === undefined) {
        // eslint-disable-next-line prefer-promise-reject-errors
        return Promise.reject({ _status: 404, _statusText: 'Not Found' });
      }

      return typeof entry === 'function' ? entry() : Promise.resolve(entry);
    }

    if (action === 'management/find') {
      return state.find(arg);
    }

    return Promise.resolve();
  });

  mockStore.getters = {
    'prefs/get': (key: string) => {
      if (state.prefsThrow) {
        throw new Error('undefined preference');
      }

      return state.prefs[key];
    },
    'prefs/options':        () => ['10', '25', '50'],
    'management/schemaFor': (type: string) => (LABELS.management[type] ? { id: type, store: 'management' } : undefined),
    'rancher/schemaFor':    (type: string) => (LABELS.rancher[type] ? { id: type, store: 'rancher' } : undefined),
    'type-map/labelFor':    (schema: any, count: number) => LABELS[schema.store][schema.id][count > 1 ? 1 : 0],
    'management/byId':      (type: string, id: string) => (type === CLUSTER_TYPE ? state.clusters[id] : undefined),
  };

  info = jest.spyOn(console, 'info').mockImplementation(() => undefined);
});

afterEach(() => {
  mounted.splice(0).forEach((wrapper) => wrapper.unmount());
  info.mockRestore();
  document.body.innerHTML = '';
});

describe('component: ApiUi', () => {
  describe('disabled', () => {
    const stubs = {
      RichTranslation: { template: '<span><slot name="prefsLink" content="Preferences" /></span>' },
      RouterLink:      RouterLinkStub,
    };

    it.each([
      ['the preference is off', false],
      ['the preference is undefined', undefined],
    ])('shows only the disabled banner with a link to prefs when %s, and requests nothing', async(_name, pref) => {
      state.prefs[VIEW_IN_API] = pref;

      const wrapper = await mountApi(RESOURCE_URL, { stubs });

      expect(wrapper.find('[data-testid="api-ui-disabled"]').exists()).toBe(true);
      expect(wrapper.findComponent(RouterLinkStub).props('to')).toStrictEqual({ name: 'prefs' });
      expect(wrapper.findComponent(UrlBar).exists()).toBe(false);
      expect(wrapper.findComponent(GlobalIntro).exists()).toBe(false);
      expect(wrapper.find('.view').exists()).toBe(false);
      expect(requested()).toStrictEqual([]);
    });

    it('is disabled, without throwing, when reading the preference throws', async() => {
      state.prefsThrow = true;

      const wrapper = await mountApi(RESOURCE_URL, { stubs });

      expect(wrapper.find('[data-testid="api-ui-disabled"]').exists()).toBe(true);
      expect(requested()).toStrictEqual([]);
    });

    it('does not show the url bar when disabled', async() => {
      state.prefs[VIEW_IN_API] = false;

      const wrapper = await mountApi('', { stubs });

      expect(wrapper.findComponent(UrlBar).exists()).toBe(false);
    });
  });

  describe('introduction', () => {
    it('shows GlobalIntro and requests nothing for an empty url', async() => {
      const wrapper = await mountApi('');

      expect(wrapper.findComponent(GlobalIntro).exists()).toBe(true);
      expect(wrapper.find('.view').exists()).toBe(false);
      expect(requested()).toStrictEqual([]);
    });

    it.each([
      ['https://other.example/v3', '/v3'],
      ['/v1', '/v1'],
    ])('re-emits GlobalIntro\'s navigate %p as the api url %p', async(link, expected) => {
      const wrapper = await mountApi('');

      wrapper.findComponent(GlobalIntro).vm.$emit('navigate', link);

      expect(wrapper.emitted('navigate')).toStrictEqual([[expected]]);
    });

    it('emits nothing for a GlobalIntro navigate the page can\'t show', async() => {
      const wrapper = await mountApi('');

      wrapper.findComponent(GlobalIntro).vm.$emit('navigate', '/apis/apps/v1');

      expect(wrapper.emitted('navigate')).toBeUndefined();
    });

    it('re-emits GlobalIntro\'s open', async() => {
      const wrapper = await mountApi('');

      wrapper.findComponent(GlobalIntro).vm.$emit('open', '/v3');

      expect(wrapper.emitted('open')).toStrictEqual([['/v3']]);
    });
  });

  describe('url bar', () => {
    const PAGED = '/v1/configmaps?pagesize=25&filter=metadata.name%3Da&filter=metadata.namespace%3Db';

    it('gets the url prop as it is, with canGoBack and canGoForward', async() => {
      respond(PAGED, stevePage());

      const wrapper = await mountApi(PAGED, { props: { canGoBack: true, canGoForward: false } });
      const bar = wrapper.findComponent(UrlBar);

      expect(bar.props('url')).toBe(PAGED);
      expect(bar.props('canGoBack')).toBe(true);
      expect(bar.props('canGoForward')).toBe(false);
    });

    it('is shown on the introduction', async() => {
      const wrapper = await mountApi('');

      expect(wrapper.findComponent(UrlBar).props('url')).toBe('');
    });

    it('requests the current url again when it\'s the one gone to, emitting nothing', async() => {
      const wrapper = await mountResource();

      wrapper.findComponent(UrlBar).vm.$emit('go', RESOURCE_URL);
      await flushPromises();

      expect(requested().filter((url) => url === RESOURCE_URL)).toHaveLength(2);
      expect(wrapper.emitted('navigate')).toBeUndefined();
    });

    it('emits navigate for another url', async() => {
      const wrapper = await mountResource();

      wrapper.findComponent(UrlBar).vm.$emit('go', '/v3/users/u-1');

      expect(wrapper.emitted('navigate')).toStrictEqual([['/v3/users/u-1']]);
    });

    it('emits navigate with an empty url to go back to the introduction', async() => {
      const wrapper = await mountResource();

      wrapper.findComponent(UrlBar).vm.$emit('go', '');

      expect(wrapper.emitted('navigate')).toStrictEqual([['']]);
    });

    it('does nothing for an empty url on the introduction', async() => {
      const wrapper = await mountApi('');

      wrapper.findComponent(UrlBar).vm.$emit('go', '');
      await flushPromises();

      expect(wrapper.emitted('navigate')).toBeUndefined();
      expect(requested()).toStrictEqual([]);
    });

    it.each(['back', 'forward'])('re-emits %s', async(event) => {
      const wrapper = await mountResource();

      wrapper.findComponent(UrlBar).vm.$emit(event);

      expect(wrapper.emitted(event)).toStrictEqual([[]]);
    });

    it('gets the tab\'s history and where it is in it', async() => {
      const history = ['', '/v1/configmaps', RESOURCE_URL];
      const wrapper = await mountResource({ props: { history, at: 2 } });
      const bar = wrapper.findComponent(UrlBar);

      expect(bar.props('history')).toStrictEqual(history);
      expect(bar.props('at')).toBe(2);
    });

    it('re-emits goTo with the index', async() => {
      const wrapper = await mountResource();

      wrapper.findComponent(UrlBar).vm.$emit('goTo', 1);

      expect(wrapper.emitted('goTo')).toStrictEqual([[1]]);
    });

    it.each([
      [true, true],
      [false, false],
    ])('tells it to hide the cluster switcher only on a panel (panel %p)', async(panel, expected) => {
      const wrapper = await mountResource({ props: { panel } });

      expect(wrapper.findComponent(UrlBar).props('hideClusterSwitcher')).toBe(expected);
    });
  });

  describe('requests', () => {
    it('dispatches management/request with the api url and redirectUnauthorized false', async() => {
      await mountResource();

      expect(mockStore.dispatch).toHaveBeenCalledWith('management/request', { url: RESOURCE_URL, redirectUnauthorized: false });
    });

    it('requests again when the heading\'s Refresh is clicked', async() => {
      const wrapper = await mountResource();

      await clickRefresh(wrapper);

      expect(requested().filter((url) => url === RESOURCE_URL)).toHaveLength(2);
    });

    it('resets the view and requests the new url when the url prop changes', async() => {
      const wrapper = await mountResource();
      const next = defer('/v1/configmaps/default/y');

      await wrapper.setProps({ url: '/v1/configmaps/default/y' });
      await flushPromises();

      expect(json(wrapper).exists()).toBe(false);
      expect(wrapper.find('[data-testid="api-ui-loading"]').exists()).toBe(true);
      expect(requested()).toContain('/v1/configmaps/default/y');

      next.resolve(configMap());
    });

    it('clears an earlier error when the url changes', async() => {
      respondError(RESOURCE_URL, 500, 'Server Error', { type: 'error' });

      const wrapper = await mountApi(RESOURCE_URL);

      // Not requested until the cache check answers
      state.vai['c-x'] = () => new Promise(() => undefined);
      await wrapper.setProps({ url: '/k8s/clusters/c-x/v1/pods' });
      await flushPromises();

      expect(wrapper.find('[data-testid="api-ui-error"]').exists()).toBe(false);
    });

    it('clears earlier raw text when the url changes', async() => {
      state.responses[RESOURCE_URL] = { data: 'plain text', _headers: { 'content-type': 'text/plain' } };

      const wrapper = await mountApi(RESOURCE_URL);

      defer('/v1/configmaps/default/y');
      await wrapper.setProps({ url: '/v1/configmaps/default/y' });
      await flushPromises();

      expect(wrapper.find('[data-testid="api-ui-raw"]').exists()).toBe(false);
    });

    it('drops an error for an earlier url', async() => {
      const first = defer(RESOURCE_URL);

      respond('/v1/configmaps/default/y', configMap({ id: 'default/y', metadata: { name: 'y', namespace: 'default' } }));

      const wrapper = await mountApi(RESOURCE_URL);

      await wrapper.setProps({ url: '/v1/configmaps/default/y' });
      await flushPromises();
      first.reject({
        _status: 500, _statusText: 'Server Error', _headers: JSON_HEADERS
      });
      await flushPromises();

      expect(wrapper.find('[data-testid="api-ui-error"]').exists()).toBe(false);
      expect(json(wrapper).props('data')!.id).toBe('default/y');
    });

    it('keeps loading when an earlier url\'s request finishes first', async() => {
      const first = defer(RESOURCE_URL);

      defer('/v1/configmaps/default/y');

      const wrapper = await mountApi(RESOURCE_URL);

      await wrapper.setProps({ url: '/v1/configmaps/default/y' });
      await flushPromises();
      first.resolve(configMap());
      await flushPromises();

      expect(wrapper.find('[data-testid="api-ui-loading"]').exists()).toBe(true);
    });

    it('drops a nested collection of an earlier url without paging it', async() => {
      const first = defer('/v3/clusters/local/nodes');

      respond('/v3/users/u-1', { type: 'user', id: 'u-1' });

      const wrapper = await mountApi('/v3/clusters/local/nodes');

      await wrapper.setProps({ url: '/v3/users/u-1' });
      await flushPromises();
      first.resolve(normanPage({ resourceType: 'node' }));
      await flushPromises();

      expect(wrapper.emitted('replace')).toBeUndefined();
    });

    it('drops a downstream collection of an earlier url that was waiting for the cache check', async() => {
      const check = deferred<boolean>();

      state.vai['c-x'] = () => check.promise;
      respond('/k8s/clusters/c-x/v1/a/b/c', stevePage());
      respond(RESOURCE_URL, configMap());

      const wrapper = await mountApi('/k8s/clusters/c-x/v1/a/b/c');

      await wrapper.setProps({ url: RESOURCE_URL });
      await flushPromises();
      check.resolve(true);
      await flushPromises();

      expect(wrapper.emitted('replace')).toBeUndefined();
    });

    it('drops a response for an earlier url', async() => {
      const first = defer(RESOURCE_URL);

      respond('/v1/configmaps/default/y', configMap({ id: 'default/y', metadata: { name: 'y', namespace: 'default' } }));

      const wrapper = await mountApi(RESOURCE_URL);

      await wrapper.setProps({ url: '/v1/configmaps/default/y' });
      await flushPromises();
      first.resolve(configMap());
      await flushPromises();

      expect(json(wrapper).props('data')!.id).toBe('default/y');
    });
  });

  describe('navigate', () => {
    const LINK = 'https://other.example/v3/users?limit=25&marker=m';

    const sources: [string, (wrapper: VueWrapper<any>) => any, string][] = [
      ['JsonView', (wrapper) => json(wrapper), 'navigate'],
      ['ViewSwitcher', (wrapper) => switcher(wrapper), 'view'],
      ['CollectionControls', (wrapper) => wrapper.findComponent(CollectionControls), 'navigate'],
    ];

    const mountUsers = () => {
      respond('/v3/users?limit=25', normanPage());

      return mountApi('/v3/users?limit=25');
    };

    it.each(sources)('emits the api url (the host dropped) for %s', async(_name, find, event) => {
      const wrapper = await mountUsers();

      find(wrapper).vm.$emit(event, LINK);

      expect(wrapper.emitted('navigate')).toStrictEqual([['/v3/users?limit=25&marker=m']]);
    });

    it.each(sources)('emits nothing for a url the page can\'t show from %s', async(_name, find, event) => {
      const wrapper = await mountUsers();

      find(wrapper).vm.$emit(event, '/apis/apps/v1');

      expect(wrapper.emitted('navigate')).toBeUndefined();
    });

    it('emits the api url for WriteFlow\'s navigate', async() => {
      const wrapper = await mountResource();

      await chooseOperation(wrapper, { operation: 'create' });
      writeFlow(wrapper).vm.$emit('navigate', 'https://other.example/v1/configmaps/default/y');

      expect(wrapper.emitted('navigate')).toStrictEqual([['/v1/configmaps/default/y']]);
    });

    it('emits nothing for a WriteFlow url the page can\'t show', async() => {
      const wrapper = await mountResource();

      await chooseOperation(wrapper, { operation: 'create' });
      writeFlow(wrapper).vm.$emit('navigate', '/apis/apps/v1');

      expect(wrapper.emitted('navigate')).toBeUndefined();
    });

    it('emits navigate for the views\' url', async() => {
      const wrapper = await mountResource();

      switcher(wrapper).vm.$emit('view', '/v1/configmaps');

      expect(wrapper.emitted('navigate')).toStrictEqual([['/v1/configmaps']]);
    });

    it('emits navigate for ExcludePaths\' navigate', async() => {
      const wrapper = await mountResource();

      wrapper.findComponent(ExcludePaths).vm.$emit('navigate', `${ RESOURCE_URL }?exclude=a`);

      expect(wrapper.emitted('navigate')).toStrictEqual([[`${ RESOURCE_URL }?exclude=a`]]);
    });

    it('emits the default page size as replace and never navigate', async() => {
      const wrapper = await mountApi('/v1/pods');

      expect(wrapper.emitted('replace')).toStrictEqual([['/v1/pods?pagesize=25']]);
      expect(wrapper.emitted('navigate')).toBeUndefined();
    });
  });

  describe('open', () => {
    it('re-emits JsonView\'s open', async() => {
      const wrapper = await mountResource();

      json(wrapper).vm.$emit('open', '/v1/configmaps');

      expect(wrapper.emitted('open')).toStrictEqual([['/v1/configmaps']]);
    });

    it('re-emits WriteFlow\'s open', async() => {
      const wrapper = await mountResource();

      await chooseOperation(wrapper, { operation: 'create' });
      writeFlow(wrapper).vm.$emit('open', '/v1/configmaps');

      expect(wrapper.emitted('open')).toStrictEqual([['/v1/configmaps']]);
    });
  });

  describe('title', () => {
    it('emits undefined on the introduction', async() => {
      const wrapper = await mountApi('');

      expect(emittedValues(wrapper, 'title')).toStrictEqual([undefined]);
    });

    it('emits undefined before a response, then the title', async() => {
      const pending = defer(RESOURCE_URL);

      respond('/v1/schemas/configmap', schemaOf('configmap'));

      const wrapper = await mountApi(RESOURCE_URL);

      expect(emittedValues(wrapper, 'title')).toStrictEqual([undefined]);

      pending.resolve(configMap());
      await flushPromises();

      expect(emittedValues(wrapper, 'title')).toStrictEqual([undefined, 'ConfigMap x in default']);
    });

    it('emits undefined for an error', async() => {
      respondError(RESOURCE_URL, 500, 'Server Error', { type: 'error', message: 'nope' });

      const wrapper = await mountApi(RESOURCE_URL);

      expect(emittedValues(wrapper, 'title')).toStrictEqual([undefined]);
    });

    it('emits no title made from the old response for a new url, then the new title', async() => {
      const wrapper = await mountResource();

      respond('/k8s/clusters/c-1/v1/configmaps/default/y', configMap({ metadata: { name: 'y', namespace: 'default' } }));
      respond('/k8s/clusters/c-1/v1/schemas/configmap', schemaOf('configmap'));
      wrapper.emitted('title')!.length = 0;

      await wrapper.setProps({ url: '/k8s/clusters/c-1/v1/configmaps/default/y' });
      await flushPromises();

      expect(emittedValues(wrapper, 'title')).toStrictEqual([undefined, 'ConfigMap y in default (c-1)']);
    });

    describe('text', () => {
      const titleOf = async(url: string, response: any, schema?: any) => {
        respond(url, response);

        if (schema) {
          respond(schema.url, schema.body);
        }

        const wrapper = await mountApi(url);

        return lastTitle(wrapper);
      };

      it('is the type and name for a resource without a namespace', async() => {
        expect(await titleOf('/v1/management.cattle.io.clusters/local', { type: 'cluster', metadata: { name: 'local' } })).toBe('Cluster local');
      });

      it('is the type, name and namespace for a resource with one', async() => {
        expect(await titleOf('/v1/pods/ns/x', { type: 'pod', metadata: { name: 'x', namespace: 'ns' } })).toBe('Pod x in ns');
      });

      it('is the plural type for a collection', async() => {
        expect(await titleOf('/v1/pods?pagesize=25', {
          type: 'collection', resourceType: 'pod', data: []
        })).toBe('Pods');
      });

      it('names the namespace of a steve namespaced collection', async() => {
        respond('/v1/schemas/pods', schemaOf('pods', { attributes: { namespaced: true } }));

        expect(await titleOf('/v1/pods/ns?pagesize=25', {
          type: 'collection', resourceType: 'pod', data: []
        })).toBe('Pods in ns');
      });

      it('doesn\'t treat a norman collection as namespaced', async() => {
        expect(await titleOf('/v3/clusters/local/nodes?limit=25', {
          type: 'collection', resourceType: 'node', data: []
        })).toBe('Nodes');
      });

      it('appends the downstream cluster\'s display name', async() => {
        state.clusters['c-1'] = { nameDisplay: 'Cluster One' };

        expect(await titleOf('/k8s/clusters/c-1/v1/pods/ns/x', { type: 'pod', metadata: { name: 'x', namespace: 'ns' } })).toBe('Pod x in ns (Cluster One)');
      });

      it.each([
        ['a downstream cluster the store doesn\'t have', 'c-9'],
        ['local, which the store doesn\'t have', 'local'],
      ])('appends the id of %s', async(_name, id) => {
        expect(await titleOf(`/k8s/clusters/${ id }/v1/pods/ns/x`, { type: 'pod', metadata: { name: 'x', namespace: 'ns' } })).toBe(`Pod x in ns (${ id })`);
      });

      it('appends nothing for a /v1 url', async() => {
        expect(await titleOf('/v1/pods/ns/x', { type: 'pod', metadata: { name: 'x', namespace: 'ns' } })).not.toContain('(');
      });

      it('takes the label from the rancher store for a /v3 url', async() => {
        expect(await titleOf('/v3/clusters/local', { type: 'cluster', id: 'local' })).toBe('Rancher Cluster local');
      });

      it('takes the label from the management store for any other url', async() => {
        expect(await titleOf('/v1/management.cattle.io.clusters/local', { type: 'cluster', id: 'local' })).toBe('Cluster local');
      });

      it('falls back to the type id with its first letter in upper case', async() => {
        expect(await titleOf('/v1/widgets/w-1', { type: 'widget', id: 'w-1' })).toBe('Widget w-1');
      });

      it('has no title for an error', async() => {
        respondError(RESOURCE_URL, 500, 'Server Error', { type: 'error' });

        const wrapper = await mountApi(RESOURCE_URL);

        expect(lastTitle(wrapper)).toBeUndefined();
      });

      it('shows no title of its own: the tab names the page', async() => {
        const wrapper = await mountResource();

        expect(wrapper.find('[data-testid="api-ui-title"]').exists()).toBe(false);
      });

      it('gives the page a visually hidden h1 with the title', async() => {
        const wrapper = await mountResource();
        const h1 = wrapper.find('h1[data-testid="api-ui-heading"]');

        expect(h1.classes()).toStrictEqual(['sr-only']);
        expect(h1.text()).toStrictEqual(lastTitle(wrapper));
      });

      it('falls back to the url for the h1 when there is no title', async() => {
        respondError(RESOURCE_URL, 500, 'Server Error', { type: 'error' });

        const wrapper = await mountApi(RESOURCE_URL);

        expect(wrapper.find('h1[data-testid="api-ui-heading"]').text()).toStrictEqual(RESOURCE_URL);
      });

      it('gives a panel no h1, as its drawer\'s header names it', async() => {
        const wrapper = await mountResource({ props: { panel: true } });

        expect(wrapper.find('h1').exists()).toStrictEqual(false);
      });
    });
  });

  describe('cluster in the title', () => {
    const CLUSTER_URL = '/k8s/clusters/c-1/v1/configmaps/default/x';

    it('finds a downstream cluster the store lacks, once', async() => {
      await mountApi(CLUSTER_URL);

      expect(mockStore.dispatch.mock.calls.filter(([action]: [string]) => action === 'management/find')).toStrictEqual([['management/find', { type: CLUSTER_TYPE, id: 'c-1' }]]);
    });

    it('does not find a cluster the store has', async() => {
      state.clusters['c-1'] = { nameDisplay: 'Cluster One' };

      await mountApi(CLUSTER_URL);

      expect(mockStore.dispatch).not.toHaveBeenCalledWith('management/find', expect.anything());
    });

    it.each(['/v1/configmaps/default/x', '/v3/users/u-1'])('does not find a cluster for the %s url', async(url) => {
      await mountApi(url);

      expect(mockStore.dispatch).not.toHaveBeenCalledWith('management/find', expect.anything());
    });

    it('keeps the id in the title when the find fails, and logs it', async() => {
      const failure = new Error('no cluster');

      state.find = () => Promise.reject(failure);
      respond(CLUSTER_URL, configMap());

      const wrapper = await mountApi(CLUSTER_URL);

      expect(lastTitle(wrapper)).toBe('ConfigMap x in default (c-1)');
      expect(info).toHaveBeenCalledWith('internal-api-ui: cluster c-1 couldn\'t be fetched for its name', failure);
    });
  });

  describe('write flow, headings and layout', () => {
    it('shows WriteFlow instead of JsonView and leaves the sidebar out when an operation is chosen', async() => {
      const wrapper = await mountResource();

      await chooseOperation(wrapper, { operation: 'edit' });

      expect(writeFlow(wrapper).exists()).toBe(true);
      expect(json(wrapper).exists()).toBe(false);
      expect(side(wrapper).exists()).toBe(false);
    });

    it('has the one-column class on .view while the write flow is open, and not with operations in the sidebar', async() => {
      const wrapper = await mountResource();

      expect(wrapper.find('.view').classes()).not.toContain('one-column');

      await chooseOperation(wrapper, { operation: 'edit' });

      expect(wrapper.find('.view').classes()).toContain('one-column');
    });

    it.each([true, false])('brings the sidebar back, in two columns, when the flow closes (changed %p)', async(changed) => {
      const wrapper = await mountResource({ schema: { resourceMethods: ['PUT', 'PATCH', 'DELETE'] } });

      await chooseOperation(wrapper, { operation: 'edit' });
      writeFlow(wrapper).vm.$emit('close', changed);
      await flushPromises();

      expect(side(wrapper).exists()).toBe(true);
      expect(actions(wrapper).exists()).toBe(true);
      expect(actions(wrapper).props('operations')).toStrictEqual([{ operation: 'edit' }, { operation: 'patch' }, { operation: 'delete' }]);
      expect(wrapper.find('.view').classes()).not.toContain('one-column');
    });

    it('reloads on close(true)', async() => {
      const wrapper = await mountResource();

      await chooseOperation(wrapper, { operation: 'edit' });
      writeFlow(wrapper).vm.$emit('close', true);
      await flushPromises();

      expect(requested().filter((url) => url === RESOURCE_URL)).toHaveLength(2);
    });

    it('does not reload on close(false)', async() => {
      const wrapper = await mountResource();

      await chooseOperation(wrapper, { operation: 'edit' });
      writeFlow(wrapper).vm.$emit('close', false);
      await flushPromises();

      expect(requested().filter((url) => url === RESOURCE_URL)).toHaveLength(1);
    });

    it('closes the flow when the url changes', async() => {
      const wrapper = await mountResource();

      await chooseOperation(wrapper, { operation: 'edit' });
      respond('/v1/configmaps/default/y', configMap());
      await wrapper.setProps({ url: '/v1/configmaps/default/y' });
      await flushPromises();

      expect(writeFlow(wrapper).exists()).toBe(false);
    });

    it('drops the schema when the url changes', async() => {
      const wrapper = await mountResource();

      respondError('/v1/configmaps/default/y', 500, 'Server Error', { type: 'error' });
      await wrapper.setProps({ url: '/v1/configmaps/default/y' });
      await flushPromises();

      expect(json(wrapper).props('schemaId')).toBeUndefined();
    });

    it('keeps the schema across a Refresh', async() => {
      const wrapper = await mountResource({ schema: { resourceMethods: ['PUT', 'PATCH', 'DELETE'] } });
      const again = defer(RESOURCE_URL);

      await clickRefresh(wrapper);

      expect(actions(wrapper).props('operations')).toStrictEqual([{ operation: 'edit' }, { operation: 'patch' }, { operation: 'delete' }]);

      again.resolve(configMap());
    });

    describe('title with an operation', () => {
      it.each([
        ['create', undefined, 'Create: ConfigMap x in default'],
        ['edit', undefined, 'Put: ConfigMap x in default'],
        ['patch', undefined, 'Patch: ConfigMap x in default'],
        ['delete', undefined, 'Delete: ConfigMap x in default'],
        ['action', 'restart', 'restart: ConfigMap x in default'],
      ])('is "<operation>: <title>" for %s %s on a panel', async(operation, action, expected) => {
        const wrapper = await mountResource({ props: { panel: true } });

        await chooseOperation(wrapper, { operation, action });

        expect(lastTitle(wrapper)).toBe(expected);
      });

      it('is the plain title again once the flow closes, on a panel', async() => {
        const wrapper = await mountResource({ props: { panel: true } });

        await chooseOperation(wrapper, { operation: 'edit' });
        writeFlow(wrapper).vm.$emit('close', false);
        await flushPromises();

        expect(lastTitle(wrapper)).toBe('ConfigMap x in default');
      });

      it('keeps the plain title without a panel', async() => {
        const wrapper = await mountResource();

        await chooseOperation(wrapper, { operation: 'edit' });

        expect(lastTitle(wrapper)).toBe('ConfigMap x in default');
        expect(emittedValues(wrapper, 'title')).not.toContain('Put: ConfigMap x in default');
      });
    });

    describe('with an operation', () => {
      it.each<[string, 'currentUrl' | 'apiRoot', string]>([
        ['current url', 'currentUrl', RESOURCE_URL],
        ['api root', 'apiRoot', '/v1'],
      ])('gives WriteFlow the %s', async(_name, prop, expected) => {
        const wrapper = await mountResource();

        await chooseOperation(wrapper, { operation: 'edit' });

        expect(writeFlow(wrapper).props(prop)).toBe(expected);
      });

      it('gives WriteFlow the schema', async() => {
        const wrapper = await mountResource();

        await chooseOperation(wrapper, { operation: 'edit' });

        expect(writeFlow(wrapper).props('schema')!.id).toBe('configmap');
      });

      it('passes the heading\'s toolbar element to WriteFlow', async() => {
        const wrapper = await mountResource();

        await chooseOperation(wrapper, { operation: 'edit' });

        expect(writeFlow(wrapper).props('toolbar')).toBe(wrapper.find('.toolbar').element);
      });

      it('passes the title to WriteFlow', async() => {
        const wrapper = await mountResource();

        await chooseOperation(wrapper, { operation: 'edit' });

        expect(writeFlow(wrapper).props('title')).toBe('ConfigMap x in default');
      });

      it.each([
        [true, true],
        [false, false],
      ])('gives WriteFlow closeWhenDone only on a panel (panel %p)', async(panel, expected) => {
        const wrapper = await mountResource({ props: { panel } });

        await chooseOperation(wrapper, { operation: 'edit' });

        expect(writeFlow(wrapper).props('closeWhenDone')).toBe(expected);
      });

      it('emits done when WriteFlow is done', async() => {
        const wrapper = await mountResource({ props: { panel: true } });

        await chooseOperation(wrapper, { operation: 'edit' });
        writeFlow(wrapper).vm.$emit('done');

        expect(wrapper.emitted('done')).toStrictEqual([[]]);
      });
    });

    describe('loading and refreshing', () => {
      it('shows only the loading for a new url, with the heading row kept', async() => {
        const pending = defer(RESOURCE_URL);

        respond('/v1/schemas/configmap', schemaOf('configmap'));

        const wrapper = await mountApi(RESOURCE_URL);

        expect(wrapper.find('[data-testid="api-ui-loading"]').exists()).toBe(true);
        expect(wrapper.find('.heading').exists()).toBe(true);
        expect(wrapper.find('.heading-actions').classes()).not.toContain('refreshing');
        expect(switcher(wrapper).props('views')).toStrictEqual([]);
        expect(refresh(wrapper).exists()).toBe(false);
        expect(side(wrapper).exists()).toBe(false);

        pending.resolve(configMap());
      });

      it('shows the views, Refresh and sidebar, without the loading, once the response is in', async() => {
        const wrapper = await mountResource();

        expect(wrapper.find('[data-testid="api-ui-loading"]').exists()).toBe(false);
        expect(switcher(wrapper).props('views')).not.toHaveLength(0);
        expect(refresh(wrapper).exists()).toBe(true);
        expect(side(wrapper).exists()).toBe(true);
      });

      describe('while refreshing', () => {
        const refreshing = async() => {
          const wrapper = await mountResource();
          const again = defer(RESOURCE_URL);

          await clickRefresh(wrapper);

          return { wrapper, again };
        };

        it('keeps the response, under api-ui-refreshing, without the loading', async() => {
          const { wrapper, again } = await refreshing();

          expect(json(wrapper).exists()).toBe(true);
          expect(wrapper.find('[data-testid="api-ui-refreshing"]').exists()).toBe(true);
          expect(wrapper.find('[data-testid="api-ui-loading"]').exists()).toBe(false);

          again.resolve(configMap());
        });

        it('has the heading\'s controls refreshing', async() => {
          const { wrapper, again } = await refreshing();

          expect(wrapper.find('.heading-actions').classes()).toContain('refreshing');

          again.resolve(configMap());
        });

        it('has the heading\'s controls inert', async() => {
          const { wrapper, again } = await refreshing();

          expect(wrapper.find('.heading-actions').attributes('inert')).toBeDefined();

          again.resolve(configMap());
        });

        it('has the sidebar refreshing', async() => {
          const { wrapper, again } = await refreshing();

          expect(side(wrapper).classes()).toContain('refreshing');

          again.resolve(configMap());
        });

        it('has the sidebar inert', async() => {
          const { wrapper, again } = await refreshing();

          expect(side(wrapper).attributes('inert')).toBeDefined();

          again.resolve(configMap());
        });
      });

      describe('the focus around a refresh', () => {
        // Refresh pressed with the focus on it, then the focus dropped to the page as `inert` drops it. jsdom won't blur
        // a disabled button, so the focus goes to an element that is then removed
        const keyboardRefresh = async() => {
          const wrapper = await mountResource({ attachTo: document.body });
          const again = defer(RESOURCE_URL);
          const gone = document.createElement('input');

          (refresh(wrapper).element as HTMLElement).focus();
          await refresh(wrapper).trigger('click');
          document.body.appendChild(gone);
          gone.focus();
          gone.remove();

          return { wrapper, again };
        };

        it('goes back to Refresh once the refresh has finished', async() => {
          const { wrapper, again } = await keyboardRefresh();

          again.resolve(configMap());
          await flushPromises();

          expect(document.activeElement).toBe(refresh(wrapper).element);
        });

        it('stays where the user moved it during the refresh', async() => {
          const { again } = await keyboardRefresh();
          const elsewhere = document.createElement('input');

          document.body.appendChild(elsewhere);
          elsewhere.focus();
          again.resolve(configMap());
          await flushPromises();

          expect(document.activeElement).toBe(elsewhere);
          elsewhere.remove();
        });

        it('isn\'t moved by a refresh started with the focus outside the heading row', async() => {
          const wrapper = await mountResource({ attachTo: document.body });
          const again = defer(RESOURCE_URL);

          await refresh(wrapper).trigger('click');
          again.resolve(configMap());
          await flushPromises();

          expect(document.activeElement).toBe(document.body);
        });
      });

      it('goes back to normal once the refresh is in', async() => {
        const wrapper = await mountResource();
        const again = defer(RESOURCE_URL);

        await clickRefresh(wrapper);
        again.resolve(configMap());
        await flushPromises();

        expect(wrapper.find('[data-testid="api-ui-refreshing"]').exists()).toBe(false);
        expect(wrapper.find('.heading-actions').classes()).not.toContain('refreshing');
        expect(wrapper.find('.heading-actions').attributes('inert')).toBeUndefined();
        expect(side(wrapper).classes()).not.toContain('refreshing');
        expect(side(wrapper).attributes('inert')).toBeUndefined();
      });

      it('refreshes after a write flow closes with changes, keeping the response on screen', async() => {
        const wrapper = await mountResource();

        await chooseOperation(wrapper, { operation: 'edit' });

        const again = defer(RESOURCE_URL);

        writeFlow(wrapper).vm.$emit('close', true);
        await flushPromises();

        expect(json(wrapper).exists()).toBe(true);
        expect(wrapper.find('[data-testid="api-ui-refreshing"]').exists()).toBe(true);

        again.resolve(configMap());
      });
    });

    describe('heading', () => {
      it('comes before the view, across both columns', async() => {
        const wrapper = await mountResource();
        const heading = wrapper.find('.heading').element;

        expect(heading.nextElementSibling).toBe(wrapper.find('.view').element);
        expect(wrapper.find('.main').element.contains(heading)).toBe(false);
      });

      it('comes before the write flow', async() => {
        const wrapper = await mountResource();

        await chooseOperation(wrapper, { operation: 'edit' });

        const main = wrapper.find('.main').element;

        expect(wrapper.find('.heading').element.nextElementSibling).toBe(wrapper.find('.view').element);
        expect(main.children[main.children.length - 1].tagName.toLowerCase()).toBe('write-flow-stub');
      });

      it('holds the heading-actions (views, then Refresh) and the toolbar', async() => {
        const wrapper = await mountResource();
        const heading = wrapper.find('.heading').element;
        const controls = wrapper.find('.heading-actions').element;

        expect(Array.from(heading.children)).toStrictEqual([controls, wrapper.find('.toolbar').element]);
        expect(Array.from(controls.children).map((child) => child.getAttribute('data-testid') || child.tagName.toLowerCase())).toStrictEqual([
          'view-switcher-stub', 'api-ui-refresh'
        ]);
      });

      it('has no views and no Refresh in a write flow', async() => {
        const wrapper = await mountResource();

        await chooseOperation(wrapper, { operation: 'edit' });

        expect(refresh(wrapper).exists()).toBe(false);
        expect(switcher(wrapper).props('views')).toStrictEqual([]);
      });

      it('has no fold buttons: they are the editor\'s', async() => {
        const wrapper = await mountResource();

        expect(wrapper.find('[data-testid="api-ui-json-collapse-all"]').exists()).toBe(false);
        expect(wrapper.find('[data-testid="api-ui-json-expand-all"]').exists()).toBe(false);
      });

      it('passes fill to JsonView', async() => {
        const wrapper = await mountResource();

        expect(json(wrapper).props('fill')).toBe(true);
      });

      describe('Refresh', () => {
        it('is a secondary, medium RcButton labelled internalApiUi.header.refresh with the refresh icon', async() => {
          const wrapper = await mountResource();

          expect(refreshButton(wrapper).props('variant')).toBe('secondary');
          expect(refreshButton(wrapper).props('size')).toBe('medium');
          expect(refreshButton(wrapper).props('ariaLabel')).toBe('Refresh');
          expect(refreshButton(wrapper).props('leftIcon')).toBe('refresh');
          expect(refreshButton(wrapper).props('disabled')).toBe(false);
        });

        it('is disabled, with no icon and the spinner in the before slot, while loading', async() => {
          const wrapper = await mountResource();

          defer(RESOURCE_URL);
          await clickRefresh(wrapper);

          expect(refreshButton(wrapper).props('disabled')).toBe(true);
          expect(refreshButton(wrapper).props('leftIcon')).toBeUndefined();
          expect(refresh(wrapper).find('.icon-spinner').exists()).toBe(true);
        });

        it('has no spinner when not loading', async() => {
          const wrapper = await mountResource();

          expect(refresh(wrapper).find('.icon-spinner').exists()).toBe(false);
        });

        it('is there for an error, and for raw text', async() => {
          respondError(RESOURCE_URL, 500, 'Server Error', { type: 'error' });
          state.responses['/v1/configmaps/default/raw'] = { data: 'text', _headers: { 'content-type': 'text/plain' } };

          const errored = await mountApi(RESOURCE_URL);
          const raw = await mountApi('/v1/configmaps/default/raw');

          expect(refresh(errored).exists()).toBe(true);
          expect(refresh(raw).exists()).toBe(true);
        });

        it('is not there before the first response, or on the introduction', async() => {
          defer(RESOURCE_URL);

          const pending = await mountApi(RESOURCE_URL);
          const intro = await mountApi('');

          expect(refresh(pending).exists()).toBe(false);
          expect(refresh(intro).exists()).toBe(false);
        });

        it('requests the url again when clicked', async() => {
          const wrapper = await mountResource();

          await clickRefresh(wrapper);

          expect(requested().filter((url) => url === RESOURCE_URL)).toHaveLength(2);
        });
      });

      it.each<[string, 'apiRoot' | 'schemaId' | 'linkActions', string | boolean]>([
        ['api root', 'apiRoot', '/v1'],
        ['schema id', 'schemaId', 'configmap'],
        ['link-actions', 'linkActions', true],
      ])('passes the %s to JsonView', async(_name, prop, expected) => {
        const wrapper = await mountResource();

        expect(json(wrapper).props(prop)).toBe(expected);
      });

      it('enables Refresh again once the request is in', async() => {
        const wrapper = await mountResource();
        const again = defer(RESOURCE_URL);

        await clickRefresh(wrapper);
        again.resolve(configMap());
        await flushPromises();

        expect(refreshButton(wrapper).props('disabled')).toBe(false);
        expect(refreshButton(wrapper).props('leftIcon')).toBe('refresh');
      });
    });

    describe('sidebar', () => {
      const tags = (wrapper: VueWrapper<any>) => Array.from(side(wrapper).element.children).map((child) => child.tagName.toLowerCase());

      it.each([
        ['a steve list', '/v1/configmaps?pagesize=25', stevePage(), ['exclude-paths-stub', 'collection-controls-stub']],
        ['a steve resource', RESOURCE_URL, configMap(), ['exclude-paths-stub']],
        ['a norman list', '/v3/users?limit=25', normanPage(), ['collection-controls-stub']],
      ])('holds, in order, the right parts for %s when the schema offers no operations', async(_name, url, response, expected) => {
        respond(url, response);

        const wrapper = await mountApi(url);

        expect(tags(wrapper)).toStrictEqual(expected);
      });

      it('has no sidebar for a norman resource when the schema offers no operations', async() => {
        respond('/v3/users/u-1', { type: 'user', id: 'u-1' });

        const wrapper = await mountApi('/v3/users/u-1');

        expect(side(wrapper).exists()).toBe(false);
      });

      it.each([
        ['a steve resource', RESOURCE_URL, configMap(), 'configmap', { resourceMethods: ['PUT'] }, ['view-actions-stub', 'exclude-paths-stub']],
        ['a steve list', '/v1/configmaps?pagesize=25', stevePage({ createTypes: { configmap: 'x' } }), 'configmap', { collectionMethods: ['POST'] }, ['view-actions-stub', 'exclude-paths-stub', 'collection-controls-stub']],
        ['a norman resource', '/v3/users/u-1', {
          type: 'user', id: 'u-1', links: { update: 'x' }
        }, 'user', { resourceMethods: ['PUT'] }, ['view-actions-stub']],
      ])('holds ViewActions first when the schema offers operations, for %s', async(_name, url, response, type, schema, expected) => {
        respond(url, response);
        respond(`${ url.startsWith('/v3') ? '/v3' : '/v1' }/schemas/${ type }`, schemaOf(type, schema));

        const wrapper = await mountApi(url);

        expect(tags(wrapper)).toStrictEqual(expected);
      });

      describe('hasSide', () => {
        it.each([
          ['a steve resource without operations', RESOURCE_URL, configMap(), undefined, true, ['exclude-paths-stub']],
          ['a norman resource without operations', '/v3/users/u-1', { type: 'user', id: 'u-1' }, undefined, false, undefined],
          ['a steve list with a revision', '/v1/configmaps?pagesize=25', stevePage(), undefined, true, ['exclude-paths-stub', 'collection-controls-stub']],
          ['a steve schema', '/v1/schemas/x', { type: 'schema', id: 'x' }, undefined, false, undefined],
          ['a norman resource with operations', '/v3/users/u-1', {
            type: 'user', id: 'u-1', links: { update: 'x' }
          }, { resourceMethods: ['PUT'] }, true, ['view-actions-stub']],
        ])('is %s', async(_name, url, response, schema, hasSide, expectedTags) => {
          respond(url, response);

          if (schema) {
            respond('/v3/schemas/user', schemaOf('user', schema));
          }

          const wrapper = await mountApi(url);

          expect(side(wrapper).exists()).toBe(hasSide);
          expect(wrapper.find('.view').classes().includes('one-column')).toBe(!hasSide);
          expect(hasSide ? tags(wrapper) : undefined).toStrictEqual(expectedTags);
        });

        it('is there for a steve-no-vai list, which shows the collection note', async() => {
          state.vai['c-1'] = () => Promise.resolve(false);
          respond('/k8s/clusters/c-1/v1/pods?limit=25', stevePage());

          const wrapper = await mountApi('/k8s/clusters/c-1/v1/pods?limit=25');

          expect(side(wrapper).exists()).toBe(true);
          expect(side(wrapper).findComponent(CollectionControls).exists()).toBe(true);
        });

        it('is not there during a write flow', async() => {
          const wrapper = await mountResource();

          await chooseOperation(wrapper, { operation: 'edit' });

          expect(side(wrapper).exists()).toBe(false);
          expect(wrapper.find('.view').classes()).toContain('one-column');
        });
      });

      it('is left out on the introduction', async() => {
        const wrapper = await mountApi('');

        expect(side(wrapper).exists()).toBe(false);
      });

      it('is left out while the first request is pending', async() => {
        defer(RESOURCE_URL);

        const wrapper = await mountApi(RESOURCE_URL);

        expect(side(wrapper).exists()).toBe(false);
      });

      it('is there for an error and for raw text', async() => {
        respondError(RESOURCE_URL, 500, 'Server Error', { type: 'error' });
        state.responses['/v1/configmaps/default/raw'] = { data: 'text', _headers: { 'content-type': 'text/plain' } };

        const errored = await mountApi(RESOURCE_URL);
        const raw = await mountApi('/v1/configmaps/default/raw');

        expect(side(errored).exists()).toBe(true);
        expect(side(raw).exists()).toBe(true);
      });

      it('is left out for a norman error and norman raw text', async() => {
        respondError('/v3/users/u-1', 500, 'Server Error', { type: 'error' });
        state.responses['/v3/users/raw'] = { data: 'text', _headers: { 'content-type': 'text/plain' } };

        const errored = await mountApi('/v3/users/u-1');
        const raw = await mountApi('/v3/users/raw');

        expect(side(errored).exists()).toBe(false);
        expect(side(raw).exists()).toBe(false);
      });
    });

    it('has ExcludePaths and CollectionControls where they apply, in the sidebar', async() => {
      respond('/v1/configmaps?pagesize=25', stevePage());

      const wrapper = await mountApi('/v1/configmaps?pagesize=25');

      expect(side(wrapper).findComponent(ExcludePaths).exists()).toBe(true);
      expect(side(wrapper).findComponent(CollectionControls).exists()).toBe(true);
    });
  });

  describe('response states', () => {
    it('shows an API error as a banner with the status and a JsonView of the body', async() => {
      respondError(RESOURCE_URL, 404, 'Not Found', { type: 'error', message: 'nope' });

      const wrapper = await mountApi(RESOURCE_URL);

      expect(wrapper.find('[data-testid="api-ui-error"]').text()).toBe('The API responded 404 Not Found');
      expect(json(wrapper).props('data')!.message).toBe('nope');
    });

    it('requests no type schema and offers no operations for an API error', async() => {
      respondError(RESOURCE_URL, 403, 'Forbidden', {
        type: 'error', message: 'no', actions: { restart: 'x' }
      });
      respond('/v1/schemas/configmap', schemaOf('configmap', { resourceMethods: ['PUT'] }));

      const wrapper = await mountApi(RESOURCE_URL);

      expect(requested()).toStrictEqual([RESOURCE_URL]);
      expect(actions(wrapper).exists()).toBe(false);
    });

    it('shows the body, title and operations after a Refresh succeeds from an error', async() => {
      respondError(RESOURCE_URL, 500, 'Server Error', { type: 'error' });
      respond('/v1/schemas/configmap', schemaOf('configmap', { resourceMethods: ['PUT'] }));

      const wrapper = await mountApi(RESOURCE_URL);

      expect(wrapper.find('[data-testid="api-ui-error"]').exists()).toBe(true);

      respond(RESOURCE_URL, configMap());
      await clickRefresh(wrapper);

      expect(wrapper.find('[data-testid="api-ui-error"]').exists()).toBe(false);
      expect(json(wrapper).props('data')!.id).toBe('default/x');
      expect(lastTitle(wrapper)).toBe('ConfigMap x in default');
      expect(actions(wrapper).props('operations')).toStrictEqual([{ operation: 'edit' }]);
    });

    it('shows a non-JSON body as text', async() => {
      state.responses[RESOURCE_URL] = { data: 'plain text', _headers: { 'content-type': 'text/plain' } };

      const wrapper = await mountApi(RESOURCE_URL);

      expect(wrapper.find('[data-testid="api-ui-raw"]').text()).toBe('plain text');
      expect(json(wrapper).exists()).toBe(false);
    });

    it('shows nothing for an empty non-JSON body', async() => {
      state.responses[RESOURCE_URL] = { data: '', _headers: { 'content-type': 'text/plain' } };

      const wrapper = await mountApi(RESOURCE_URL);

      expect(wrapper.find('[data-testid="api-ui-raw"]').exists()).toBe(false);
      expect(json(wrapper).exists()).toBe(false);
    });

    it('shows a transport error\'s message and no body', async() => {
      state.responses[RESOURCE_URL] = () => Promise.reject(new Error('boom'));

      const wrapper = await mountApi(RESOURCE_URL);

      expect(wrapper.find('[data-testid="api-ui-error"]').text()).toBe('The request didn\'t reach the API: boom');
      expect(json(wrapper).exists()).toBe(false);
    });

    it('shows the loading while the first request is pending', async() => {
      defer(RESOURCE_URL);

      const wrapper = await mountApi(RESOURCE_URL);

      expect(wrapper.find('[data-testid="api-ui-loading"]').exists()).toBe(true);
    });
  });

  describe('schema before the body', () => {
    it('shows no body until the type\'s schema is in, then the body and schema together', async() => {
      respond(RESOURCE_URL, configMap());

      const schema = defer('/v1/schemas/configmap');
      const wrapper = await mountApi(RESOURCE_URL);

      expect(json(wrapper).exists()).toBe(false);
      expect(wrapper.find('[data-testid="api-ui-loading"]').exists()).toBe(true);

      schema.resolve(schemaOf('configmap'));
      await flushPromises();

      expect(json(wrapper).props('schemaId')).toBe('configmap');
      expect(actions(wrapper).exists()).toBe(false);
    });

    it('shows no body on a schema definition until the defined type\'s schema is in', async() => {
      const url = '/v1/schemaDefinitions/configmap';

      respond(url, {
        type: 'schemaDefinition', id: 'configmap', definitions: {}
      });
      respond('/v1/schemas/schemaDefinition', schemaOf('schemaDefinition'));

      const defined = defer('/v1/schemas/configmap');
      const wrapper = await mountApi(url);

      expect(json(wrapper).exists()).toBe(false);
      expect(switcher(wrapper).props('views')).toStrictEqual([]);

      defined.resolve(schemaOf('configmap'));
      await flushPromises();

      expect(json(wrapper).exists()).toBe(true);
      expect(switcher(wrapper).props('views').map((view: any) => view.view)).toContain('list');
    });

    it('shows the body with no schema when the schema is missing', async() => {
      respond(RESOURCE_URL, configMap());

      const wrapper = await mountApi(RESOURCE_URL);

      expect(json(wrapper).exists()).toBe(true);
      expect(json(wrapper).props('schemaId')).toBeUndefined();
    });

    it('shows the body with no schema when the schema failed', async() => {
      respond(RESOURCE_URL, configMap());
      respondError('/v1/schemas/configmap', 500, 'Server Error');

      const wrapper = await mountApi(RESOURCE_URL);

      expect(json(wrapper).exists()).toBe(true);
      expect(json(wrapper).props('schemaId')).toBeUndefined();
    });

    it('drops the older results when a newer url comes while the schema is pending', async() => {
      respond(RESOURCE_URL, configMap());

      const schema = defer('/v1/schemas/configmap');
      const wrapper = await mountApi(RESOURCE_URL);

      respond('/v1/pods/ns/y', {
        type: 'pod', id: 'ns/y', metadata: { name: 'y', namespace: 'ns' }
      });
      await wrapper.setProps({ url: '/v1/pods/ns/y' });
      await flushPromises();
      schema.resolve(schemaOf('configmap'));
      await flushPromises();

      expect(json(wrapper).props('data')!.id).toBe('ns/y');
      expect(json(wrapper).props('schemaId')).toBeUndefined();
    });

    it('drops the defined schema that answers after the url changed', async() => {
      respond('/v1/schemaDefinitions/configmap', {
        type: 'schemaDefinition', id: 'configmap', definitions: {}
      });

      const stale = defer('/v1/schemas/configmap');
      const wrapper = await mountApi('/v1/schemaDefinitions/configmap');

      respond('/v1/schemaDefinitions/secret', {
        type: 'schemaDefinition', id: 'secret', definitions: {}
      });
      await wrapper.setProps({ url: '/v1/schemaDefinitions/secret' });
      await flushPromises();
      stale.resolve(schemaOf('configmap'));
      await flushPromises();

      expect(switcher(wrapper).props('views').map((view: any) => view.view)).not.toContain('list');
    });

    describe('references', () => {
      const FIELDS = { resourceFields: { clusterId: { type: 'reference[cluster]' } } };

      it('are set after the body, from their own requests', async() => {
        respond(RESOURCE_URL, configMap());
        respond('/v1/schemas/configmap', schemaOf('configmap', FIELDS));

        const refSchema = defer('/v1/schemas/cluster');
        const wrapper = await mountApi(RESOURCE_URL);

        expect(json(wrapper).props('references')).toStrictEqual({});

        refSchema.resolve(schemaOf('cluster', { links: { collection: 'https://rancher.example/v1/clusters' } }));
        await flushPromises();

        expect(json(wrapper).props('references')).toStrictEqual({ clusterId: 'https://rancher.example/v1/clusters' });
      });

      it('keeps the references across a Refresh until the new ones are in', async() => {
        respond(RESOURCE_URL, configMap());
        respond('/v1/schemas/configmap', schemaOf('configmap', FIELDS));
        respond('/v1/schemas/cluster', schemaOf('cluster', { links: { collection: 'https://rancher.example/v1/clusters' } }));

        const wrapper = await mountApi(RESOURCE_URL);
        const newer = defer('/v1/schemas/cluster');

        await clickRefresh(wrapper);

        expect(json(wrapper).props('references')).toStrictEqual({ clusterId: 'https://rancher.example/v1/clusters' });

        newer.resolve(schemaOf('cluster', { links: { collection: 'https://rancher.example/v1/other' } }));
        await flushPromises();

        expect(json(wrapper).props('references')).toStrictEqual({ clusterId: 'https://rancher.example/v1/other' });
      });

      it('are cleared by a url change', async() => {
        respond(RESOURCE_URL, configMap());
        respond('/v1/schemas/configmap', schemaOf('configmap', FIELDS));
        respond('/v1/schemas/cluster', schemaOf('cluster', { links: { collection: 'https://rancher.example/v1/clusters' } }));

        const wrapper = await mountApi(RESOURCE_URL);

        respond('/v1/configmaps/default/y', configMap());
        await wrapper.setProps({ url: '/v1/configmaps/default/y' });
        await flushPromises();
        const pending = defer('/v1/schemas/cluster');

        respond('/v1/configmaps/default/z', configMap());
        await wrapper.setProps({ url: '/v1/configmaps/default/z' });
        await flushPromises();

        expect(json(wrapper).props('references')).toStrictEqual({});

        pending.resolve(schemaOf('cluster'));
      });

      describe('from several fields', () => {
        const mountFields = () => {
          respond(RESOURCE_URL, configMap());
          respond('/v1/schemas/configmap', schemaOf('configmap', {
            resourceFields: {
              clusterId: { type: 'reference[cluster]' },
              otherId:   { type: 'reference[cluster]' },
              projects:  { type: 'array[reference[project]]' },
              owner:     { type: 'reference[/v3/schemas/user]' },
              name:      { type: 'string' },
            }
          }));
          respond('/v1/schemas/cluster', schemaOf('cluster', { links: { collection: 'https://rancher.example/v1/clusters' } }));
          respond('/v1/schemas/project', schemaOf('project', { links: { collection: 'https://rancher.example/v1/projects' } }));
          respond('/v1/schemas/user', schemaOf('user', { links: { collection: 'https://rancher.example/v1/users' } }));

          return mountApi(RESOURCE_URL);
        };

        it('map a field to the referenced collection', async() => {
          const wrapper = await mountFields();

          expect(json(wrapper).props('references')!.clusterId).toBe('https://rancher.example/v1/clusters');
        });

        it('map an array of references', async() => {
          const wrapper = await mountFields();

          expect(json(wrapper).props('references')!.projects).toBe('https://rancher.example/v1/projects');
        });

        it('map a reference given as a schema path', async() => {
          const wrapper = await mountFields();

          expect(json(wrapper).props('references')!.owner).toBe('https://rancher.example/v1/users');
        });

        it('leave out a field that isn\'t a reference, requesting no schema for it', async() => {
          const wrapper = await mountFields();

          expect(Object.keys(json(wrapper).props('references')!).sort()).toStrictEqual(['clusterId', 'otherId', 'owner', 'projects']);
          expect(requested()).not.toContain('/v1/schemas/undefined');
        });

        it('request each referenced schema once', async() => {
          await mountFields();

          expect(requested().filter((url) => url === '/v1/schemas/cluster')).toHaveLength(1);
        });
      });

      it('drops the references of an earlier url', async() => {
        respond(RESOURCE_URL, configMap());
        respond('/v1/schemas/configmap', schemaOf('configmap', FIELDS));
        respond('/v1/pods/ns/y', { type: 'pod', metadata: { name: 'y', namespace: 'ns' } });

        const stale = defer('/v1/schemas/cluster');
        const wrapper = await mountApi(RESOURCE_URL);

        await wrapper.setProps({ url: '/v1/pods/ns/y' });
        await flushPromises();
        stale.resolve(schemaOf('cluster', { links: { collection: 'https://rancher.example/v1/clusters' } }));
        await flushPromises();

        expect(json(wrapper).props('references')).toStrictEqual({});
      });

      it('gives no reference, and no error, for a schema that 404s', async() => {
        respond(RESOURCE_URL, configMap());
        respond('/v1/schemas/configmap', schemaOf('configmap', FIELDS));

        const wrapper = await mountApi(RESOURCE_URL);

        expect(json(wrapper).props('references')).toStrictEqual({});
        expect(wrapper.find('[data-testid="api-ui-error"]').exists()).toBe(false);
      });
    });
  });

  describe('operations', () => {
    // ViewActions is only there with operations to offer
    const operationsOf = async(options: { schema?: any, response?: any, url?: string }) => {
      const found = actions(await mountResource(options));

      return found.exists() ? found.props('operations') : [];
    };

    it.each([
      ['PUT with links.update', { resourceMethods: ['GET', 'PUT'] }, [{ operation: 'edit' }]],
      ['PATCH with links.patch', { resourceMethods: ['GET', 'PATCH'] }, [{ operation: 'patch' }]],
      ['DELETE with links.remove', { resourceMethods: ['GET', 'DELETE'] }, [{ operation: 'delete' }]],
      ['all three, in order', { resourceMethods: ['DELETE', 'PATCH', 'PUT'] }, [{ operation: 'edit' }, { operation: 'patch' }, { operation: 'delete' }]],
      ['steve\'s blocked methods', { resourceMethods: ['blocked-PUT', 'blocked-PATCH', 'blocked-DELETE'] }, []],
    ])('offers %s', async(_name, schema, expected) => {
      expect(await operationsOf({ schema })).toStrictEqual(expected);
    });

    it('offers a method only when the resource has its link', async() => {
      const response = configMap({ links: { self: 'https://rancher.example/v1/configmaps/default/x', patch: 'https://rancher.example/v1/configmaps/default/x' } });

      expect(await operationsOf({ schema: { resourceMethods: ['PUT', 'PATCH', 'DELETE'] }, response })).toStrictEqual([{ operation: 'patch' }]);
    });

    it('offers neither edit, patch nor delete on a collection', async() => {
      const url = '/v1/configmaps?pagesize=25';

      expect(await operationsOf({
        url,
        schema:   { resourceMethods: ['PUT', 'PATCH', 'DELETE'], collectionMethods: ['GET'] },
        response: stevePage({
          links: {
            update: 'x', patch: 'x', remove: 'x'
          }
        })
      })).toStrictEqual([]);
    });

    it('offers none when a Refresh fails, though the schema is kept', async() => {
      const wrapper = await mountResource({ schema: { resourceMethods: ['PUT'] } });

      respondError(RESOURCE_URL, 500, 'Server Error', {
        type: 'error', links: { update: 'x' }, actions: { restart: 'x' }
      });
      await clickRefresh(wrapper);

      expect(actions(wrapper).exists()).toBe(false);
    });

    it('offers none without a schema', async() => {
      respond(RESOURCE_URL, configMap());

      expect(actions(await mountApi(RESOURCE_URL)).exists()).toBe(false);
    });

    it('has no ViewActions when nothing is offered', async() => {
      const wrapper = await mountResource({ schema: { resourceMethods: ['GET'] } });

      expect(actions(wrapper).exists()).toBe(false);
    });

    it('offers actions from the response\'s actions, sorted, after the method operations', async() => {
      const response = configMap({ actions: { 'z-restart': 'x', 'a-scale': 'y' } });

      expect(await operationsOf({ schema: { resourceMethods: ['PUT'] }, response })).toStrictEqual([
        { operation: 'edit' },
        { operation: 'action', action: 'a-scale' },
        { operation: 'action', action: 'z-restart' },
      ]);
    });

    it('offers actions after Create on a collection', async() => {
      expect(await operationsOf({
        url:      '/v1/configmaps?pagesize=25',
        schema:   { collectionMethods: ['GET', 'POST'] },
        response: stevePage({ createTypes: { configmap: 'x' }, actions: { reindex: 'x' } })
      })).toStrictEqual([{ operation: 'create' }, { operation: 'action', action: 'reindex' }]);
    });

    it('doesn\'t offer an action only the schema lists, but offers one only the response lists', async() => {
      const response = configMap({ actions: { 'only-response': 'x' } });
      const schema = { resourceMethods: [], resourceActions: { 'only-schema': {} } };

      expect(await operationsOf({ schema, response })).toStrictEqual([{ operation: 'action', action: 'only-response' }]);
    });

    it('offers no action without a schema', async() => {
      respond(RESOURCE_URL, configMap({ actions: { restart: 'x' } }));

      expect(actions(await mountApi(RESOURCE_URL)).exists()).toBe(false);
    });

    it('gives WriteFlow the operation and the action', async() => {
      const wrapper = await mountResource({ response: configMap({ actions: { restart: 'x' } }) });

      await chooseOperation(wrapper, { operation: 'action', action: 'restart' });

      expect(writeFlow(wrapper).props('operation')).toBe('action');
      expect(writeFlow(wrapper).props('action')).toBe('restart');
    });

    it.each([
      ['POST and createTypes', ['GET', 'POST'], { configmap: 'x' }, [{ operation: 'create' }]],
      ['POST and empty createTypes', ['GET', 'POST'], {}, []],
      ['POST and no createTypes', ['GET', 'POST'], undefined, []],
      ['createTypes and no POST', ['GET'], { configmap: 'x' }, []],
    ])('offers Create on a collection with %s: %j', async(_name, collectionMethods, createTypes, expected) => {
      const response = stevePage(createTypes ? { createTypes } : {});

      expect(await operationsOf({
        url: '/v1/configmaps?pagesize=25', schema: { collectionMethods }, response
      })).toStrictEqual(expected);
    });

    it('doesn\'t offer Create on a resource', async() => {
      expect(await operationsOf({ schema: { collectionMethods: ['POST'] }, response: configMap({ createTypes: { configmap: 'x' } }) })).toStrictEqual([]);
    });

    describe('namespace', () => {
      const NAMESPACED_URL = '/v1/configmaps/ns?pagesize=25';

      const mountNamespaced = async(url: string, schemas: [string, any][]) => {
        respond(url, stevePage({ createTypes: { configmap: 'x' } }));
        schemas.forEach(([schemaUrl, schema]) => respond(schemaUrl, schema));

        const wrapper = await mountApi(url);

        await chooseOperation(wrapper, { operation: 'create' });

        return wrapper;
      };

      it('gives WriteFlow the steve collection\'s namespace', async() => {
        const wrapper = await mountNamespaced(NAMESPACED_URL, [
          ['/v1/schemas/configmaps', schemaOf('configmaps', { attributes: { namespaced: true } })],
          ['/v1/schemas/configmap', schemaOf('configmap', { collectionMethods: ['POST'] })],
        ]);

        expect(writeFlow(wrapper).props('namespace')).toBe('ns');
      });

      it('gives WriteFlow no namespace for an unlimited list', async() => {
        const wrapper = await mountNamespaced('/v1/configmaps?pagesize=25', [['/v1/schemas/configmap', schemaOf('configmap', { collectionMethods: ['POST'] })]]);

        expect(writeFlow(wrapper).props('namespace')).toBeUndefined();
      });

      it('gives WriteFlow no namespace for a norman collection', async() => {
        respond('/v3/clusters/local/nodes?limit=25', normanPage({ resourceType: 'node', createTypes: { node: 'x' } }));
        respond('/v3/schemas/node', schemaOf('node', { collectionMethods: ['POST'] }));

        const wrapper = await mountApi('/v3/clusters/local/nodes?limit=25');

        await chooseOperation(wrapper, { operation: 'create' });

        expect(writeFlow(wrapper).props('namespace')).toBeUndefined();
      });
    });

    describe('focus after the flow closes', () => {
      const mountFocused = async(template: 'single' | 'split') => {
        const host = document.createElement('div');

        document.body.appendChild(host);
        respond(RESOURCE_URL, configMap());
        respond('/v1/schemas/configmap', schemaOf('configmap', { resourceMethods: ['PUT'] }));

        const wrapper = await mountApi(RESOURCE_URL, { attachTo: host, stubs: { ViewActions: ViewActionsButtons(template) } });

        wrapper.findComponent({ name: 'ViewActions' }).vm.$emit('operation', { operation: 'edit' });
        await flushPromises();

        return wrapper;
      };

      it.each([
        ['an operation button', 'single' as const, '[data-testid="api-ui-operation"]'],
        ['the split\'s own button', 'split' as const, '.own'],
      ])('moves it to %s on close(false)', async(_name, template, selector) => {
        const wrapper = await mountFocused(template);

        writeFlow(wrapper).vm.$emit('close', false);
        await flushPromises();

        expect(document.activeElement).toBe(wrapper.find(selector).element);
      });

      it('moves it on close(true) only once the reload has finished', async() => {
        const wrapper = await mountFocused('single');
        const again = defer(RESOURCE_URL);

        writeFlow(wrapper).vm.$emit('close', true);
        await flushPromises();

        expect(document.activeElement).not.toBe(wrapper.find('[data-testid="api-ui-operation"]').element);

        again.resolve(configMap());
        await flushPromises();

        expect(document.activeElement).toBe(wrapper.find('[data-testid="api-ui-operation"]').element);
      });

      it('throws nothing when no operation is offered', async() => {
        const errorHandler = jest.fn();
        const wrapper = shallowMount(ApiUi, {
          props:  { url: RESOURCE_URL },
          global: {
            renderStubDefaultSlot: true,
            stubs:                 { JsonView: JsonViewStub },
            config:                { errorHandler }
          }
        });

        mounted.push(wrapper);
        respond(RESOURCE_URL, configMap());
        await flushPromises();
        json(wrapper).vm.$emit('action', 'restart', undefined);
        await flushPromises();
        writeFlow(wrapper).vm.$emit('close', false);
        await flushPromises();

        expect(errorHandler.mock.calls).toStrictEqual([]);
        expect(document.activeElement).toBe(document.body);
      });
    });
  });

  describe('views', () => {
    const viewsOf = (wrapper: VueWrapper<any>) => switcher(wrapper).props('views');

    const ROOT_STEVE = '/k8s/clusters/local/v1';
    const COLLECTION = 'https://other.example/v1/configmaps';

    const cases: [string, string, any, [string, any][], any[], string][] = [
      [
        'a steve resource',
        `${ ROOT_STEVE }/configmaps/default/x`,
        configMap(),
        [[`${ ROOT_STEVE }/schemas/configmap`, schemaOf('configmap', { links: { collection: COLLECTION } })]],
        [
          { view: 'resource', url: `${ ROOT_STEVE }/configmaps/default/x` },
          { view: 'list', url: '/v1/configmaps' },
          { view: 'schema', url: `${ ROOT_STEVE }/schemas/configmap` },
          { view: 'schemaDefinition', url: `${ ROOT_STEVE }/schemaDefinitions/configmap` },
        ],
        'resource'
      ],
      [
        'a steve list',
        '/v1/configmaps?pagesize=25',
        stevePage(),
        [['/v1/schemas/configmap', schemaOf('configmap', { links: { collection: COLLECTION } })]],
        [
          { view: 'list', url: '/v1/configmaps' },
          { view: 'schema', url: '/v1/schemas/configmap' },
          { view: 'schemaDefinition', url: '/v1/schemaDefinitions/configmap' },
        ],
        'list'
      ],
      [
        'a steve namespaced list',
        '/v1/configmaps/default?pagesize=25',
        stevePage(),
        [
          ['/v1/schemas/configmaps', schemaOf('configmaps', { attributes: { namespaced: true } })],
          ['/v1/schemas/configmap', schemaOf('configmap', { links: { collection: COLLECTION } })],
        ],
        [
          { view: 'list', url: '/v1/configmaps' },
          { view: 'schema', url: '/v1/schemas/configmap' },
          { view: 'schemaDefinition', url: '/v1/schemaDefinitions/configmap' },
        ],
        'list'
      ],
      [
        'a norman resource',
        '/v3/users/u-1',
        { type: 'user', id: 'u-1' },
        [['/v3/schemas/user', schemaOf('user', { links: { collection: 'https://other.example/v3/users' } })]],
        [
          { view: 'resource', url: '/v3/users/u-1' },
          { view: 'list', url: '/v3/users' },
          { view: 'schema', url: '/v3/schemas/user' },
        ],
        'resource'
      ],
    ];

    it.each(cases)('offers, for %s, its views and the current one', async(_name, url, response, schemas, expected, current) => {
      respond(url, response);
      schemas.forEach(([schemaUrl, schema]) => respond(schemaUrl, schema));

      const wrapper = await mountApi(url);

      expect(viewsOf(wrapper)).toStrictEqual(expected);
      expect(switcher(wrapper).props('currentView')).toBe(current);
    });

    it('takes a schema page\'s list from its own links and its type from the path', async() => {
      respond('/v1/schemas/configmap', {
        type: 'schema', id: 'configmap', links: { collection: 'https://other.example/v1/configmaps' }
      });

      const wrapper = await mountApi('/v1/schemas/configmap');

      expect(switcher(wrapper).props('currentView')).toBe('schema');
      expect(viewsOf(wrapper)).toStrictEqual([
        { view: 'list', url: '/v1/configmaps' },
        { view: 'schema', url: '/v1/schemas/configmap' },
        { view: 'schemaDefinition', url: '/v1/schemaDefinitions/configmap' },
      ]);
    });

    it('takes a schemaDefinition page\'s list from the defined type\'s schema, requested once', async() => {
      respond('/v1/schemaDefinitions/configmap', {
        type: 'schemaDefinition', id: 'configmap', definitions: {}
      });
      respond('/v1/schemas/configmap', schemaOf('configmap', { links: { collection: 'https://other.example/v1/configmaps' } }));

      const wrapper = await mountApi('/v1/schemaDefinitions/configmap');

      expect(switcher(wrapper).props('currentView')).toBe('schemaDefinition');
      expect(viewsOf(wrapper)).toStrictEqual([
        { view: 'list', url: '/v1/configmaps' },
        { view: 'schema', url: '/v1/schemas/configmap' },
        { view: 'schemaDefinition', url: '/v1/schemaDefinitions/configmap' },
      ]);
      expect(requested().filter((url) => url === '/v1/schemas/configmap')).toHaveLength(1);
    });

    it('offers no list on a schemaDefinition page when the defined schema fails', async() => {
      respond('/v1/schemaDefinitions/configmap', {
        type: 'schemaDefinition', id: 'configmap', definitions: {}
      });
      respondError('/v1/schemas/configmap', 500, 'Server Error');

      const wrapper = await mountApi('/v1/schemaDefinitions/configmap');

      expect(viewsOf(wrapper).map((view: any) => view.view)).toStrictEqual(['schema', 'schemaDefinition']);
    });

    it('offers the schemas collection only its list: a schema\'s own schema describes schemas', async() => {
      respond('/v1/schemas?pagesize=25', {
        type: 'collection', resourceType: 'schema', data: []
      });
      respond('/v1/schemas/schema', schemaOf('schema', { links: { collection: 'https://other.example/v1/schemas' } }));

      const wrapper = await mountApi('/v1/schemas?pagesize=25');

      expect(switcher(wrapper).props('currentView')).toBe('list');
      expect(viewsOf(wrapper)).toStrictEqual([{ view: 'list', url: '/v1/schemas' }]);
    });

    describe('of the schema type', () => {
      const SCHEMA_LIST = 'https://other.example/v1/schemas';

      it.each([
        [
          '/v1/schemas?pagesize=25',
          {
            type: 'collection', resourceType: 'schema', data: []
          },
          [['/v1/schemas/schema', schemaOf('schema', { links: { collection: SCHEMA_LIST } })]],
          [{ view: 'list', url: '/v1/schemas' }],
          'list'
        ],
        [
          '/v1/schemas/schema',
          schemaOf('schema', { links: { collection: SCHEMA_LIST } }),
          [],
          [{ view: 'list', url: '/v1/schemas' }, { view: 'schema', url: '/v1/schemas/schema' }],
          'schema'
        ],
        [
          '/v1/schemaDefinitions/schema',
          {
            type: 'schemaDefinition', id: 'schema', definitions: {}
          },
          [['/v1/schemas/schema', schemaOf('schema', { links: { collection: SCHEMA_LIST } })]],
          [{ view: 'list', url: '/v1/schemas' }, { view: 'schemaDefinition', url: '/v1/schemaDefinitions/schema' }],
          'schemaDefinition'
        ],
        [
          '/v1/schemas/pod',
          schemaOf('pod', { links: { collection: 'https://other.example/v1/pods' } }),
          [],
          [{ view: 'list', url: '/v1/pods' }, { view: 'schema', url: '/v1/schemas/pod' }, { view: 'schemaDefinition', url: '/v1/schemaDefinitions/pod' }],
          'schema'
        ],
        [
          '/v3/schemas?limit=25',
          {
            type: 'collection', resourceType: 'schema', data: []
          },
          [],
          [],
          'list'
        ],
      ])('offers %s its own views', async(url, response, schemas: any[][], expected, current) => {
        respond(url, response);
        schemas.forEach(([schemaUrl, schema]) => respond(schemaUrl, schema));

        const wrapper = await mountApi(url);

        expect(viewsOf(wrapper)).toStrictEqual(expected);
        expect(switcher(wrapper).props('currentView')).toBe(current);
      });
    });

    it.each([
      ['/v1'],
      ['/v3'],
      ['/k8s/clusters/c-1/v1'],
    ])('offers a root, %s, only its schemas', async(root) => {
      respond(root, { type: 'apiRoot', links: {} });

      const wrapper = await mountApi(root);

      expect(viewsOf(wrapper)).toStrictEqual([{ view: 'schemas', url: `${ root }/schemas` }]);
      expect(switcher(wrapper).props('currentView')).toBe('root');
    });

    it('offers no list for a type schema without links.collection', async() => {
      respond(RESOURCE_URL, configMap());
      respond('/v1/schemas/configmap', {
        id: 'configmap', type: 'schema', links: {}
      });

      const wrapper = await mountApi(RESOURCE_URL);

      expect(viewsOf(wrapper).map((view: any) => view.view)).toStrictEqual(['resource', 'schema', 'schemaDefinition']);
    });

    it('offers no list, but the other views, without a type schema', async() => {
      respond(RESOURCE_URL, configMap());

      const wrapper = await mountApi(RESOURCE_URL);

      expect(viewsOf(wrapper).map((view: any) => view.view)).toStrictEqual(['resource', 'schema', 'schemaDefinition']);
    });

    it('offers none for an error response', async() => {
      respondError(RESOURCE_URL, 500, 'Server Error', { type: 'error' });

      const wrapper = await mountApi(RESOURCE_URL);

      expect(viewsOf(wrapper)).toStrictEqual([]);
      expect(switcher(wrapper).props('currentView')).toBeUndefined();
    });

    it('offers none while the first response is pending', async() => {
      defer(RESOURCE_URL);

      const wrapper = await mountApi(RESOURCE_URL);

      expect(viewsOf(wrapper)).toStrictEqual([]);
    });

    it('offers none while a write flow is open', async() => {
      const wrapper = await mountResource();

      expect(viewsOf(wrapper)).not.toStrictEqual([]);

      await chooseOperation(wrapper, { operation: 'edit' });

      expect(viewsOf(wrapper)).toStrictEqual([]);
    });

    it('makes no extra schema request on a resource page', async() => {
      await mountResource();

      expect(requested()).toStrictEqual([RESOURCE_URL, '/v1/schemas/configmap']);
    });

    it('makes no extra schema request on a schema page', async() => {
      respond('/v1/schemas/configmap', {
        type: 'schema', id: 'configmap', links: {}
      });

      await mountApi('/v1/schemas/configmap');

      expect(requested()).toStrictEqual(['/v1/schemas/configmap', '/v1/schemas/schema']);
    });

    it('only takes schemas/<type> and schemaDefinitions/<type> with nothing after as a path view', async() => {
      respond('/v1/schemas/x/y', { type: 'foo', id: 'y' });

      const wrapper = await mountApi('/v1/schemas/x/y');

      expect(switcher(wrapper).props('currentView')).toBe('resource');
    });
  });

  describe('fold-except', () => {
    it.each([
      ['a steve resource', RESOURCE_URL, configMap(), []],
      ['a schema', '/v1/schemas/configmap', { type: 'schema', id: 'configmap' }, []],
      ['a steve list', '/v1/configmaps?pagesize=25', stevePage(), ['data']],
      ['a norman list', '/v3/users?limit=25', normanPage(), ['data']],
      ['a namespaced list', '/v1/configmaps/default?pagesize=25', stevePage(), ['data']],
      ['the schemas list', '/v1/schemas?pagesize=25', {
        type: 'collection', resourceType: 'schema', data: []
      }, ['data']],
      ['a schema definition', '/v1/schemaDefinitions/configmap', { type: 'schemaDefinition', id: 'configmap' }, ['definitions']],
      ['a root', '/v1', { type: 'apiRoot' }, undefined],
    ])('gives JsonView %s its fold-except', async(_name, url, response, expected) => {
      respond(url, response);
      respond('/v1/schemas/configmaps', schemaOf('configmaps', { attributes: { namespaced: true } }));

      const wrapper = await mountApi(url);

      expect(json(wrapper).props('foldExcept')).toStrictEqual(expected);
    });

    it('gives an error response none', async() => {
      respondError(RESOURCE_URL, 500, 'Server Error', { type: 'error' });

      const wrapper = await mountApi(RESOURCE_URL);

      expect(json(wrapper).props('foldExcept')).toBeUndefined();
    });

    it('shows no JsonView for a response with no body', async() => {
      state.responses[RESOURCE_URL] = { data: 'text', _headers: { 'content-type': 'text/plain' } };

      const wrapper = await mountApi(RESOURCE_URL);

      expect(json(wrapper).exists()).toBe(false);
    });
  });

  describe('action links', () => {
    it('opens a WriteFlow for the action on the item JsonView emitted', async() => {
      const wrapper = await mountResource();
      const item = { id: 'item-1' };

      json(wrapper).vm.$emit('action', 'restart', item);
      await flushPromises();

      expect(writeFlow(wrapper).props('operation')).toBe('action');
      expect(writeFlow(wrapper).props('action')).toBe('restart');
      expect(writeFlow(wrapper).props('target')).toStrictEqual(item);
    });

    it('targets the response when JsonView names no owner', async() => {
      const wrapper = await mountResource();

      json(wrapper).vm.$emit('action', 'restart', undefined);
      await flushPromises();

      expect(writeFlow(wrapper).props('target').id).toBe('default/x');
    });

    it('targets the response for the sidebar\'s actions', async() => {
      const wrapper = await mountResource({ response: configMap({ actions: { restart: 'x' } }) });

      await chooseOperation(wrapper, { operation: 'action', action: 'restart' });

      expect(writeFlow(wrapper).props('target').id).toBe('default/x');
    });
  });

  describe('edit with exclude', () => {
    const URL_WITH_EXCLUDE = `${ RESOURCE_URL }?exclude=metadata.managedFields`;
    const SELF = '/v1/configmaps/default/x';

    const mountExcluding = async(url: string) => {
      respond('/v1/schemas/configmap', schemaOf('configmap', { resourceMethods: ['PUT', 'PATCH', 'DELETE'] }));
      respond(SELF, configMap({
        metadata: {
          name: 'x', namespace: 'default', resourceVersion: 'full'
        }
      }));
      respond(url, configMap());

      return mountApi(url);
    };

    it('requests the whole resource from links.self and gives it to WriteFlow', async() => {
      const wrapper = await mountExcluding(URL_WITH_EXCLUDE);

      await chooseOperation(wrapper, { operation: 'edit' });

      expect(requested()).toStrictEqual([URL_WITH_EXCLUDE, '/v1/schemas/configmap', SELF]);
      expect(writeFlow(wrapper).props('target').metadata.resourceVersion).toBe('full');
    });

    it('gives WriteFlow the body, with no request, without exclude', async() => {
      const wrapper = await mountExcluding(RESOURCE_URL);

      await chooseOperation(wrapper, { operation: 'edit' });

      expect(requested()).toStrictEqual([RESOURCE_URL, '/v1/schemas/configmap']);
      expect(writeFlow(wrapper).props('target').metadata.resourceVersion).toBeUndefined();
    });

    it.each([
      [{ operation: 'patch' }],
      [{ operation: 'delete' }],
      [{ operation: 'action', action: 'restart' }],
    ])('gives WriteFlow the body, with no request, for %j on a url with exclude', async(operation) => {
      const wrapper = await mountExcluding(URL_WITH_EXCLUDE);

      await chooseOperation(wrapper, operation);

      expect(requested()).toStrictEqual([URL_WITH_EXCLUDE, '/v1/schemas/configmap']);
      expect(writeFlow(wrapper).props('target').metadata.resourceVersion).toBeUndefined();
    });

    it('shows the error banner and no write flow when the request fails', async() => {
      const wrapper = await mountExcluding(URL_WITH_EXCLUDE);

      respondError(SELF, 403, 'Forbidden');
      await chooseOperation(wrapper, { operation: 'edit' });

      expect(wrapper.find('[data-testid="api-ui-error"]').text()).toBe('The API responded 403 Forbidden');
      expect(writeFlow(wrapper).exists()).toBe(false);
    });

    describe('when the url changes before the whole resource arrives', () => {
      const NEXT_URL = '/v1/configmaps/default/y';

      const chooseThenMove = async() => {
        const wrapper = await mountExcluding(URL_WITH_EXCLUDE);
        const whole = defer(SELF);

        respond(NEXT_URL, configMap({ metadata: { name: 'y', namespace: 'default' } }));
        actions(wrapper).vm.$emit('operation', { operation: 'edit' });
        await flushPromises();
        await wrapper.setProps({ url: NEXT_URL });
        await flushPromises();

        return { wrapper, whole };
      };

      it('shows no operation once it does', async() => {
        const { wrapper, whole } = await chooseThenMove();

        whole.resolve(configMap({
          metadata: {
            name: 'x', namespace: 'default', resourceVersion: 'full'
          }
        }));
        await flushPromises();

        expect(writeFlow(wrapper).exists()).toBe(false);
      });

      it('shows no error when the fetch fails', async() => {
        const { wrapper, whole } = await chooseThenMove();

        whole.reject({
          _status: 403, _statusText: 'Forbidden', _headers: JSON_HEADERS
        });
        await flushPromises();

        expect(wrapper.find('[data-testid="api-ui-error"]').exists()).toBe(false);
      });
    });
  });

  describe('exclude paths', () => {
    const store = (exclude: string[]) => localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify({ exclude }));

    it.each([
      ['/v1/configmaps', '/v1/configmaps?pagesize=25&exclude=metadata.managedFields&exclude=status'],
      ['/v1/configmaps/ns/x', '/v1/configmaps/ns/x?exclude=metadata.managedFields&exclude=status'],
      ['/k8s/clusters/c-1/v1/pods', '/k8s/clusters/c-1/v1/pods?pagesize=25&exclude=metadata.managedFields&exclude=status'],
    ])('replaces %s with the stored paths as exclude params, with the page size', async(url, expected) => {
      store(['metadata.managedFields', 'status']);

      const wrapper = await mountApi(url);

      expect(wrapper.emitted('replace')).toStrictEqual([[expected]]);
      expect(requested()).not.toContain(url);
    });

    it.each([
      ['a norman url', '/v3/clusters/local', ['metadata.managedFields']],
      ['the root', '/v1', ['metadata.managedFields']],
      ['a schema', '/v1/schemas/x', ['metadata.managedFields']],
      ['a schema definition', '/v1/schemaDefinitions/x', ['metadata.managedFields']],
      ['a url with its own exclude', '/v1/configmaps/ns/x?exclude=other', ['metadata.managedFields']],
      ['an empty stored list', '/v1/configmaps/ns/x', []],
    ])('does not replace %s', async(_name, url, paths) => {
      store(paths);

      const wrapper = await mountApi(url);

      expect(wrapper.emitted('replace')).toBeUndefined();
      expect(requested()[0]).toBe(url);
    });

    it.each([
      ['a steve resource', RESOURCE_URL, true],
      ['a steve list', '/v1/configmaps?pagesize=25', true],
      ['a norman list', '/v3/users?limit=25', false],
      ['a norman resource', '/v3/users/u-1', false],
      ['a schema', '/v1/schemas/configmap', false],
      ['a schema definition', '/v1/schemaDefinitions/configmap', false],
      ['a root', '/v1', false],
    ])('gives the right ExcludePaths for %s', async(_name, url, shown) => {
      respond(url, { type: 'thing', id: 'x' });

      const wrapper = await mountApi(url);

      expect(wrapper.findComponent(ExcludePaths).exists()).toBe(shown);
    });

    it('gives ExcludePaths the api url', async() => {
      const wrapper = await mountResource();

      expect(wrapper.findComponent(ExcludePaths).props('apiUrl')).toBe(RESOURCE_URL);
    });

    it('does not show ExcludePaths while a write flow is open', async() => {
      const wrapper = await mountResource();

      await chooseOperation(wrapper, { operation: 'edit' });

      expect(wrapper.findComponent(ExcludePaths).exists()).toBe(false);
    });
  });

  describe('schema and cache logging', () => {
    const SOURCES: [string, () => Promise<VueWrapper<any>>, string][] = [
      ['the type\'s schema', async() => {
        respond(RESOURCE_URL, configMap());

        return mountApi(RESOURCE_URL);
      }, 'configmap'],
      ['a reference\'s schema', async() => {
        respond(RESOURCE_URL, configMap());
        respond('/v1/schemas/configmap', schemaOf('configmap', { resourceFields: { clusterId: { type: 'reference[cluster]' } } }));

        return mountApi(RESOURCE_URL);
      }, 'cluster'],
      ['a schema definition\'s defined type', async() => {
        respond('/v1/schemaDefinitions/secret', {
          type: 'schemaDefinition', id: 'secret', definitions: {}
        });

        return mountApi('/v1/schemaDefinitions/secret');
      }, 'secret'],
    ];

    const failing = (type: string, status: number) => respondError(`/v1/schemas/${ type }`, status, 'Failure', { message: 'failure' });

    describe.each(SOURCES)('%s', (_name, mountIt, type) => {
      it.each([403, 404])('is not logged when it fails with %i', async(status) => {
        failing(type, status);

        const wrapper = await mountIt();

        expect(json(wrapper).exists()).toBe(true);
        expect(info.mock.calls).toStrictEqual([]);
      });

      it.each([500, 502])('is logged when it fails with %i', async(status) => {
        failing(type, status);

        const wrapper = await mountIt();

        expect(json(wrapper).exists()).toBe(true);
        expect(info).toHaveBeenCalledWith(`internal-api-ui: the schema for ${ type } couldn't be fetched`, expect.objectContaining({ _status: status }));
      });
    });

    it('logs a cache check failing with anything but 404 and shows no-vai mode', async() => {
      const failure = { _status: 500 };

      state.vai['c-2'] = () => Promise.reject(failure);
      respond('/k8s/clusters/c-2/v1/pods?limit=25', stevePage());

      const wrapper = await mountApi('/k8s/clusters/c-2/v1/pods?limit=25');

      expect(wrapper.findComponent(CollectionControls).props('mode')).toBe('steve-no-vai');
      expect(info).toHaveBeenCalledWith('internal-api-ui: cluster c-2\'s SQL cache couldn\'t be checked, so its collections get no filter, sort or page controls', failure);
    });

    it('does not log a cache check that answers 404, and takes it as vai', async() => {
      // eslint-disable-next-line prefer-promise-reject-errors
      state.vai['c-2'] = () => Promise.reject({ _status: 404 });
      respond('/k8s/clusters/c-2/v1/pods?pagesize=25', stevePage());

      const wrapper = await mountApi('/k8s/clusters/c-2/v1/pods?pagesize=25');

      expect(wrapper.findComponent(CollectionControls).props('mode')).toBe('steve-vai');
      expect(info.mock.calls).toStrictEqual([]);
    });
  });

  describe('collections', () => {
    const settle = (cluster: string, vai: boolean | 'pending' | { _status?: number } | Error) => {
      if (vai === 'pending') {
        state.vai[cluster] = () => new Promise(() => undefined);
      } else if (typeof vai === 'boolean') {
        state.vai[cluster] = () => Promise.resolve(vai);
      } else {
        state.vai[cluster] = () => Promise.reject(vai);
      }
    };

    describe('mode', () => {
      it.each([
        ['norman /v3', '/v3/users', undefined, '/v3/users?limit=25'],
        ['steve /v1', '/v1/pods', undefined, '/v1/pods?pagesize=25'],
        ['steve local', '/k8s/clusters/local/v1/pods', undefined, '/k8s/clusters/local/v1/pods?pagesize=25'],
      ])('is %s, with no cache feature request', async(_name, url, _vai, expected) => {
        const wrapper = await mountApi(url);

        expect(wrapper.emitted('replace')).toStrictEqual([[expected]]);
        expect(mockVaiCheck.mock.calls).toStrictEqual([]);
      });

      it.each([
        ['vai on', true, '/k8s/clusters/c-1/v1/pods?pagesize=25'],
        ['vai off', false, '/k8s/clusters/c-1/v1/pods?limit=25'],
        ['a 404', { _status: 404 }, '/k8s/clusters/c-1/v1/pods?pagesize=25'],
        ['a 500', { _status: 500 }, '/k8s/clusters/c-1/v1/pods?limit=25'],
        ['a transport error', new Error('network'), '/k8s/clusters/c-1/v1/pods?limit=25'],
      ])('pages a downstream cluster with %s as %s', async(_name, vai, expected) => {
        settle('c-1', vai);

        const wrapper = await mountApi('/k8s/clusters/c-1/v1/pods');

        expect(wrapper.emitted('replace')).toStrictEqual([[expected]]);
        expect(mockVaiCheck).toHaveBeenCalledWith({ dispatch: mockStore.dispatch }, 'c-1');
      });

      it('is undefined while the check is pending: no request and no replace', async() => {
        settle('c-1', 'pending');

        const wrapper = await mountApi('/k8s/clusters/c-1/v1/pods');

        expect(wrapper.emitted('replace')).toBeUndefined();
        expect(requested()).toStrictEqual([]);
      });

      it('asks once per cluster, across urls', async() => {
        const wrapper = await mountApi('/k8s/clusters/c-1/v1/pods');

        await wrapper.setProps({ url: '/k8s/clusters/c-1/v1/configmaps' });
        await flushPromises();

        expect(mockVaiCheck).toHaveBeenCalledTimes(1);
      });
    });

    describe('while the check is pending', () => {
      it('shows the loading at once', async() => {
        settle('c-x', 'pending');

        const wrapper = await mountApi('/k8s/clusters/c-x/v1/pods');

        expect(wrapper.find('[data-testid="api-ui-loading"]').exists()).toBe(true);
      });

      it.each([
        ['a resource', '/k8s/clusters/c-x/v1/pods/ns/x'],
        ['a root', '/k8s/clusters/c-x/v1'],
      ])('requests %s before the check resolves', async(_name, url) => {
        settle('c-x', 'pending');

        await mountApi(url);

        expect(requested()).toContain(url);
      });

      it('makes a namespace\'s list wait for the check before paging it', async() => {
        const check = deferred<boolean>();

        state.vai['c-x'] = () => check.promise;
        respond('/k8s/clusters/c-x/v1/schemas/pods', schemaOf('pods', { attributes: { namespaced: true } }));

        const wrapper = await mountApi('/k8s/clusters/c-x/v1/pods/ns');

        expect(wrapper.emitted('replace')).toBeUndefined();
        expect(requested()).toStrictEqual(['/k8s/clusters/c-x/v1/schemas/pods']);

        check.resolve(true);
        await flushPromises();

        expect(wrapper.emitted('replace')).toStrictEqual([['/k8s/clusters/c-x/v1/pods/ns?pagesize=25']]);
      });

      it('makes a type collection wait for the check, then gets its mode\'s page size', async() => {
        const check = deferred<boolean>();

        state.vai['c-x'] = () => check.promise;

        const wrapper = await mountApi('/k8s/clusters/c-x/v1/pods');

        expect(requested()).toStrictEqual([]);

        check.resolve(false);
        await flushPromises();

        expect(wrapper.emitted('replace')).toStrictEqual([['/k8s/clusters/c-x/v1/pods?limit=25']]);
      });

      it('shows no panel for a filtered error until the check has answered', async() => {
        const check = deferred<boolean>();
        const url = '/k8s/clusters/c-x/v1/pods/ns/x?filter=a%3Db';

        state.vai['c-x'] = () => check.promise;
        respondError(url, 422, 'Unprocessable', { type: 'error' });

        const wrapper = await mountApi(url);

        expect(wrapper.findComponent(CollectionControls).exists()).toBe(false);

        check.resolve(true);
        await flushPromises();

        expect(wrapper.findComponent(CollectionControls).exists()).toBe(true);
      });

      it('makes the check once per cluster even while pending', async() => {
        settle('c-x', 'pending');

        const wrapper = await mountApi('/k8s/clusters/c-x/v1/pods');

        await wrapper.setProps({ url: '/k8s/clusters/c-x/v1/configmaps' });
        await flushPromises();

        expect(mockVaiCheck).toHaveBeenCalledTimes(1);
      });

      it('still requests and shows the url, in no-vai mode, when the check rejects with a 500', async() => {
        settle('c-x', { _status: 500 });
        respond('/k8s/clusters/c-x/v1/pods?limit=25', stevePage({ resourceType: 'pod' }));

        const wrapper = await mountApi('/k8s/clusters/c-x/v1/pods?limit=25');

        expect(requested()).toContain('/k8s/clusters/c-x/v1/pods?limit=25');
        expect(json(wrapper).exists()).toBe(true);
        expect(wrapper.findComponent(CollectionControls).props('mode')).toBe('steve-no-vai');
      });

      it('ignores a stale run when the url changed meanwhile', async() => {
        const check = deferred<boolean>();

        state.vai['c-x'] = () => check.promise;

        const wrapper = await mountApi('/k8s/clusters/c-x/v1/pods');

        respond(RESOURCE_URL, configMap());
        await wrapper.setProps({ url: RESOURCE_URL });
        await flushPromises();
        check.resolve(true);
        await flushPromises();

        expect(wrapper.emitted('replace')).toBeUndefined();
        expect(requested()).not.toContain('/k8s/clusters/c-x/v1/pods');
      });
    });

    describe('default page size before the request', () => {
      it.each([
        ['norman', '/v3/users', '/v3/users?limit=25'],
        ['steve vai', '/v1/pods', '/v1/pods?pagesize=25'],
        ['steve vai downstream', '/k8s/clusters/c-1/v1/pods', '/k8s/clusters/c-1/v1/pods?pagesize=25'],
        ['other params kept in order', '/v1/pods?filter=a&sort=b', '/v1/pods?filter=a&sort=b&pagesize=25'],
      ])('adds it to %s as a replace, with no request for the unpaged url', async(_name, url, expected) => {
        const wrapper = await mountApi(url);

        expect(wrapper.emitted('replace')).toStrictEqual([[expected]]);
        expect(requested()).not.toContain(url);
      });

      it('adds limit for steve without vai', async() => {
        settle('c-2', false);

        const wrapper = await mountApi('/k8s/clusters/c-2/v1/pods');

        expect(wrapper.emitted('replace')).toStrictEqual([['/k8s/clusters/c-2/v1/pods?limit=25']]);
      });
    });

    describe('namespace list', () => {
      it.each([
        ['/v1/configmaps/default', '/v1/schemas/configmaps'],
        ['/k8s/clusters/c-1/v1/pods/ns', '/k8s/clusters/c-1/v1/schemas/pods'],
      ])('asks %s\'s schema first and pages a namespaced type before requesting it', async(url, schemaUrl) => {
        respond(schemaUrl, schemaOf('x', { attributes: { namespaced: true } }));

        const wrapper = await mountApi(url);

        expect(requested()).toStrictEqual([schemaUrl]);
        expect(wrapper.emitted('replace')).toStrictEqual([[`${ url }?pagesize=25`]]);
      });

      it('requests a cluster-scoped type\'s two segments as they are', async() => {
        respond('/v1/schemas/namespaces', schemaOf('namespaces', { attributes: { namespaced: false } }));

        const wrapper = await mountApi('/v1/namespaces/kube-system');

        expect(requested()).toContain('/v1/namespaces/kube-system');
        expect(wrapper.emitted('replace')).toBeUndefined();
      });

      it('requests the url as it is when the schema fails', async() => {
        respondError('/v1/schemas/configmaps', 500, 'Server Error');

        const wrapper = await mountApi('/v1/configmaps/default');

        expect(requested()).toContain('/v1/configmaps/default');
        expect(wrapper.emitted('replace')).toBeUndefined();
      });

      it.each([
        ['a schemas path', '/v1/schemas/x'],
        ['a schemaDefinitions path', '/v1/schemaDefinitions/x'],
        ['norman', '/v3/clusters/local'],
      ])('asks no schema first for %s', async(_name, url) => {
        await mountApi(url);

        expect(requested()[0]).toBe(url);
      });
    });

    describe('default page size after the response', () => {
      it('adds it to a norman collection the path doesn\'t show, without showing the unpaged body', async() => {
        const url = '/v3/clusters/local/nodes';

        respond(url, normanPage({ resourceType: 'node' }));

        const wrapper = await mountApi(url);

        expect(wrapper.emitted('replace')).toStrictEqual([['/v3/clusters/local/nodes?limit=25']]);
        expect(json(wrapper).exists()).toBe(false);
      });

      it('never replaces a root that\'s a collection', async() => {
        respond('/v1', {
          type: 'collection', resourceType: 'apiRoot', data: []
        });

        const wrapper = await mountApi('/v1');

        expect(wrapper.emitted('replace')).toBeUndefined();
        expect(json(wrapper).exists()).toBe(true);
      });

      it('never replaces a resource', async() => {
        respond('/v3/clusters/local', { type: 'cluster', id: 'local' });

        const wrapper = await mountApi('/v3/clusters/local');

        expect(wrapper.emitted('replace')).toBeUndefined();
      });
    });

    describe('already paged', () => {
      it.each([
        ['norman limit', '/v3/users?limit=10', undefined],
        ['norman marker', '/v3/users?marker=m', undefined],
        ['steve vai pagesize', '/v1/pods?pagesize=10', undefined],
        ['steve without vai limit', '/k8s/clusters/c-2/v1/pods?limit=10', 'c-2'],
      ])('adds nothing to %s', async(_name, url, noVaiCluster) => {
        if (noVaiCluster) {
          settle(noVaiCluster, false);
        }

        const wrapper = await mountApi(url);

        expect(wrapper.emitted('replace')).toBeUndefined();
        expect(requested()[0]).toBe(url);
      });

      it('adds pagesize beside a steve vai limit', async() => {
        const wrapper = await mountApi('/v1/pods?limit=10');

        expect(wrapper.emitted('replace')).toStrictEqual([['/v1/pods?limit=10&pagesize=25']]);
      });
    });

    describe('page size preference', () => {
      it('reads the per-page preference as a number', async() => {
        state.prefs[ROWS_PER_PAGE] = '50';

        const wrapper = await mountApi('/v1/pods');

        expect(wrapper.emitted('replace')).toStrictEqual([['/v1/pods?pagesize=50']]);
      });

      it.each([[undefined], ['abc']])('falls back to 100 for %p', async(pref) => {
        state.prefs[ROWS_PER_PAGE] = pref;

        const wrapper = await mountApi('/v1/pods');

        expect(wrapper.emitted('replace')).toStrictEqual([['/v1/pods?pagesize=100']]);
      });

      it('gives the panel the page size options as numbers', async() => {
        respond('/v3/users?limit=25', normanPage());

        const wrapper = await mountApi('/v3/users?limit=25');

        expect(wrapper.findComponent(CollectionControls).props('pageSizeOptions')).toStrictEqual([10, 25, 50]);
      });
    });

    describe('panel', () => {
      it.each([
        ['a norman collection with pagination', '/v3/users?limit=25', normanPage(), undefined, true],
        ['a norman collection without pagination', '/v3/users?limit=25', normanPage({ pagination: undefined }), undefined, false],
        ['a steve vai collection with a revision', '/v1/configmaps?pagesize=25', stevePage(), undefined, true],
        ['an empty steve vai result that leaves out count', '/v1/configmaps?pagesize=25', stevePage({ count: undefined }), undefined, true],
        ['a steve list vai doesn\'t back, with no revision', '/v1/schemas?pagesize=25', {
          type: 'collection', resourceType: 'schema', data: []
        }, undefined, false],
        ['a steve collection without vai', '/k8s/clusters/c-2/v1/pods?limit=25', {
          type: 'collection', resourceType: 'pod', data: []
        }, 'c-2', true],
        ['a root', '/v1', {
          type: 'collection', resourceType: 'apiRoot', data: [], revision: '1'
        }, undefined, false],
        ['a resource', RESOURCE_URL, configMap(), undefined, false],
      ])('gives the right panel for %s', async(_name, url, response, noVaiCluster, shown) => {
        if (noVaiCluster) {
          settle(noVaiCluster, false);
        }

        respond(url, response);

        const wrapper = await mountApi(url);

        expect(wrapper.findComponent(CollectionControls).exists()).toBe(shown);
      });

      describe('props', () => {
        const mountPanel = () => {
          respond('/v1/configmaps?pagesize=25', stevePage({ createTypes: { configmap: 'x' } }));
          respond('/v1/schemas/configmap', schemaOf('configmap', { collectionMethods: ['POST'], collectionFilters: { name: { modifiers: ['eq'] } } }));

          return mountApi('/v1/configmaps?pagesize=25');
        };

        it('gets the mode', async() => {
          const wrapper = await mountPanel();

          expect(wrapper.findComponent(CollectionControls).props('mode')).toBe('steve-vai');
        });

        it('gets the api url', async() => {
          const wrapper = await mountPanel();

          expect(wrapper.findComponent(CollectionControls).props('apiUrl')).toBe('/v1/configmaps?pagesize=25');
        });

        it('gets the response', async() => {
          const wrapper = await mountPanel();

          expect(wrapper.findComponent(CollectionControls).props('response').type).toBe('collection');
        });

        it('gets the type schema\'s collection filters', async() => {
          const wrapper = await mountPanel();

          expect(wrapper.findComponent(CollectionControls).props('collectionFilters')).toStrictEqual({ name: { modifiers: ['eq'] } });
        });

        it('is not shown while a write flow is open', async() => {
          const wrapper = await mountPanel();

          await chooseOperation(wrapper, { operation: 'create' });

          expect(wrapper.findComponent(CollectionControls).exists()).toBe(false);
        });
      });

      it('re-emits an absolute norman link from the panel as its api url', async() => {
        respond('/v3/users?limit=25', normanPage());

        const wrapper = await mountApi('/v3/users?limit=25');

        wrapper.findComponent(CollectionControls).vm.$emit('navigate', 'https://other.example/v3/users?limit=25&marker=m');

        expect(wrapper.emitted('navigate')).toStrictEqual([['/v3/users?limit=25&marker=m']]);
      });

      it('emits nothing for a panel url the page can\'t show', async() => {
        respond('/v3/users?limit=25', normanPage());

        const wrapper = await mountApi('/v3/users?limit=25');

        wrapper.findComponent(CollectionControls).vm.$emit('navigate', '/apis/apps/v1');

        expect(wrapper.emitted('navigate')).toBeUndefined();
      });
    });

    describe('error response', () => {
      it('shows the panel, with no response, for an error on a steve vai url with a filter', async() => {
        const url = '/v1/configmaps?pagesize=25&filter=metadata.nope%3Dx';

        respondError(url, 422, 'Unprocessable', { type: 'error' });

        const wrapper = await mountApi(url);
        const controls = wrapper.findComponent(CollectionControls);

        expect(controls.exists()).toBe(true);
        expect(controls.props('response')).toBeUndefined();
      });

      it('shows the panel for an error on a steve vai url with a sort', async() => {
        const url = '/v1/configmaps?pagesize=25&sort=metadata.nope';

        respondError(url, 422, 'Unprocessable', { type: 'error' });

        const wrapper = await mountApi(url);

        expect(wrapper.findComponent(CollectionControls).exists()).toBe(true);
      });

      it.each([
        ['without a filter or sort', '/v1/configmaps?pagesize=25'],
        ['on norman', '/v3/users?limit=25&filter=x&sort=y'],
        ['on steve without vai', '/k8s/clusters/c-2/v1/pods?limit=25&filter=a%3Db&sort=b'],
      ])('shows no panel for an error %s', async(_name, url) => {
        settle('c-2', false);
        respondError(url, 422, 'Unprocessable', { type: 'error' });

        const wrapper = await mountApi(url);

        expect(wrapper.findComponent(CollectionControls).exists()).toBe(false);
      });
    });
  });
});
