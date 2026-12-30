import { flushPromises, mount, VueWrapper } from '@vue/test-utils';
import { createStore } from 'vuex';
import LabeledSelect from '@shell/components/form/LabeledSelect.vue';
import WriteFlow from '../WriteFlow.vue';
import BodyEditor from '../BodyEditor.vue';
import RequestPreview from '../RequestPreview.vue';
import ResponseView from '../ResponseView.vue';
import { ApiSchema } from '../../types/api-schema';

const t = (key: string, args?: Record<string, unknown>) => (args && Object.keys(args).length ? `${ key } ${ JSON.stringify(args) }` : key);

const ORIGIN = window.location.origin;

const STUBS = {
  RcButton: {
    props:    ['disabled'],
    emits:    ['click'],
    template: '<button :disabled="disabled" @click="$emit(\'click\')"><slot /></button>',
  },
  Loading:    { template: '<div class="loading" />' },
  // As the real editor starts on JSON without fields, and tells the flow
  BodyEditor: {
    props: ['value', 'fields', 'operation', 'jsonOnly', 'references', 'toolbar'],
    emits: ['update:value', 'update:valid', 'update:view'],
    mounted() {
      (this as any).$emit('update:view', (this as any).jsonOnly || !(this as any).fields ? 'json' : 'form');
    },
    template: '<div class="body-editor"><button disabled class="dead" /><input class="editor-input" /></div>',
  },
  RequestPreview: {
    props:    ['request', 'sending'],
    emits:    ['send', 'cancel'],
    template: '<div class="request-preview"><button class="p-cancel" @click="$emit(\'cancel\')">cancel</button><button class="p-send" @click="$emit(\'send\')">send</button></div>',
  },
  ResponseView: {
    props:    ['request', 'response', 'currentUrl', 'title', 'listUrl', 'closeWhenDone'],
    emits:    ['retry', 'edit', 'reload', 'close', 'done', 'navigate', 'open'],
    template: '<div class="response-view"><button class="r-close" @click="$emit(\'close\')">close</button></div>',
  },
  LabeledSelect: {
    props:    ['label', 'options', 'value'],
    emits:    ['update:value'],
    template: '<div class="select" />',
  },
};

type Handler = (payload: any) => Promise<any>;

interface Deferred<T> {
  promise: Promise<T>,
  resolve: (value: T) => void,
  reject: (error: unknown) => void,
}

function deferred<T = any>(): Deferred<T> {
  const result = {} as Deferred<T>;

  result.promise = new Promise<T>((resolve, reject) => {
    result.resolve = resolve;
    result.reject = reject;
  });

  return result;
}

function render(props: Record<string, unknown>, handler: Handler = () => Promise.resolve({}), attachTo?: HTMLElement) {
  const request = jest.fn(handler);
  const store = createStore({
    getters: { 'i18n/t': () => t },
    actions: { 'management/request': (_, payload) => request(payload) },
  });
  const wrapper: VueWrapper<any> = mount(WriteFlow, {
    props: {
      operation: 'edit', target: {}, currentUrl: '/v1/configmaps/ns/x', ...props
    },
    global: {
      plugins: [store],
      mocks:   { t },
      stubs:   STUBS,
    },
    attachTo,
  });

  return { wrapper, request };
}

type Wrapper = VueWrapper<any>;

const editor = (wrapper: Wrapper) => wrapper.findComponent(BodyEditor);
const preview = (wrapper: Wrapper) => wrapper.findComponent(RequestPreview);
const responseView = (wrapper: Wrapper) => wrapper.findComponent(ResponseView);
const select = (wrapper: Wrapper, testid: string) => wrapper.findComponent<typeof LabeledSelect>(`[data-testid="${ testid }"]`);
const hasSelect = (wrapper: Wrapper, testid: string) => wrapper.findComponent(LabeledSelect).exists() && wrapper.find(`[data-testid="${ testid }"]`).exists();
const closed = (wrapper: Wrapper) => wrapper.emitted('close');

async function next(wrapper: Wrapper) {
  await wrapper.find('[data-testid="api-ui-edit-next"]').trigger('click');
}

async function send(wrapper: Wrapper) {
  preview(wrapper).vm.$emit('send');
  await flushPromises();
}

async function edit(wrapper: Wrapper, body: unknown) {
  editor(wrapper).vm.$emit('update:value', body);
  await wrapper.vm.$nextTick();
}

const JSON_HEADERS = { 'content-type': 'application/json' };

