import { mount, RouterLinkStub } from '@vue/test-utils';
import { createStore } from 'vuex';
import ButtonGroup from '@shell/components/ButtonGroup.vue';
import RequestPreview from '../RequestPreview.vue';
import { ApiRequest } from '../../types/api-request';

const HINT = 'Export {accessKey} and {secretKey}. <accountLink>Account & API Keys</accountLink> <createKeyLink>Create an API key</createKeyLink>';

const store = createStore({
  getters: {
    'i18n/t': () => (key: string, args: Record<string, string> = {}) => {
      const text = key === 'internalApiUi.request.curlKeyHint' ? HINT : key;

      return text.replace(/\{(\w+)\}/g, (_, name) => args[name]);
    },
  },
});

const BUTTON = {
  props:    ['disabled'],
  emits:    ['click'],
  template: '<button :disabled="disabled" @click="$emit(\'click\')"><slot name="before" /><slot /></button>',
};
const BUTTON_GROUP = {
  props:    ['value', 'options'],
  emits:    ['update:value'],
  template: '<div />',
};
const COPY = {
  props:    ['text'],
  template: '<button class="copy" />',
};

function render(request: ApiRequest, props: Record<string, unknown> = {}) {
  return mount(RequestPreview, {
    props:  { request, ...props },
    global: {
      plugins: [store],
      stubs:   {
        RcButton:        BUTTON,
        ButtonGroup:     BUTTON_GROUP,
        CopyToClipboard: COPY,
        RouterLink:      RouterLinkStub,
      },
    },
  });
}

const text = (wrapper: ReturnType<typeof render>) => wrapper.find('[data-testid="api-ui-request-text"]').text();

async function pickCurl(wrapper: ReturnType<typeof render>) {
  wrapper.findComponent<typeof ButtonGroup>('[data-testid="api-ui-request-format"]').vm.$emit('update:value', 'curl');
  await wrapper.vm.$nextTick();
}

