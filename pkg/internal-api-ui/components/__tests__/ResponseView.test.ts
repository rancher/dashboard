import { mount } from '@vue/test-utils';
import { createStore } from 'vuex';
import ResponseView from '../ResponseView.vue';
import { ApiRequest, ApiResponse } from '../../types/api-request';

const t = (key: string, args?: Record<string, unknown>) => (args && Object.keys(args).length ? `${ key } ${ JSON.stringify(args) }` : key);

const store = createStore({ getters: { 'i18n/t': () => t } });

const BUTTON = {
  emits:    ['click'],
  template: '<button @click="$emit(\'click\')"><slot /></button>',
};
const JSON_VIEW = {
  props:    ['data', 'apiRoot'],
  emits:    ['navigate', 'open'],
  template: '<div class="json-view" />',
};

const GET: ApiRequest = { method: 'GET', url: '/v1/configmaps/ns/x' };

function render(request: ApiRequest, response: ApiResponse, props: Record<string, unknown> = {}) {
  return mount(ResponseView, {
    props: {
      request, response, currentUrl: '/v1/configmaps', ...props
    },
    global: {
      plugins: [store],
      mocks:   { t },
      stubs:   { RcButton: BUTTON, JsonView: JSON_VIEW },
    },
  });
}

const id = (testid: string) => `[data-testid="${ testid }"]`;