describe('component: WriteFlow', () => {
  describe('delete', () => {
    const target = { links: { remove: 'https://other.example/v1/configmaps/ns/x' } };

    it('should open on the preview with a DELETE to the remove link as a path', () => {
      const { wrapper } = render({ operation: 'delete', target });

      expect(editor(wrapper).exists()).toStrictEqual(false);
      expect(preview(wrapper).props('request')).toStrictEqual({ method: 'DELETE', url: '/v1/configmaps/ns/x' });
    });

    it('should emit close(false) when the preview is cancelled', async() => {
      const { wrapper } = render({ operation: 'delete', target });

      preview(wrapper).vm.$emit('cancel');

      expect(closed(wrapper)).toStrictEqual([[false]]);
    });

    it('should go back to the preview from the response Edit & Retry', async() => {
      const { wrapper } = render({ operation: 'delete', target });

      await send(wrapper);
      responseView(wrapper).vm.$emit('edit');
      await wrapper.vm.$nextTick();

      expect(preview(wrapper).exists()).toStrictEqual(true);
      expect(editor(wrapper).exists()).toStrictEqual(false);
    });
  });

  describe('sending', () => {
    const target = { links: { remove: '/v1/configmaps/ns/x' } };

    it('should dispatch management/request with the url, method, headers, data and redirectUnauthorized false', async() => {
      const { wrapper, request } = render({ operation: 'patch', target: { links: { patch: '/v1/configmaps/ns/x' } } });

      await edit(wrapper, { data: { a: 'b' } });
      await next(wrapper);
      await send(wrapper);

      expect(request).toHaveBeenCalledWith({
        url:                  '/v1/configmaps/ns/x',
        method:               'PATCH',
        headers:              { 'Content-Type': 'application/merge-patch+json' },
        data:                 { data: { a: 'b' } },
        redirectUnauthorized: false,
      });
    });

    it('should show a JSON body, the status and headers as strings', async() => {
      const res = {
        _status: 200, _statusText: 'OK', _headers: { ...JSON_HEADERS, 'x-count': 5 }, id: 'a'
      };
      const { wrapper } = render({ operation: 'delete', target }, () => Promise.resolve(res));

      await send(wrapper);

      expect(preview(wrapper).exists()).toStrictEqual(false);
      expect(responseView(wrapper).props('response')).toStrictEqual({
        status:     200,
        statusText: 'OK',
        headers:    { 'content-type': 'application/json', 'x-count': '5' },
        body:       res,
      });
    });

    it('should show a text body from the store data wrapper', async() => {
      const res = {
        _status: 200, _statusText: 'OK', _headers: { 'content-type': 'text/plain' }, data: 'hello'
      };
      const { wrapper } = render({ operation: 'delete', target }, () => Promise.resolve(res));

      await send(wrapper);

      expect(responseView(wrapper).props('response').body).toStrictEqual('hello');
    });

    it('should show no body for a 204 with no content type', async() => {
      const res = {
        _status: 204, _statusText: 'No Content', _headers: {}
      };
      const { wrapper } = render({ operation: 'delete', target }, () => Promise.resolve(res));

      await send(wrapper);

      expect(responseView(wrapper).props('response')).toStrictEqual({
        status: 204, statusText: 'No Content', headers: {}, body: undefined
      });
    });

    it('should map an API error like a response', async() => {
      const error = {
        _status: 422, _statusText: 'Unprocessable Entity', _headers: JSON_HEADERS, message: 'bad'
      };
      const { wrapper } = render({ operation: 'delete', target }, () => Promise.reject(error));

      await send(wrapper);

      expect(responseView(wrapper).props('response')).toStrictEqual({
        status: 422, statusText: 'Unprocessable Entity', headers: JSON_HEADERS, body: error
      });
    });

    it('should map a transport error to a message', async() => {
      const { wrapper } = render({ operation: 'delete', target }, () => Promise.reject(new Error('down')));

      await send(wrapper);

      expect(responseView(wrapper).props('response')).toStrictEqual({ message: 'down' });
    });

    it('should pass the request to the response', async() => {
      const { wrapper } = render({ operation: 'delete', target });

      await send(wrapper);

      expect(responseView(wrapper).props('request')).toStrictEqual({ method: 'DELETE', url: '/v1/configmaps/ns/x' });
    });

    it('should pass currentUrl to the response', async() => {
      const { wrapper } = render({
        operation: 'delete', target, currentUrl: '/v1/configmaps/ns/y'
      });

      await send(wrapper);

      expect(responseView(wrapper).props('currentUrl')).toStrictEqual('/v1/configmaps/ns/y');
    });

    it('should pass the title to the response', async() => {
      const { wrapper } = render({
        operation: 'delete', target, title: 'Config Map x'
      });

      await send(wrapper);

      expect(responseView(wrapper).props('title')).toStrictEqual('Config Map x');
    });

    it('should pass the schema collection to the response as the list url', async() => {
      const { wrapper } = render({
        operation: 'delete', target, schema: { id: 'configmap', links: { collection: '/v1/configmaps' } }
      });

      await send(wrapper);

      expect(responseView(wrapper).props('listUrl')).toStrictEqual('/v1/configmaps');
    });

    it('should re-emit navigate from the response', async() => {
      const { wrapper } = render({ operation: 'delete', target });

      await send(wrapper);
      responseView(wrapper).vm.$emit('navigate', '/v1/pods');

      expect(wrapper.emitted('navigate')).toStrictEqual([['/v1/pods']]);
    });

    it('should re-emit open from the response', async() => {
      const { wrapper } = render({ operation: 'delete', target });

      await send(wrapper);
      responseView(wrapper).vm.$emit('open', '/v1/nodes');

      expect(wrapper.emitted('open')).toStrictEqual([['/v1/nodes']]);
    });

    it('should emit close(true) from Close once a request reached the API', async() => {
      const { wrapper } = render({ operation: 'delete', target }, () => Promise.resolve({ _status: 200, _headers: {} }));

      await send(wrapper);
      responseView(wrapper).vm.$emit('close');

      expect(closed(wrapper)).toStrictEqual([[true]]);
    });

    it('should emit close(true) from Close after an API error too', async() => {
      // eslint-disable-next-line prefer-promise-reject-errors
      const { wrapper } = render({ operation: 'delete', target }, () => Promise.reject({ _status: 500, _headers: {} }));

      await send(wrapper);
      responseView(wrapper).vm.$emit('close');

      expect(closed(wrapper)).toStrictEqual([[true]]);
    });

    it('should emit close(false) from Close when the request never reached the API', async() => {
      const { wrapper } = render({ operation: 'delete', target }, () => Promise.reject(new Error('down')));

      await send(wrapper);
      responseView(wrapper).vm.$emit('close');

      expect(closed(wrapper)).toStrictEqual([[false]]);
    });

    it('should emit close(true) from Reload', async() => {
      const { wrapper } = render({ operation: 'delete', target }, () => Promise.reject(new Error('down')));

      await send(wrapper);
      responseView(wrapper).vm.$emit('reload');

      expect(closed(wrapper)).toStrictEqual([[true]]);
    });

    it('should send again from Retry', async() => {
      const { wrapper, request } = render({ operation: 'delete', target }, () => Promise.reject(new Error('down')));

      await send(wrapper);
      responseView(wrapper).vm.$emit('retry');
      await flushPromises();

      expect(request).toHaveBeenCalledTimes(2);
    });

    it('should tell the preview it is sending until the answer arrives', async() => {
      const answer = deferred();
      const { wrapper } = render({ operation: 'delete', target }, () => answer.promise);

      preview(wrapper).vm.$emit('send');
      await wrapper.vm.$nextTick();

      expect(preview(wrapper).props('sending')).toStrictEqual(true);

      answer.resolve({ _status: 200, _headers: {} });
      await flushPromises();

      expect(responseView(wrapper).exists()).toStrictEqual(true);
    });
  });

  describe('edit', () => {
    const resource = {
      id:       'ns/x',
      type:     'configmap',
      links:    { self: '/v1/configmaps/ns/x', update: 'https://other.example/v1/configmaps/ns/x' },
      actions:  { a: '/v1/x?action=a' },
      metadata: {
        name: 'x', namespace: 'ns', resourceVersion: '12', fields: [1], relationships: [2], state: { name: 'active' }
      },
      data: { a: 'b' },
    };

    // What no test may have changed, to compare what a flow did to its target against
    const pristine = JSON.parse(JSON.stringify(resource));

    const fresh = () => JSON.parse(JSON.stringify(pristine));
    const steveSeed = () => editor(render({
      operation: 'edit', target: fresh(), apiRoot: '/v1'
    }).wrapper).props('value');

    it('should seed steve with the object less its links', () => {
      expect(steveSeed()).not.toHaveProperty('links');
    });

    it('should seed steve with the object less its actions', () => {
      expect(steveSeed()).not.toHaveProperty('actions');
    });

    it('should seed steve with the metadata less fields, relationships and state', () => {
      expect(steveSeed().metadata).toStrictEqual({
        name: 'x', namespace: 'ns', resourceVersion: '12'
      });
    });

    it('should seed steve keeping the rest of the object and the resourceVersion', () => {
      expect(steveSeed()).toStrictEqual({
        id:       'ns/x',
        type:     'configmap',
        metadata: {
          name: 'x', namespace: 'ns', resourceVersion: '12'
        },
        data: { a: 'b' },
      });
    });

    it('should seed norman with only the resourceFields keys the resource has', () => {
      const { wrapper } = render({
        operation: 'edit',
        apiRoot:   '/v3',
        target:    {
          id: 'u-1', name: 'n', enabled: true, links: { update: '/v3/users/u-1' }, extra: 'x'
        },
        schema: {
          id:             'user',
          resourceFields: {
            name: { type: 'string' }, enabled: { type: 'boolean' }, missing: { type: 'string' }
          }
        },
      });

      expect(editor(wrapper).props('value')).toStrictEqual({ name: 'n', enabled: true });
    });

    it('should not change the resource it was given', () => {
      const target = JSON.parse(JSON.stringify(pristine));

      render({
        operation: 'edit', target, apiRoot: '/v1'
      });

      expect(target).toStrictEqual(pristine);
    });

    it('should open on the editor with Preview request enabled', () => {
      const { wrapper } = render({
        operation: 'edit', target: fresh(), apiRoot: '/v1'
      });

      expect(editor(wrapper).exists()).toStrictEqual(true);
      expect(preview(wrapper).exists()).toStrictEqual(false);
      expect(wrapper.find('[data-testid="api-ui-edit-next"]').attributes('disabled')).toBeUndefined();
    });

    it('should disable Preview request while the editor reports invalid', async() => {
      const { wrapper } = render({
        operation: 'edit', target: fresh(), apiRoot: '/v1'
      });

      editor(wrapper).vm.$emit('update:valid', false);
      await wrapper.vm.$nextTick();

      expect(wrapper.find('[data-testid="api-ui-edit-next"]').attributes('disabled')).toBeDefined();

      editor(wrapper).vm.$emit('update:valid', true);
      await wrapper.vm.$nextTick();

      expect(wrapper.find('[data-testid="api-ui-edit-next"]').attributes('disabled')).toBeUndefined();
    });

    it('should preview a PUT to the update link as a path with the edited body', async() => {
      const { wrapper } = render({
        operation: 'edit', target: fresh(), apiRoot: '/v1'
      });

      await edit(wrapper, { edited: true });
      await next(wrapper);

      expect(preview(wrapper).props('request')).toStrictEqual({
        method: 'PUT', url: '/v1/configmaps/ns/x', body: { edited: true }
      });
    });

    it('should go back to the editor with the body kept from the preview Cancel', async() => {
      const { wrapper } = render({
        operation: 'edit', target: fresh(), apiRoot: '/v1'
      });

      await edit(wrapper, { edited: true });
      await next(wrapper);
      preview(wrapper).vm.$emit('cancel');
      await wrapper.vm.$nextTick();

      expect(editor(wrapper).props('value')).toStrictEqual({ edited: true });
      expect(closed(wrapper)).toBeUndefined();
    });

    it('should go back to the editor with the body kept from Edit & Retry', async() => {
      const { wrapper } = render({
        operation: 'edit', target: fresh(), apiRoot: '/v1'
      });

      await edit(wrapper, { edited: true });
      await next(wrapper);
      await send(wrapper);
      responseView(wrapper).vm.$emit('edit');
      await wrapper.vm.$nextTick();

      expect(editor(wrapper).props('value')).toStrictEqual({ edited: true });
    });

    it('should emit close(false) from the editor Cancel before anything is sent', async() => {
      const { wrapper } = render({
        operation: 'edit', target: fresh(), apiRoot: '/v1'
      });

      await wrapper.find('[data-testid="api-ui-edit-cancel"]').trigger('click');

      expect(closed(wrapper)).toStrictEqual([[false]]);
    });

    it('should emit close(true) from the editor Cancel once a request reached the API', async() => {
      const { wrapper } = render({
        operation: 'edit', target: fresh(), apiRoot: '/v1'
      });

      await next(wrapper);
      await send(wrapper);
      responseView(wrapper).vm.$emit('edit');
      await wrapper.vm.$nextTick();
      await wrapper.find('[data-testid="api-ui-edit-cancel"]').trigger('click');

      expect(closed(wrapper)).toStrictEqual([[true]]);
    });

    it('should give the editor the page schema references as paths', () => {
      const { wrapper } = render({
        operation:  'edit',
        target:     fresh(),
        apiRoot:    '/v3',
        schema:     { id: 'user', resourceFields: {} },
        references: { clusterId: `${ ORIGIN }/v3/clusters`, other: 'https://other.example/v3/projects?x=1' },
      });

      expect(editor(wrapper).props('references')).toStrictEqual({ clusterId: '/v3/clusters', other: '/v3/projects?x=1' });
    });

    it('should give the editor the page schema fields', () => {
      const schema: ApiSchema = { id: 'user', resourceFields: { name: { type: 'string' } } };
      const { wrapper } = render({
        operation: 'edit', target: fresh(), apiRoot: '/v3', schema
      });

      expect(editor(wrapper).props('fields')).toStrictEqual(schema.resourceFields);
    });
  });

  describe('norman create', () => {
    const schema: ApiSchema = {
      id:             'user',
      resourceFields: {
        enabled: {
          type: 'boolean', create: true, default: true
        },
        mustChangePassword: {
          type: 'boolean', create: true, default: false
        },
        name: {
          type: 'string', create: true, default: null
        },
        nodefault: { type: 'string', create: true },
      },
    };
    const target = { type: 'collection', createTypes: { user: '/v3/users' } };

    it('should seed the non-null defaults of the create fields, with no schemaDefinitions request', async() => {
      const { wrapper, request } = render({
        operation: 'create', target, schema, apiRoot: '/v3'
      });

      await flushPromises();

      expect(editor(wrapper).props('value')).toStrictEqual({ enabled: true, mustChangePassword: false });
      expect(request).toHaveBeenCalledTimes(0);
    });

    it('should leave out the defaults of fields that cannot be set on a create', async() => {
      const { wrapper } = render({
        operation: 'create',
        target,
        schema:    {
          id:             'user',
          resourceFields: {
            readonly: {
              type: 'string', update: true, default: 'x'
            }
          }
        },
        apiRoot: '/v3',
      });

      await flushPromises();

      expect(editor(wrapper).props('value')).toStrictEqual({});
    });

    it('should overlay the collection createDefaults', async() => {
      const { wrapper } = render({
        operation: 'create', target: { ...target, createDefaults: { enabled: false, extra: 1 } }, schema, apiRoot: '/v3'
      });

      await flushPromises();

      expect(editor(wrapper).props('value')).toStrictEqual({
        enabled: false, mustChangePassword: false, extra: 1
      });
    });

    it('should post to the create type as a path with the body', async() => {
      const { wrapper } = render({
        operation: 'create', target: { ...target, createTypes: { user: 'https://other.example/v3/users' } }, schema, apiRoot: '/v3'
      });

      await flushPromises();
      await edit(wrapper, { name: 'n' });
      await next(wrapper);

      expect(preview(wrapper).props('request')).toStrictEqual({
        method: 'POST', url: '/v3/users', body: { name: 'n' }
      });
    });
  });

  describe('steve create', () => {
    const target = { type: 'collection', createTypes: { configmap: '/v1/configmaps' } };
    const schema: ApiSchema = {
      id:         'configmap',
      attributes: {
        version: 'v1', kind: 'ConfigMap', namespaced: true
      }
    };

    const definitionHandler = (definition: unknown): Handler => (payload) => (payload.url === '/v1/schemaDefinitions/configmap' ? Promise.resolve(definition) : Promise.resolve({}));

    const seedOf = async(definition: unknown, props: Record<string, unknown> = {}) => {
      const { wrapper } = render({
        operation: 'create', target, schema, apiRoot: '/v1', ...props
      }, definitionHandler(definition));

      await flushPromises();

      return editor(wrapper).props('value');
    };

    const EMPTY = { definitionType: 'D', definitions: { D: { resourceFields: {} } } };

    it('should seed apiVersion from group and version', async() => {
      const seed = await seedOf(EMPTY, {
        schema: {
          id:         'configmap',
          attributes: {
            group: 'apps', version: 'v1', kind: 'Deployment', namespaced: true
          }
        }
      });

      expect(seed.apiVersion).toStrictEqual('apps/v1');
    });

    it('should use the version alone for the core group', async() => {
      expect((await seedOf(EMPTY)).apiVersion).toStrictEqual('v1');
    });

    it('should seed the kind', async() => {
      expect((await seedOf(EMPTY)).kind).toStrictEqual('ConfigMap');
    });

    it('should seed an empty metadata name', async() => {
      expect((await seedOf(EMPTY)).metadata.name).toStrictEqual('');
    });

    it('should seed an empty namespace when there is none to give', async() => {
      expect((await seedOf(EMPTY)).metadata.namespace).toStrictEqual('');
    });

    it.each([
      ['string', ''],
      ['int', 0],
      ['boolean', false],
      ['array', []],
      ['map', {}],
      ['Other', { g: '' }],
      ['Unknown', {}],
    ])('should seed a required %s field as %j', async(type, expected) => {
      const seed = await seedOf({
        definitionType: 'D',
        definitions:    {
          D:     { resourceFields: { f: { type, required: true }, optional: { type: 'string' } } },
          Other: { resourceFields: { g: { type: 'string', required: true }, h: { type: 'string' } } },
        },
      });

      expect(seed.f).toStrictEqual(expected);
      expect(seed).not.toHaveProperty('optional');
    });

    it('should seed the required fields of an apps.deployment recursively', async() => {
      const seed = await seedOf({
        definitionType: 'Deployment',
        definitions:    {
          Deployment:     { resourceFields: { metadata: { type: 'ObjectMeta' }, spec: { type: 'DeploymentSpec', required: true } } },
          DeploymentSpec: {
            resourceFields: {
              replicas: { type: 'int' }, selector: { type: 'LabelSelector', required: true }, template: { type: 'PodTemplateSpec', required: true }
            }
          },
          LabelSelector:   { resourceFields: { matchLabels: { type: 'map' } } },
          PodTemplateSpec: { resourceFields: { metadata: { type: 'ObjectMeta' }, spec: { type: 'PodSpec', required: true } } },
          PodSpec:         { resourceFields: { containers: { type: 'array', required: true } } },
        },
      }, {
        schema: {
          id:         'configmap',
          attributes: {
            group: 'apps', version: 'v1', kind: 'Deployment', namespaced: true
          }
        }
      });

      expect(seed).toStrictEqual({
        apiVersion: 'apps/v1',
        kind:       'Deployment',
        spec:       { selector: {}, template: { spec: { containers: [] } } },
        metadata:   { name: '', namespace: '' },
      });
    });

    it('should seed a configmap with nothing required but its metadata', async() => {
      const seed = await seedOf({
        definitionType: 'ConfigMap',
        definitions:    { ConfigMap: { resourceFields: { data: { type: 'map' }, metadata: { type: 'ObjectMeta' } } } },
      });

      expect(seed).toStrictEqual({
        apiVersion: 'v1', kind: 'ConfigMap', metadata: { name: '', namespace: '' }
      });
    });

    it('should stop at a definition that contains itself', async() => {
      const seed = await seedOf({
        definitionType: 'D',
        definitions:    { D: { resourceFields: { f: { type: 'D', required: true } } } },
      });

      expect(seed.f).toStrictEqual({});
    });

    it('should stop at definitions that contain each other', async() => {
      const seed = await seedOf({
        definitionType: 'A',
        definitions:    {
          A: { resourceFields: { b: { type: 'B', required: true } } },
          B: { resourceFields: { a: { type: 'A', required: true } } },
        },
      });

      expect(seed.b).toStrictEqual({ a: {} });
    });

    it('should seed the same definition in full for two fields', async() => {
      const seed = await seedOf({
        definitionType: 'D',
        definitions:    {
          D: { resourceFields: { first: { type: 'X', required: true }, second: { type: 'X', required: true } } },
          X: { resourceFields: { g: { type: 'string', required: true } } },
        },
      });

      expect(seed.first).toStrictEqual({ g: '' });
      expect(seed.second).toStrictEqual({ g: '' });
    });

    it('should keep required metadata fields beside the name', async() => {
      const seed = await seedOf({
        definitionType: 'D',
        definitions:    {
          D:          { resourceFields: { metadata: { type: 'ObjectMeta', required: true } } },
          ObjectMeta: { resourceFields: { generateName: { type: 'string', required: true }, labels: { type: 'map' } } },
        },
      });

      expect(seed.metadata).toStrictEqual({
        generateName: '', name: '', namespace: ''
      });
    });

    it('should set the namespace from the namespace prop when namespaced', async() => {
      const seed = await seedOf({ definitionType: 'D', definitions: { D: { resourceFields: {} } } }, { namespace: 'ns' });

      expect(seed.metadata).toStrictEqual({ name: '', namespace: 'ns' });
    });

    it('should leave out the namespace when not namespaced', async() => {
      const seed = await seedOf({ definitionType: 'D', definitions: { D: { resourceFields: {} } } }, {
        schema: {
          id:         'configmap',
          attributes: {
            version: 'v1', kind: 'Namespace', namespaced: false
          }
        },
        namespace: 'ns'
      });

      expect(seed.metadata).toStrictEqual({ name: '' });
    });

    it('should request the schemaDefinition of the type', async() => {
      const { request } = render({
        operation: 'create', target, schema, apiRoot: '/v1'
      });

      await flushPromises();

      expect(request).toHaveBeenCalledWith({ url: '/v1/schemaDefinitions/configmap', redirectUnauthorized: false });
    });

    describe('when the schemaDefinition fails', () => {
      it.each([
        ['503 with a message', { _status: 503, message: 'not ready' }, '503 not ready'],
        ['500 with a status text', { _status: 500, _statusText: 'Internal Server Error' }, '500 Internal Server Error'],
        ['a transport error', new Error('down'), 'down'],
      ])('should show the seed error with the status and message for %s, and the basic seed', async(_, error, message) => {
        const { wrapper } = render({
          operation: 'create', target, schema, apiRoot: '/v1'
        }, () => Promise.reject(error));

        await flushPromises();

        expect(wrapper.find('[data-testid="api-ui-seed-error"]').text()).toStrictEqual(`internalApiUi.editor.seedError ${ JSON.stringify({ type: 'configmap', message }) }`);
        expect(editor(wrapper).props('value')).toStrictEqual({
          apiVersion: 'v1', kind: 'ConfigMap', metadata: { name: '', namespace: '' }
        });
      });

      it('should clear the seed error on the next type choice', async() => {
        const { wrapper } = render({
          operation: 'create',
          target:    { type: 'collection', createTypes: { a: '/v1/a', b: '/v1/b' } },
          schema:    { id: 'a', attributes: { version: 'v1', kind: 'A' } },
          apiRoot:   '/v1',
        // eslint-disable-next-line prefer-promise-reject-errors
        }, (payload) => (payload.url === '/v1/schemaDefinitions/a' ? Promise.reject({ _status: 503, message: 'later' }) : Promise.resolve(payload.url === '/v1/schemas/b' ? { id: 'b', attributes: { version: 'v1', kind: 'B' } } : {})));

        await flushPromises();

        expect(wrapper.find('[data-testid="api-ui-seed-error"]').exists()).toStrictEqual(true);

        select(wrapper, 'api-ui-create-type').vm.$emit('update:value', 'b');
        await flushPromises();

        expect(wrapper.find('[data-testid="api-ui-seed-error"]').exists()).toStrictEqual(false);
      });

      it('should show no banner for a 404 and log the type and the error', async() => {
        const error = { _status: 404, message: 'nope' };
        const log = jest.spyOn(console, 'error').mockImplementation(() => undefined);
        const { wrapper } = render({
          operation: 'create', target, schema, apiRoot: '/v1'
        }, () => Promise.reject(error));

        await flushPromises();

        expect(wrapper.find('[data-testid="api-ui-seed-error"]').exists()).toStrictEqual(false);
        expect(log).toHaveBeenCalledWith('internal-api-ui: schemaDefinition for configmap not fetched', error);
        expect(editor(wrapper).props('value')).toStrictEqual({
          apiVersion: 'v1', kind: 'ConfigMap', metadata: { name: '', namespace: '' }
        });
      });
    });

    describe('while the seed is prepared', () => {
      const prepare = async() => {
        const definition = deferred();
        const { wrapper } = render({
          operation: 'create', target, schema, apiRoot: '/v1'
        }, () => definition.promise);

        await wrapper.vm.$nextTick();

        return { wrapper, definition };
      };

      it('should show Loading and no editor', async() => {
        const { wrapper } = await prepare();

        expect(wrapper.find('.loading').exists()).toStrictEqual(true);
        expect(editor(wrapper).exists()).toStrictEqual(false);
      });

      it('should disable Preview request', async() => {
        const { wrapper } = await prepare();

        expect(wrapper.find('[data-testid="api-ui-edit-next"]').attributes('disabled')).toBeDefined();
      });

      it('should show the editor and enable Preview request once it is', async() => {
        const { wrapper, definition } = await prepare();

        definition.resolve({ definitionType: 'D', definitions: { D: { resourceFields: {} } } });
        await flushPromises();

        expect(wrapper.find('.loading').exists()).toStrictEqual(false);
        expect(editor(wrapper).exists()).toStrictEqual(true);
        expect(wrapper.find('[data-testid="api-ui-edit-next"]').attributes('disabled')).toBeUndefined();
      });

      it('should keep the seed of the later type when an earlier type seed arrives last', async() => {
        const early = deferred();
        const { wrapper } = render({
          operation: 'create',
          target:    {
            type:        'collection',
            createTypes: {
              a: '/v1/a', b: '/v1/b', c: '/v1/c'
            }
          },
          schema:  { id: 'a', attributes: { version: 'v1', kind: 'A' } },
          apiRoot: '/v1',
        }, (payload) => {
          if (payload.url === '/v1/schemaDefinitions/b') {
            return early.promise;
          }

          return Promise.resolve(payload.url.startsWith('/v1/schemas/') ? { id: payload.url.split('/').pop(), attributes: { version: 'v1', kind: payload.url.split('/').pop()?.toUpperCase() } } : {});
        });

        await flushPromises();
        select(wrapper, 'api-ui-create-type').vm.$emit('update:value', 'b');
        await flushPromises();
        select(wrapper, 'api-ui-create-type').vm.$emit('update:value', 'c');
        await flushPromises();
        early.resolve({ definitionType: 'D', definitions: { D: { resourceFields: {} } } });
        await flushPromises();

        expect(editor(wrapper).props('value').kind).toStrictEqual('C');
      });
    });
  });

  describe('create type', () => {
    const resourceFields = {
      x: {
        type: 'int', create: true, default: 5
      }
    };
    const target = {
      type:        'collection',
      createTypes: {
        a: '/v3/a', b: '/v3/b', c: '/v3/c'
      }
    };

    it('should choose the schema own id when it is a create type', async() => {
      const { wrapper } = render({
        operation: 'create', target, schema: { id: 'b', resourceFields }, apiRoot: '/v3'
      });

      await flushPromises();

      expect(select(wrapper, 'api-ui-create-type').props('value')).toStrictEqual('b');
    });

    it('should choose the first create type when the schema id is not one', async() => {
      const { wrapper } = render({
        operation: 'create', target, schema: { id: 'other', resourceFields }, apiRoot: '/v3'
      });

      await flushPromises();

      expect(select(wrapper, 'api-ui-create-type').props('value')).toStrictEqual('a');
    });

    it('should offer the create types as options', async() => {
      const { wrapper } = render({
        operation: 'create', target, schema: { id: 'a', resourceFields }, apiRoot: '/v3'
      });

      await flushPromises();

      expect(select(wrapper, 'api-ui-create-type').props('options')).toStrictEqual([
        { label: 'a', value: 'a' }, { label: 'b', value: 'b' }, { label: 'c', value: 'c' }
      ]);
    });

    it('should show the select only with two or more create types', async() => {
      const { wrapper } = render({
        operation: 'create', target: { type: 'collection', createTypes: { a: '/v3/a' } }, schema: { id: 'a', resourceFields }, apiRoot: '/v3'
      });

      await flushPromises();

      expect(hasSelect(wrapper, 'api-ui-create-type')).toStrictEqual(false);
    });

    it('should post to the chosen create type', async() => {
      const { wrapper } = render({
        operation: 'create', target, schema: { id: 'a', resourceFields }, apiRoot: '/v3'
      }, (payload) => Promise.resolve(payload.url === '/v3/schemas/c' ? { id: 'c', resourceFields } : {}));

      await flushPromises();
      select(wrapper, 'api-ui-create-type').vm.$emit('update:value', 'c');
      await flushPromises();
      await next(wrapper);

      expect(preview(wrapper).props('request').url).toStrictEqual('/v3/c');
    });

    it('should request the schema of the new type, use its fields and seed the body afresh', async() => {
      const other: ApiSchema = {
        id:             'b',
        resourceFields: {
          y: {
            type: 'string', create: true, default: 'why'
          }
        }
      };
      const { wrapper, request } = render({
        operation: 'create', target, schema: { id: 'a', resourceFields }, apiRoot: '/v3'
      }, (payload) => Promise.resolve(payload.url === '/v3/schemas/b' ? other : {}));

      await flushPromises();
      await edit(wrapper, { typed: 'by the user' });
      select(wrapper, 'api-ui-create-type').vm.$emit('update:value', 'b');
      await flushPromises();

      expect(request).toHaveBeenCalledWith({ url: '/v3/schemas/b', redirectUnauthorized: false });
      expect(editor(wrapper).props('fields')).toStrictEqual(other.resourceFields);
      expect(editor(wrapper).props('value')).toStrictEqual({ y: 'why' });
    });

    it('should show the schema error and no fields, but seed afresh, when the new type schema fails', async() => {
      const { wrapper } = render({
        operation: 'create', target: { ...target, createDefaults: { d: 1 } }, schema: { id: 'a', resourceFields }, apiRoot: '/v3'
      // eslint-disable-next-line prefer-promise-reject-errors
      }, (payload) => (payload.url === '/v3/schemas/b' ? Promise.reject({ _status: 404, _statusText: 'Not Found' }) : Promise.resolve({})));

      await flushPromises();
      await edit(wrapper, { typed: 'by the user' });
      select(wrapper, 'api-ui-create-type').vm.$emit('update:value', 'b');
      await flushPromises();

      expect(wrapper.find('[data-testid="api-ui-schema-error"]').text()).toStrictEqual(`internalApiUi.editor.schemaError ${ JSON.stringify({ type: 'b', message: '404 Not Found' }) }`);
      expect(editor(wrapper).props('fields')).toBeUndefined();
      expect(editor(wrapper).props('value')).toStrictEqual({ d: 1 });
    });

    it('should clear the schema error on the next type choice', async() => {
      const { wrapper } = render({
        operation: 'create', target, schema: { id: 'a', resourceFields }, apiRoot: '/v3'
      // eslint-disable-next-line prefer-promise-reject-errors
      }, (payload) => (payload.url === '/v3/schemas/b' ? Promise.reject({ _status: 404, _statusText: 'Not Found' }) : Promise.resolve({ id: 'c', resourceFields })));

      await flushPromises();
      select(wrapper, 'api-ui-create-type').vm.$emit('update:value', 'b');
      await flushPromises();
      select(wrapper, 'api-ui-create-type').vm.$emit('update:value', 'c');
      await flushPromises();

      expect(wrapper.find('[data-testid="api-ui-schema-error"]').exists()).toStrictEqual(false);
    });

    it('should let the later of two quick type changes win when the first schema answers last', async() => {
      const first = deferred();
      const second: ApiSchema = {
        id:             'c',
        resourceFields: {
          z: {
            type: 'string', create: true, default: 'zed'
          }
        }
      };
      const { wrapper } = render({
        operation: 'create', target, schema: { id: 'a', resourceFields }, apiRoot: '/v3'
      }, (payload) => {
        if (payload.url === '/v3/schemas/b') {
          return first.promise;
        }

        return Promise.resolve(payload.url === '/v3/schemas/c' ? second : {});
      });

      await flushPromises();
      select(wrapper, 'api-ui-create-type').vm.$emit('update:value', 'b');
      await wrapper.vm.$nextTick();
      select(wrapper, 'api-ui-create-type').vm.$emit('update:value', 'c');
      await flushPromises();
      first.resolve({
        id:             'b',
        resourceFields: {
          y: {
            type: 'string', create: true, default: 'why'
          }
        }
      });
      await flushPromises();

      expect(select(wrapper, 'api-ui-create-type').props('value')).toStrictEqual('c');
      expect(editor(wrapper).props('fields')).toStrictEqual(second.resourceFields);
      expect(editor(wrapper).props('value')).toStrictEqual({ z: 'zed' });
    });

    it('should show no schema error from an earlier type that fails after a later choice', async() => {
      const first = deferred();
      const { wrapper } = render({
        operation: 'create', target, schema: { id: 'a', resourceFields }, apiRoot: '/v3'
      }, (payload) => (payload.url === '/v3/schemas/b' ? first.promise : Promise.resolve({ id: 'c', resourceFields })));

      await flushPromises();
      select(wrapper, 'api-ui-create-type').vm.$emit('update:value', 'b');
      await wrapper.vm.$nextTick();
      select(wrapper, 'api-ui-create-type').vm.$emit('update:value', 'c');
      await flushPromises();
      first.reject({ _status: 500, _statusText: 'Boom' });
      await flushPromises();

      expect(wrapper.find('[data-testid="api-ui-schema-error"]').exists()).toStrictEqual(false);
    });

    it('should show no seed error from an earlier type whose schemaDefinition fails after a later choice', async() => {
      const firstDefinition = deferred();
      const { wrapper } = render({
        operation: 'create',
        target:    {
          type:        'collection',
          createTypes: {
            a: '/v1/a', b: '/v1/b', c: '/v1/c'
          }
        },
        schema:  { id: 'a', attributes: { version: 'v1', kind: 'A' } },
        apiRoot: '/v1',
      }, (payload) => {
        if (payload.url === '/v1/schemaDefinitions/b') {
          return firstDefinition.promise;
        }

        return Promise.resolve(payload.url.startsWith('/v1/schemas/') ? { id: payload.url.split('/').pop(), attributes: { version: 'v1', kind: 'X' } } : {});
      });

      await flushPromises();
      select(wrapper, 'api-ui-create-type').vm.$emit('update:value', 'b');
      await flushPromises();
      select(wrapper, 'api-ui-create-type').vm.$emit('update:value', 'c');
      await flushPromises();
      firstDefinition.reject({ _status: 503, message: 'late' });
      await flushPromises();

      expect(wrapper.find('[data-testid="api-ui-seed-error"]').exists()).toStrictEqual(false);
    });

    it('should give the form no references once the type differs from the page schema', async() => {
      const schema: ApiSchema = { id: 'a', resourceFields };
      const { wrapper } = render({
        operation: 'create', target, schema, apiRoot: '/v3', references: { x: '/v3/things' }
      }, (payload) => Promise.resolve(payload.url === '/v3/schemas/b' ? { id: 'b', resourceFields } : {}));

      await flushPromises();

      expect(editor(wrapper).props('references')).toStrictEqual({ x: '/v3/things' });

      select(wrapper, 'api-ui-create-type').vm.$emit('update:value', 'b');
      await flushPromises();

      expect(editor(wrapper).props('references')).toStrictEqual({});
    });
  });

  describe('patch', () => {
    const target = { links: { patch: 'https://other.example/v1/configmaps/ns/x' } };

    it('should open on the editor in JSON only mode with an empty body and merge selected', () => {
      const { wrapper } = render({
        operation: 'patch', target, apiRoot: '/v1'
      });

      expect(editor(wrapper).props('jsonOnly')).toStrictEqual(true);
      expect(editor(wrapper).props('value')).toStrictEqual({});
      expect(select(wrapper, 'api-ui-patch-type').props('value')).toStrictEqual('application/merge-patch+json');
    });

    it('should offer the three patch types', () => {
      const { wrapper } = render({
        operation: 'patch', target, apiRoot: '/v1'
      });

      expect(select(wrapper, 'api-ui-patch-type').props('options')!.map((option: any) => option.value)).toStrictEqual([
        'application/merge-patch+json',
        'application/strategic-merge-patch+json',
        'application/json-patch+json',
      ]);
    });

    it.each([
      ['merge', 'application/merge-patch+json'],
      ['strategic merge', 'application/strategic-merge-patch+json'],
      ['JSON patch', 'application/json-patch+json'],
    ])('should patch the links.patch path with the body and the %s content type', async(_, type) => {
      const { wrapper, request } = render({
        operation: 'patch', target, apiRoot: '/v1'
      });

      select(wrapper, 'api-ui-patch-type').vm.$emit('update:value', type);
      await wrapper.vm.$nextTick();
      await edit(wrapper, { data: { a: 'b' } });
      await next(wrapper);

      expect(preview(wrapper).props('request')).toStrictEqual({
        method: 'PATCH', url: '/v1/configmaps/ns/x', headers: { 'Content-Type': type }, body: { data: { a: 'b' } }
      });

      await send(wrapper);

      expect(request).toHaveBeenCalledWith({
        url: '/v1/configmaps/ns/x', method: 'PATCH', headers: { 'Content-Type': type }, data: { data: { a: 'b' } }, redirectUnauthorized: false
      });
    });

    it('should keep the body when changing between merge and strategic merge', async() => {
      const { wrapper } = render({
        operation: 'patch', target, apiRoot: '/v1'
      });

      await edit(wrapper, { data: { a: 'b' } });
      select(wrapper, 'api-ui-patch-type').vm.$emit('update:value', 'application/strategic-merge-patch+json');
      await wrapper.vm.$nextTick();

      expect(editor(wrapper).props('value')).toStrictEqual({ data: { a: 'b' } });

      select(wrapper, 'api-ui-patch-type').vm.$emit('update:value', 'application/merge-patch+json');
      await wrapper.vm.$nextTick();

      expect(editor(wrapper).props('value')).toStrictEqual({ data: { a: 'b' } });
    });

    it('should start the body again as [] changing to JSON patch and {} changing from it', async() => {
      const { wrapper } = render({
        operation: 'patch', target, apiRoot: '/v1'
      });

      await edit(wrapper, { data: { a: 'b' } });
      select(wrapper, 'api-ui-patch-type').vm.$emit('update:value', 'application/json-patch+json');
      await wrapper.vm.$nextTick();

      expect(editor(wrapper).props('value')).toStrictEqual([]);

      await edit(wrapper, [{ op: 'add' }]);
      select(wrapper, 'api-ui-patch-type').vm.$emit('update:value', 'application/merge-patch+json');
      await wrapper.vm.$nextTick();

      expect(editor(wrapper).props('value')).toStrictEqual({});
    });

    it('should start the JSON editor again when the patch type changes to or from JSON patch', async() => {
      const { wrapper } = render({
        operation: 'patch', target, apiRoot: '/v1'
      });
      const initial = editor(wrapper).vm.$.uid;

      select(wrapper, 'api-ui-patch-type').vm.$emit('update:value', 'application/json-patch+json');
      await wrapper.vm.$nextTick();

      const json = editor(wrapper).vm.$.uid;

      expect(json).not.toStrictEqual(initial);

      select(wrapper, 'api-ui-patch-type').vm.$emit('update:value', 'application/merge-patch+json');
      await wrapper.vm.$nextTick();

      expect(editor(wrapper).vm.$.uid).not.toStrictEqual(json);
    });

    it('should keep the JSON editor between merge and strategic merge', async() => {
      const { wrapper } = render({
        operation: 'patch', target, apiRoot: '/v1'
      });
      const initial = editor(wrapper).vm.$.uid;

      select(wrapper, 'api-ui-patch-type').vm.$emit('update:value', 'application/strategic-merge-patch+json');
      await wrapper.vm.$nextTick();

      expect(editor(wrapper).vm.$.uid).toStrictEqual(initial);
    });

    it('should show a 415 as the response, with no fallback request', async() => {
      const error = {
        _status: 415, _statusText: 'Unsupported Media Type', _headers: JSON_HEADERS
      };
      const { wrapper, request } = render({
        operation: 'patch', target, apiRoot: '/v1'
      }, () => Promise.reject(error));

      select(wrapper, 'api-ui-patch-type').vm.$emit('update:value', 'application/strategic-merge-patch+json');
      await wrapper.vm.$nextTick();
      await next(wrapper);
      await send(wrapper);

      expect(responseView(wrapper).props('response').status).toStrictEqual(415);
      expect(request).toHaveBeenCalledTimes(1);
    });

    it.each(['create', 'edit', 'delete'])('should show no patch type select for %s', (operation) => {
      const { wrapper } = render({
        operation,
        target: {
          type: 'collection', createTypes: { a: '/v3/a' }, links: { update: '/v3/a/1', remove: '/v3/a/1' }
        },
        apiRoot: '/v3',
        schema:  { id: 'a', resourceFields: {} },
      });

      expect(wrapper.find('[data-testid="api-ui-patch-type"]').exists()).toStrictEqual(false);
    });
  });

  describe('action', () => {
    const resourceTarget = { type: 'cluster', actions: { rotate: `https://other.example/v3/clusters/c-1?action=rotate` } };
    const schema: ApiSchema = {
      id:                'cluster',
      resourceActions:   { rotate: { input: 'rotateInput' }, plain: {} },
      collectionActions: { sweep: { input: 'sweepInput' } },
    };
    const inputSchema: ApiSchema = {
      id:             'rotateInput',
      resourceFields: {
        days: { type: 'int', default: 3 }, label: { type: 'string', default: null }, flag: { type: 'boolean', default: false }
      },
    };
    const handler: Handler = (payload) => {
      if (payload.url === '/v3/schemas/rotateInput') {
        return Promise.resolve(inputSchema);
      }

      if (payload.url === '/v3/schemas/sweepInput') {
        return Promise.resolve({ id: 'sweepInput', resourceFields: { all: { type: 'boolean', default: true } } });
      }

      return Promise.resolve({});
    };

    it('should open on the editor with the input schema defaults, its fields and the input requested once', async() => {
      const { wrapper, request } = render({
        operation: 'action', action: 'rotate', target: resourceTarget, schema, apiRoot: '/v3'
      }, handler);

      await flushPromises();

      expect(editor(wrapper).exists()).toStrictEqual(true);
      expect(editor(wrapper).props('value')).toStrictEqual({ days: 3, flag: false });
      expect(editor(wrapper).props('fields')).toStrictEqual(inputSchema.resourceFields);
      expect(request.mock.calls.filter(([payload]) => payload.url === '/v3/schemas/rotateInput')).toHaveLength(1);
    });

    it('should show Loading and no editor while the input schema is fetched, then the editor', async() => {
      const input = deferred();
      const { wrapper } = render({
        operation: 'action', action: 'rotate', target: resourceTarget, schema, apiRoot: '/v3'
      }, () => input.promise);

      await wrapper.vm.$nextTick();

      expect(wrapper.find('.loading').exists()).toStrictEqual(true);
      expect(editor(wrapper).exists()).toStrictEqual(false);

      input.resolve(inputSchema);
      await flushPromises();

      expect(wrapper.find('.loading').exists()).toStrictEqual(false);
      expect(editor(wrapper).exists()).toStrictEqual(true);
    });

    it('should disable Preview request while the input schema is fetched', async() => {
      const input = deferred();
      const { wrapper } = render({
        operation: 'action', action: 'rotate', target: resourceTarget, schema, apiRoot: '/v3'
      }, () => input.promise);

      await wrapper.vm.$nextTick();

      expect(wrapper.find('[data-testid="api-ui-edit-next"]').attributes('disabled')).toBeDefined();
    });

    it('should take the input from collectionActions on a collection', async() => {
      const { wrapper } = render({
        operation: 'action', action: 'sweep', target: { type: 'collection', actions: { sweep: '/v3/clusters?action=sweep' } }, schema, apiRoot: '/v3'
      }, handler);

      await flushPromises();

      expect(editor(wrapper).props('value')).toStrictEqual({ all: true });
    });

    it('should show the schema error naming the input type, no fields and a {} body when its schema fails', async() => {
      const { wrapper } = render({
        operation: 'action', action: 'rotate', target: resourceTarget, schema, apiRoot: '/v3'
      // eslint-disable-next-line prefer-promise-reject-errors
      }, () => Promise.reject({ _status: 403, _statusText: 'Forbidden' }));

      await flushPromises();

      expect(wrapper.find('[data-testid="api-ui-schema-error"]').text()).toStrictEqual(`internalApiUi.editor.schemaError ${ JSON.stringify({ type: 'rotateInput', message: '403 Forbidden' }) }`);
      expect(editor(wrapper).props('fields')).toBeUndefined();
      expect(editor(wrapper).props('value')).toStrictEqual({});
    });

    it.each([
      ['an action with no input in the schema', 'plain'],
      ['an action not in the schema at all', 'unknown'],
    ])('should open on the preview, with no editor, for %s', (_, action) => {
      const { wrapper, request } = render({
        operation: 'action', action, target: { actions: { [action]: '/v3/clusters/c-1?action=x' } }, schema, apiRoot: '/v3'
      }, handler);

      expect(editor(wrapper).exists()).toStrictEqual(false);
      expect(preview(wrapper).exists()).toStrictEqual(true);
      expect(request).toHaveBeenCalledTimes(0);
    });

    it('should close from the preview Cancel of an action with no input', () => {
      const { wrapper } = render({
        operation: 'action', action: 'plain', target: { actions: { plain: '/v3/x?action=plain' } }, schema, apiRoot: '/v3'
      }, handler);

      preview(wrapper).vm.$emit('cancel');

      expect(closed(wrapper)).toStrictEqual([[false]]);
    });

    it('should go back to the preview from the response Edit of an action with no input', async() => {
      const { wrapper } = render({
        operation: 'action', action: 'plain', target: { actions: { plain: '/v3/x?action=plain' } }, schema, apiRoot: '/v3'
      }, handler);

      await send(wrapper);
      responseView(wrapper).vm.$emit('edit');
      await wrapper.vm.$nextTick();

      expect(preview(wrapper).exists()).toStrictEqual(true);
      expect(editor(wrapper).exists()).toStrictEqual(false);
    });

    it('should post to the action link as a path, keeping the action query, with the edited input', async() => {
      const { wrapper } = render({
        operation: 'action', action: 'rotate', target: resourceTarget, schema, apiRoot: '/v3'
      }, handler);

      await flushPromises();
      await edit(wrapper, { days: 9 });
      await next(wrapper);

      expect(preview(wrapper).props('request')).toStrictEqual({
        method: 'POST', url: '/v3/clusters/c-1?action=rotate', body: { days: 9 }
      });
    });

    it('should post an action with no input with no body', () => {
      const { wrapper } = render({
        operation: 'action', action: 'plain', target: { actions: { plain: 'https://other.example/v3/x?action=plain' } }, schema, apiRoot: '/v3'
      }, handler);

      const request = preview(wrapper).props('request');

      expect(request).toStrictEqual({
        method: 'POST', url: '/v3/x?action=plain', body: undefined
      });
      expect(Object.keys(request)).toContain('body');
    });

    it('should give the action form no references, though the page schema has some', async() => {
      const { wrapper } = render({
        operation: 'action', action: 'rotate', target: resourceTarget, schema, apiRoot: '/v3', references: { x: '/v3/things' }
      }, handler);

      await flushPromises();

      expect(editor(wrapper).props('references')).toStrictEqual({});
    });
  });

  describe('layout', () => {
    it('should not have a heading of its own', () => {
      const { wrapper } = render({ operation: 'delete', target: { links: { remove: '/v1/x' } } });

      expect(wrapper.find('h1, h2, h3, h4').exists()).toStrictEqual(false);
    });

    it('should pass the toolbar to the editor', () => {
      const toolbar = document.createElement('div');
      const { wrapper } = render({
        operation: 'edit', target: { links: {} }, apiRoot: '/v1', toolbar
      });

      expect(editor(wrapper).props('toolbar')).toBe(toolbar);
    });

    it('should not fill with the form view', async() => {
      const { wrapper } = render({
        operation: 'edit', target: {}, apiRoot: '/v3', schema: { id: 'a', resourceFields: { a: { type: 'string' } } }
      });

      await flushPromises();

      expect(wrapper.classes()).not.toContain('fill');
    });

    it('should fill with the JSON view', async() => {
      const { wrapper } = render({
        operation: 'edit', target: {}, apiRoot: '/v3', schema: { id: 'a', resourceFields: { a: { type: 'string' } } }
      });

      editor(wrapper).vm.$emit('update:view', 'json');
      await wrapper.vm.$nextTick();

      expect(wrapper.classes()).toContain('fill');

      editor(wrapper).vm.$emit('update:view', 'form');
      await wrapper.vm.$nextTick();

      expect(wrapper.classes()).not.toContain('fill');
    });

    it('should fill from the start for a schema with no resourceFields', async() => {
      const { wrapper } = render({
        operation: 'edit', target: {}, apiRoot: '/v1', schema: { id: 'configmap', resourceFields: null }
      });

      await flushPromises();

      expect(wrapper.classes()).toContain('fill');
    });

    it('should fill on the preview stage', async() => {
      const { wrapper } = render({
        operation: 'edit', target: { links: { update: '/v3/a' } }, apiRoot: '/v3', schema: { id: 'a', resourceFields: { a: { type: 'string' } } }
      });

      await next(wrapper);

      expect(wrapper.classes()).toContain('fill');
    });

    it('should fill on the first stage of a delete', () => {
      const { wrapper } = render({ operation: 'delete', target: { links: { remove: '/v1/x' } } });

      expect(wrapper.classes()).toContain('fill');
    });

    it('should fill on the first stage of an action with no input', () => {
      const { wrapper } = render({
        operation: 'action', action: 'plain', target: { actions: { plain: '/v3/x' } }, schema: { id: 'a' }, apiRoot: '/v3'
      });

      expect(wrapper.classes()).toContain('fill');
    });

    it('should not fill on the response', async() => {
      const { wrapper } = render({ operation: 'delete', target: { links: { remove: '/v1/x' } } });

      await send(wrapper);

      expect(wrapper.classes()).not.toContain('fill');
    });
  });

  describe('focus', () => {
    let host: HTMLElement;

    beforeEach(() => {
      host = document.createElement('div');
      document.body.appendChild(host);
    });

    afterEach(() => {
      host.remove();
    });

    it('should move into the editor, skipping a disabled button, on mount', async() => {
      const { wrapper } = render({
        operation: 'edit', target: {}, apiRoot: '/v3', schema: { id: 'a', resourceFields: { a: { type: 'string' } } }
      }, undefined, host);

      await flushPromises();

      expect(document.activeElement).toBe(wrapper.find('.editor-input').element);
    });

    it('should move to the first button of the preview for a delete on mount', async() => {
      const { wrapper } = render({ operation: 'delete', target: { links: { remove: '/v1/x' } } }, undefined, host);

      await flushPromises();

      expect(document.activeElement).toBe(wrapper.find('.p-cancel').element);
    });

    it('should move to the editor control once the seed is prepared, not before', async() => {
      const definition = deferred();
      const { wrapper } = render({
        operation: 'create', target: { type: 'collection', createTypes: { a: '/v1/a' } }, schema: { id: 'a', attributes: { version: 'v1', kind: 'A' } }, apiRoot: '/v1'
      }, () => definition.promise, host);

      await flushPromises();

      expect(wrapper.find('.editor-input').exists()).toStrictEqual(false);
      expect(document.activeElement).not.toBe(document.body.querySelector('.editor-input'));

      definition.resolve({ definitionType: 'D', definitions: { D: { resourceFields: {} } } });
      await flushPromises();

      expect(document.activeElement).toBe(wrapper.find('.editor-input').element);
    });

    it('should move on each stage change', async() => {
      const { wrapper } = render({
        operation: 'edit', target: { links: { update: '/v3/a' } }, apiRoot: '/v3', schema: { id: 'a', resourceFields: { a: { type: 'string' } } }
      }, undefined, host);

      await flushPromises();
      await next(wrapper);
      await flushPromises();

      expect(document.activeElement).toBe(wrapper.find('.p-cancel').element);

      await wrapper.find('.p-send').trigger('click');
      await flushPromises();

      expect(document.activeElement).toBe(wrapper.find('.r-close').element);

      responseView(wrapper).vm.$emit('edit');
      await flushPromises();

      expect(document.activeElement).toBe(wrapper.find('.editor-input').element);

      await next(wrapper);
      await flushPromises();
      preview(wrapper).vm.$emit('cancel');
      await flushPromises();

      expect(document.activeElement).toBe(wrapper.find('.editor-input').element);
    });
  });

  describe('closeWhenDone', () => {
    const target = { links: { remove: '/v1/configmaps/ns/x' } };

    it('should pass closeWhenDone to the response', async() => {
      const { wrapper } = render({
        operation: 'delete', target, closeWhenDone: true
      });

      await send(wrapper);

      expect(responseView(wrapper).props('closeWhenDone')).toStrictEqual(true);
    });

    it('should re-emit done from the response, with no close', async() => {
      const { wrapper } = render({
        operation: 'delete', target, closeWhenDone: true
      });

      await send(wrapper);
      responseView(wrapper).vm.$emit('done');
      await wrapper.vm.$nextTick();

      expect(wrapper.emitted('done')).toStrictEqual([[]]);
      expect(closed(wrapper)).toBeUndefined();
    });

    it('should still emit close(changed) and close(true) from the response without it', async() => {
      const { wrapper } = render({ operation: 'delete', target });

      await send(wrapper);
      responseView(wrapper).vm.$emit('close');
      responseView(wrapper).vm.$emit('reload');

      expect(responseView(wrapper).props('closeWhenDone')).toStrictEqual(false);
      expect(closed(wrapper)).toStrictEqual([[true], [true]]);
    });
  });
});