describe('component: RequestPreview', () => {
  const { host, origin } = window.location;

  describe('http text', () => {
    it('should show a GET as a request line, Host and Accept only', () => {
      const wrapper = render({ method: 'GET', url: '/v1/configmaps' });

      expect(text(wrapper)).toStrictEqual(`GET /v1/configmaps HTTP/1.1\nHost: ${ host }\nAccept: application/json`);
    });

    it('should show a POST with its Content-Type, a blank line and the pretty JSON body', () => {
      const wrapper = render({
        method: 'POST', url: '/v3/users', body: { name: 'a' }
      });

      expect(text(wrapper)).toStrictEqual(`POST /v3/users HTTP/1.1\nHost: ${ host }\nAccept: application/json\nContent-Type: application/json\n\n{\n  "name": "a"\n}`);
    });

    it('should show a DELETE with no Content-Type and no body', () => {
      const wrapper = render({ method: 'DELETE', url: '/v1/configmaps/ns/x' });

      expect(text(wrapper)).toStrictEqual(`DELETE /v1/configmaps/ns/x HTTP/1.1\nHost: ${ host }\nAccept: application/json`);
    });

    it('should let the request own headers override the defaults', () => {
      const wrapper = render({
        method: 'PATCH', url: '/v1/configmaps/ns/x', headers: { 'Content-Type': 'application/merge-patch+json' }, body: {}
      });

      expect(text(wrapper)).toStrictEqual(`PATCH /v1/configmaps/ns/x HTTP/1.1\nHost: ${ host }\nAccept: application/json\nContent-Type: application/merge-patch+json\n\n{}`);
    });
  });

  describe('curl text', () => {
    const POST: ApiRequest = {
      method: 'POST', url: '/v3/users', body: { name: 'a', n: [1] }
    };

    it('should start with the key variables as the user', async() => {
      const wrapper = render(POST);

      await pickCurl(wrapper);

      expect(text(wrapper).split(' \\\n  ')[0]).toStrictEqual('curl -u "$CATTLE_ACCESS_KEY:$CATTLE_SECRET_KEY"');
    });

    it('should give the method with -X', async() => {
      const wrapper = render(POST);

      await pickCurl(wrapper);

      expect(text(wrapper).split(' \\\n  ')).toContain('-X POST');
    });

    it('should give one -H per header', async() => {
      const wrapper = render(POST);

      await pickCurl(wrapper);

      const parts = text(wrapper).split(' \\\n  ');

      expect(parts).toContain(`-H 'Accept: application/json'`);
      expect(parts).toContain(`-H 'Content-Type: application/json'`);
    });

    it('should give the compact JSON body with -d', async() => {
      const wrapper = render(POST);

      await pickCurl(wrapper);

      expect(text(wrapper).split(' \\\n  ')).toContain(`-d '{"name":"a","n":[1]}'`);
    });

    it('should end with the absolute url', async() => {
      const wrapper = render(POST);

      await pickCurl(wrapper);

      expect(text(wrapper).split(' \\\n  ').slice(-1)).toStrictEqual([`'${ origin }/v3/users'`]);
    });

    it('should have no -d for a request without a body', async() => {
      const wrapper = render({ method: 'GET', url: '/v1/pods' });

      await pickCurl(wrapper);

      expect(text(wrapper)).not.toContain('-d ');
    });

    it('should escape a single quote in the body as \'\\\'\'', async() => {
      const wrapper = render({
        method: 'POST', url: '/v3/users', body: { name: `it's` }
      });

      await pickCurl(wrapper);

      expect(text(wrapper)).toContain(`-d '{"name":"it'\\''s"}'`);
    });

    it('should escape a single quote in a header as \'\\\'\'', async() => {
      const wrapper = render({
        method: 'GET', url: '/v1/pods', headers: { 'X-Note': `it's` }
      });

      await pickCurl(wrapper);

      expect(text(wrapper)).toContain(`-H 'X-Note: it'\\''s'`);
    });
  });

  describe('format switch and copy', () => {
    it('should show HTTP by default and cURL when picked', async() => {
      const wrapper = render({ method: 'GET', url: '/v1/pods' });

      expect(text(wrapper)).toMatch(/^GET \/v1\/pods HTTP\/1\.1/);
      expect(wrapper.findComponent<typeof ButtonGroup>('[data-testid="api-ui-request-format"]').props('value')).toStrictEqual('http');

      await pickCurl(wrapper);

      expect(text(wrapper)).toMatch(/^curl /);
    });

    it.each([
      ['http', 'GET /v1/pods HTTP/1.1'],
      ['curl', 'curl -u'],
    ])('should copy the %s text shown', async(format, start) => {
      const wrapper = render({ method: 'GET', url: '/v1/pods' });

      if (format === 'curl') {
        await pickCurl(wrapper);
      }

      const copied = wrapper.findComponent(COPY).props('text');

      expect(copied).toStrictEqual(text(wrapper));
      expect(copied.startsWith(start)).toStrictEqual(true);
    });
  });

  describe('key hint', () => {
    it('should not show for HTTP', () => {
      const wrapper = render({ method: 'GET', url: '/v1/pods' });

      expect(wrapper.find('[data-testid="api-ui-request-key-hint"]').exists()).toStrictEqual(false);
    });

    it('should show for cURL, naming both variables', async() => {
      const wrapper = render({ method: 'GET', url: '/v1/pods' });

      await pickCurl(wrapper);

      const hint = wrapper.find('[data-testid="api-ui-request-key-hint"]');

      expect(hint.text()).toContain('$CATTLE_ACCESS_KEY');
      expect(hint.text()).toContain('$CATTLE_SECRET_KEY');
    });

    it('should show before the command', async() => {
      const wrapper = render({ method: 'GET', url: '/v1/pods' });

      await pickCurl(wrapper);

      const hint = wrapper.find('[data-testid="api-ui-request-key-hint"]');
      const command = wrapper.find('.preview');

      expect(hint.element.compareDocumentPosition(command.element) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('should link to Account & API Keys and Create an API key', async() => {
      const wrapper = render({ method: 'GET', url: '/v1/pods' });

      await pickCurl(wrapper);

      const links = wrapper.findAllComponents(RouterLinkStub);

      expect(links.map((link) => link.props('to'))).toStrictEqual([{ name: 'account' }, { name: 'account-create-key' }]);
      expect(links.map((link) => link.text())).toStrictEqual(['Account & API Keys', 'Create an API key']);
    });
  });

  describe('buttons', () => {
    it('should emit send when Send is clicked', async() => {
      const wrapper = render({ method: 'GET', url: '/v1/pods' });

      await wrapper.find('[data-testid="api-ui-request-send"]').trigger('click');

      expect(wrapper.emitted('send')).toStrictEqual([[]]);
      expect(wrapper.emitted('cancel')).toBeUndefined();
    });

    it('should emit cancel when Cancel is clicked', async() => {
      const wrapper = render({ method: 'GET', url: '/v1/pods' });

      await wrapper.find('[data-testid="api-ui-request-cancel"]').trigger('click');

      expect(wrapper.emitted('cancel')).toStrictEqual([[]]);
      expect(wrapper.emitted('send')).toBeUndefined();
    });

    it('should enable both buttons with no spinner when not sending', () => {
      const wrapper = render({ method: 'GET', url: '/v1/pods' });

      expect(wrapper.find('[data-testid="api-ui-request-send"]').attributes('disabled')).toBeUndefined();
      expect(wrapper.find('[data-testid="api-ui-request-cancel"]').attributes('disabled')).toBeUndefined();
      expect(wrapper.find('.icon-spinner').exists()).toStrictEqual(false);
    });

    it('should disable Send while sending', () => {
      const wrapper = render({ method: 'GET', url: '/v1/pods' }, { sending: true });

      expect(wrapper.find('[data-testid="api-ui-request-send"]').attributes('disabled')).toBeDefined();
    });

    it('should disable Cancel while sending', () => {
      const wrapper = render({ method: 'GET', url: '/v1/pods' }, { sending: true });

      expect(wrapper.find('[data-testid="api-ui-request-cancel"]').attributes('disabled')).toBeDefined();
    });

    it('should spin on Send, not Cancel, while sending', () => {
      const wrapper = render({ method: 'GET', url: '/v1/pods' }, { sending: true });

      expect(wrapper.find('[data-testid="api-ui-request-send"] .icon-spinner').exists()).toStrictEqual(true);
      expect(wrapper.find('[data-testid="api-ui-request-cancel"] .icon-spinner').exists()).toStrictEqual(false);
    });
  });
});