describe('component: ResponseView', () => {
  describe('status banner', () => {
    it.each([
      [200, 'success'],
      [204, 'success'],
      [399, 'success'],
      [400, 'error'],
      [404, 'error'],
      [500, 'error'],
    ])('should show %s in the %s colour', (status, color) => {
      const banner = render(GET, { status, statusText: 'Text' }).find(id('api-ui-response-status'));

      expect(banner.classes()).toContain(color);
      expect(banner.classes()).not.toContain(color === 'success' ? 'error' : 'success');
      expect(banner.text()).toStrictEqual(`internalApiUi.response.status ${ JSON.stringify({
        method: 'GET', status, statusText: 'Text'
      }) }`);
    });

    it('should show a transport message in the error colour with no headers or body', () => {
      const wrapper = render(GET, { message: 'Network down', headers: { a: 'b' } });
      const banner = wrapper.find(id('api-ui-response-status'));

      expect(banner.classes()).toContain('error');
      expect(banner.text()).toStrictEqual(`internalApiUi.error.transport ${ JSON.stringify({ message: 'Network down' }) }`);
      expect(wrapper.find(id('api-ui-response-headers')).exists()).toStrictEqual(false);
      expect(wrapper.findComponent(JSON_VIEW).exists()).toStrictEqual(false);
      expect(wrapper.text()).not.toContain('internalApiUi.response.noBody');
    });
  });

  describe('headers and body', () => {
    it('should list the headers one per line', () => {
      const wrapper = render(GET, { status: 200, headers: { 'content-type': 'application/json', 'x-b': '2' } });

      expect(wrapper.find(id('api-ui-response-headers')).text()).toStrictEqual('content-type: application/json\nx-b: 2');
    });

    it.each([
      ['/v3/users', '/v3'],
      ['/k8s/clusters/c-1/v1/pods', '/k8s/clusters/c-1/v1'],
    ])('should show a JSON body in JsonView with the request API root (%s)', (url, apiRoot) => {
      const body = { id: 'a' };
      const view = render({ method: 'GET', url }, { status: 200, body }).findComponent(JSON_VIEW);

      expect(view.props('data')).toStrictEqual(body);
      expect(view.props('apiRoot')).toStrictEqual(apiRoot);
    });

    it('should show a text body as text', () => {
      const wrapper = render(GET, { status: 200, body: 'hello' });

      expect(wrapper.find(id('api-ui-response-raw')).text()).toStrictEqual('hello');
      expect(wrapper.findComponent(JSON_VIEW).exists()).toStrictEqual(false);
    });

    it.each([
      ['undefined', undefined],
      ['an empty string', ''],
      ['null', null],
    ])('should say there is no body for %s', (_, body) => {
      const wrapper = render(GET, { status: 204, body });

      expect(wrapper.text()).toContain('internalApiUi.response.noBody');
      expect(wrapper.find(id('api-ui-response-raw')).exists()).toStrictEqual(false);
      expect(wrapper.findComponent(JSON_VIEW).exists()).toStrictEqual(false);
    });

    it('should re-emit navigate from the body JsonView', () => {
      const wrapper = render(GET, { status: 200, body: { id: 'a' } });

      wrapper.findComponent(JSON_VIEW).vm.$emit('navigate', '/v1/pods');

      expect(wrapper.emitted('navigate')).toStrictEqual([['/v1/pods']]);
    });

    it('should re-emit open from the body JsonView', () => {
      const wrapper = render(GET, { status: 200, body: { id: 'a' } });

      wrapper.findComponent(JSON_VIEW).vm.$emit('open', '/v1/nodes');

      expect(wrapper.emitted('open')).toStrictEqual([['/v1/nodes']]);
    });
  });

  describe('follow-on', () => {
    const DELETE: ApiRequest = { method: 'DELETE', url: '/v1/configmaps/ns/x' };
    const SELF = { links: { self: `${ window.location.origin }/v1/configmaps/ns/x` } };

    it.each([
      ['no status', GET, { message: 'down' }, {}, 'retry', undefined, 'retry'],
      ['a delete with a list, though the body has a self link', DELETE, { status: 200, body: SELF }, { listUrl: `${ window.location.origin }/v1/configmaps`, currentUrl: '/v1/configmaps/ns/x' }, 'list', '/v1/configmaps', 'navigate'],
      ['a Location header', GET, {
        status: 201, headers: { location: '/v1/configmaps/ns/new' }, body: SELF
      }, {}, 'followLocation', '/v1/configmaps/ns/new', 'navigate'],
      ['a body self link', GET, { status: 200, body: SELF }, {}, 'followSelf', '/v1/configmaps/ns/x', 'navigate'],
      ['a 404', GET, { status: 404, body: {} }, {}, 'editRetry', undefined, 'edit'],
      ['a failed delete', DELETE, { status: 500, body: {} }, { listUrl: '/v1/configmaps' }, 'editRetry', undefined, 'edit'],
      ['a plain success', GET, { status: 200, body: {} }, {}, 'reload', undefined, 'reload'],
    ])('should offer the %s rule', async(_, request, response, props, action, to, event) => {
      const wrapper = render(request, response, props);
      const button = wrapper.find(id(`api-ui-response-${ action }`));

      expect(button.exists()).toStrictEqual(true);
      expect(button.text()).toStrictEqual(`internalApiUi.response.followOn.${ action }`);

      await button.trigger('click');

      expect(wrapper.emitted(event)).toStrictEqual([to ? [to] : []]);
    });

    it('should go to the list for a successful delete even when a Location header is there', () => {
      const wrapper = render({ method: 'DELETE', url: '/v1/configmaps/ns/x' }, { status: 200, headers: { location: '/v1/other' } }, { listUrl: '/v1/configmaps' });

      expect(wrapper.find(id('api-ui-response-list')).exists()).toStrictEqual(true);
    });

    it('should fall through from an unfollowable Location to the self link', () => {
      const wrapper = render(GET, {
        status: 200, headers: { location: 'https://other.example/v1/pods' }, body: SELF
      });

      expect(wrapper.find(id('api-ui-response-followSelf')).exists()).toStrictEqual(true);
    });

    it('should fall through from a Location outside the API roots to the self link', () => {
      const wrapper = render(GET, {
        status: 200, headers: { location: '/apis/x' }, body: SELF
      });

      expect(wrapper.find(id('api-ui-response-followSelf')).exists()).toStrictEqual(true);
    });

    it('should fall through from an unfollowable self link to Reload on success', () => {
      const wrapper = render(GET, { status: 200, body: { links: { self: `${ window.location.origin }/apis/x` } } });

      expect(wrapper.find(id('api-ui-response-reload')).exists()).toStrictEqual(true);
    });

    it('should fall through from an unfollowable self link to Edit & Retry on failure', () => {
      const wrapper = render(GET, { status: 422, body: { links: { self: `${ window.location.origin }/apis/x` } } });

      expect(wrapper.find(id('api-ui-response-editRetry')).exists()).toStrictEqual(true);
    });

    it('should fall through from an unfollowable list to the next rule after a delete', () => {
      const wrapper = render(DELETE, { status: 200, body: {} }, { listUrl: 'https://other.example/v1/configmaps' });

      expect(wrapper.find(id('api-ui-response-reload')).exists()).toStrictEqual(true);
    });

    it('should accept the origin of the body self link for the Location', () => {
      const wrapper = render(GET, {
        status: 200, headers: { location: 'https://proxy.example/v1/configmaps/ns/y' }, body: { links: { self: 'https://proxy.example/v1/configmaps/ns/x' } }
      });

      expect(wrapper.find(id('api-ui-response-followLocation')).exists()).toStrictEqual(true);
    });

    it.each([
      ['a self link', { status: 200, body: SELF }, '/v1/configmaps/ns/x'],
      ['a Location', { status: 200, headers: { location: '/v1/configmaps/ns/x' } }, '/v1/configmaps/ns/x'],
    ])('should emit reload, not navigate, for %s to the url already shown', async(_, response, currentUrl) => {
      const wrapper = render(GET, response, { currentUrl });

      await wrapper.find('.actions button:last-child').trigger('click');

      expect(wrapper.emitted('reload')).toStrictEqual([[]]);
      expect(wrapper.emitted('navigate')).toBeUndefined();
    });
  });

  describe('back button', () => {
    it('should emit close', async() => {
      const wrapper = render(GET, { status: 200, body: {} });

      await wrapper.find(id('api-ui-response-close')).trigger('click');

      expect(wrapper.emitted('close')).toStrictEqual([[]]);
    });

    it('should read "Back to {title}" with a title', () => {
      const wrapper = render(GET, { status: 200, body: {} }, { title: 'Pod x' });

      expect(wrapper.find(id('api-ui-response-close')).text()).toStrictEqual(`internalApiUi.response.backTo ${ JSON.stringify({ title: 'Pod x' }) }`);
    });

    it('should read "Back" without a title', () => {
      const wrapper = render(GET, { status: 200, body: {} });

      expect(wrapper.find(id('api-ui-response-close')).text()).toStrictEqual('internalApiUi.response.back');
    });

    it('should be hidden after a successful delete with a list url', () => {
      const wrapper = render({ method: 'DELETE', url: '/v1/configmaps/ns/x' }, { status: 200, body: {} }, { listUrl: '/v1/configmaps' });

      expect(wrapper.find(id('api-ui-response-close')).exists()).toStrictEqual(false);
    });

    it.each([
      ['a failed delete', 'DELETE', 500, '/v1/configmaps'],
      ['a delete with no list', 'DELETE', 200, undefined],
      ['a GET', 'GET', 200, '/v1/configmaps'],
      ['a POST', 'POST', 201, '/v1/configmaps'],
      ['a PUT', 'PUT', 200, '/v1/configmaps'],
      ['a PATCH', 'PATCH', 200, '/v1/configmaps'],
    ])('should be shown after %s', (_, method, status, listUrl) => {
      const wrapper = render({ method: method as ApiRequest['method'], url: '/v1/configmaps/ns/x' }, { status, body: {} }, { listUrl });

      expect(wrapper.find(id('api-ui-response-close')).exists()).toStrictEqual(true);
    });
  });

  describe('closeWhenDone', () => {
    const DELETE: ApiRequest = { method: 'DELETE', url: '/v1/configmaps/ns/x' };

    it.each([
      ['a GET with a self link', GET, { status: 200, body: { links: { self: '/v1/configmaps/ns/x' } } }, {}],
      ['a 399', GET, { status: 399, body: {} }, {}],
      ['a delete with a list url', DELETE, { status: 200, body: {} }, { listUrl: '/v1/configmaps' }],
    ])('should offer only Done after %s', (_, request, response, props) => {
      const wrapper = render(request, response, { closeWhenDone: true, ...props });
      const done = wrapper.find(id('api-ui-response-done'));

      expect(done.exists()).toStrictEqual(true);
      expect(done.text()).toStrictEqual('generic.close');
      expect(wrapper.find(id('api-ui-response-close')).exists()).toStrictEqual(false);
      expect(wrapper.find(id('api-ui-response-list')).exists()).toStrictEqual(false);
      expect(wrapper.find(id('api-ui-response-followSelf')).exists()).toStrictEqual(false);
      expect(wrapper.find(id('api-ui-response-reload')).exists()).toStrictEqual(false);
    });

    it('should emit done and nothing else when Done is clicked', async() => {
      const wrapper = render(GET, { status: 200, body: {} }, { closeWhenDone: true });

      await wrapper.find(id('api-ui-response-done')).trigger('click');

      expect(wrapper.emitted('done')).toStrictEqual([[]]);
      expect(wrapper.emitted('close')).toBeUndefined();
      expect(wrapper.emitted('reload')).toBeUndefined();
      expect(wrapper.emitted('navigate')).toBeUndefined();
    });

    it.each([
      ['a 400', { status: 400, body: {} }, 'editRetry'],
      ['a 500', { status: 500, body: {} }, 'editRetry'],
      ['no status', { message: 'Network down' }, 'retry'],
    ])('should keep Back and the follow-on, with no Done, after %s', (_, response, followOn) => {
      const wrapper = render(GET, response, { closeWhenDone: true });

      expect(wrapper.find(id('api-ui-response-done')).exists()).toStrictEqual(false);
      expect(wrapper.find(id('api-ui-response-close')).exists()).toStrictEqual(true);
      expect(wrapper.find(id(`api-ui-response-${ followOn }`)).exists()).toStrictEqual(true);
    });

    it('should not emit done from a failed response\'s buttons', async() => {
      const wrapper = render(GET, { status: 500, body: {} }, { closeWhenDone: true });

      await wrapper.find(id('api-ui-response-editRetry')).trigger('click');
      await wrapper.find(id('api-ui-response-close')).trigger('click');

      expect(wrapper.emitted('done')).toBeUndefined();
    });
  });
});
