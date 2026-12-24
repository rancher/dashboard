import { mount, VueWrapper } from '@vue/test-utils';
import { createStore } from 'vuex';
import ApiSlideIn from '../ApiSlideIn.vue';
import ApiUi from '../ApiUi.vue';
import { GLOBAL_PATH } from '../../routing';
import { HISTORY_LIMIT } from '../../composables/useApiHistory';

const t = (key: string, args?: Record<string, unknown>) => (args && Object.keys(args).length ? `${ key } ${ JSON.stringify(args) }` : key);

const resolve = jest.fn();

jest.mock('vue-router', () => ({ useRouter: () => ({ resolve }) }));

const STUBS = {
  RcDrawer: {
    emits:    ['close'],
    template: '<div class="drawer"><button class="drawer-close" @click="$emit(\'close\')" /><slot name="header" /><slot /></div>',
  },
  RcDrawerHeader: {
    props:    ['title'],
    template: '<h2 class="drawer-title">{{ title }}</h2>',
  },
  ApiUi: {
    props: {
      url: String, panel: Boolean, canGoBack: Boolean, canGoForward: Boolean, history: Array, at: Number
    },
    emits:    ['navigate', 'replace', 'back', 'forward', 'goTo', 'open', 'title', 'done'],
    template: '<div class="api-ui" />',
  },
};

function render(url = '/v1/pods/ns/x') {
  const store = createStore({ getters: { 'i18n/t': () => t } });

  return mount(ApiSlideIn, {
    props:  { url },
    global: { plugins: [store], stubs: STUBS },
  });
}

const apiUi = (wrapper: VueWrapper<any>) => wrapper.findComponent(ApiUi);

describe('component: ApiSlideIn', () => {
  beforeEach(() => {
    resolve.mockReset();
  });

  it('should give ApiUi the url, panel mode, no history to go through and a history of the url', () => {
    const view = apiUi(render('/v1/pods/ns/x'));

    expect(view.props('url')).toStrictEqual('/v1/pods/ns/x');
    expect(view.props('panel')).toStrictEqual(true);
    expect(view.props('canGoBack')).toStrictEqual(false);
    expect(view.props('canGoForward')).toStrictEqual(false);
    expect(view.props('history')).toStrictEqual(['/v1/pods/ns/x']);
    expect(view.props('at')).toStrictEqual(0);
  });

  describe('history', () => {
    it('should append a navigated url after the current one and show it', async() => {
      const wrapper = render('/v1/a');

      apiUi(wrapper).vm.$emit('navigate', '/v1/b');
      await wrapper.vm.$nextTick();

      expect(apiUi(wrapper).props('history')).toStrictEqual(['/v1/a', '/v1/b']);
      expect(apiUi(wrapper).props('at')).toStrictEqual(1);
      expect(apiUi(wrapper).props('url')).toStrictEqual('/v1/b');
      expect(apiUi(wrapper).props('canGoBack')).toStrictEqual(true);
      expect(apiUi(wrapper).props('canGoForward')).toStrictEqual(false);
    });

    it('should drop the forward entries on a navigate after going back', async() => {
      const wrapper = render('/v1/a');

      apiUi(wrapper).vm.$emit('navigate', '/v1/b');
      apiUi(wrapper).vm.$emit('navigate', '/v1/c');
      await wrapper.vm.$nextTick();
      apiUi(wrapper).vm.$emit('back');
      await wrapper.vm.$nextTick();
      apiUi(wrapper).vm.$emit('navigate', '/v1/d');
      await wrapper.vm.$nextTick();

      expect(apiUi(wrapper).props('history')).toStrictEqual(['/v1/a', '/v1/b', '/v1/d']);
      expect(apiUi(wrapper).props('at')).toStrictEqual(2);
    });

    it('should add nothing for the url it shows as it is, as a tab does', async() => {
      const wrapper = render('/v1/a');

      apiUi(wrapper).vm.$emit('replace', '/v1/a?exclude=x');
      await wrapper.vm.$nextTick();
      apiUi(wrapper).vm.$emit('navigate', '/v1/a?exclude=x');
      await wrapper.vm.$nextTick();

      expect(apiUi(wrapper).props('history')).toStrictEqual(['/v1/a?exclude=x']);
      expect(apiUi(wrapper).props('url')).toStrictEqual('/v1/a?exclude=x');
      expect(apiUi(wrapper).props('canGoBack')).toStrictEqual(false);
    });

    it('should show the url as it was asked for in the same entry, adding none', async() => {
      const wrapper = render('/v1/a');

      apiUi(wrapper).vm.$emit('replace', '/v1/a?exclude=x');
      await wrapper.vm.$nextTick();
      apiUi(wrapper).vm.$emit('navigate', '/v1/a');
      await wrapper.vm.$nextTick();

      expect(apiUi(wrapper).props('history')).toStrictEqual(['/v1/a']);
      expect(apiUi(wrapper).props('at')).toStrictEqual(0);
      expect(apiUi(wrapper).props('url')).toStrictEqual('/v1/a');
      expect(apiUi(wrapper).props('canGoBack')).toStrictEqual(false);
    });

    it('should keep the last HISTORY_LIMIT entries', async() => {
      const wrapper = render('/v1/0');

      for (let i = 1; i <= HISTORY_LIMIT + 5; i++) {
        apiUi(wrapper).vm.$emit('navigate', `/v1/${ i }`);
      }
      await wrapper.vm.$nextTick();

      const history = apiUi(wrapper).props('history') as string[];

      expect(history).toHaveLength(HISTORY_LIMIT);
      expect(history[0]).toStrictEqual('/v1/6');
      expect(history[HISTORY_LIMIT - 1]).toStrictEqual(`/v1/${ HISTORY_LIMIT + 5 }`);
      expect(apiUi(wrapper).props('at')).toStrictEqual(HISTORY_LIMIT - 1);
    });

    it('should overwrite the current entry on replace', async() => {
      const wrapper = render('/v1/a');

      apiUi(wrapper).vm.$emit('navigate', '/v1/b');
      await wrapper.vm.$nextTick();
      apiUi(wrapper).vm.$emit('replace', '/v1/b?pagesize=10');
      await wrapper.vm.$nextTick();

      expect(apiUi(wrapper).props('history')).toStrictEqual(['/v1/a', '/v1/b?pagesize=10']);
      expect(apiUi(wrapper).props('at')).toStrictEqual(1);
      expect(apiUi(wrapper).props('url')).toStrictEqual('/v1/b?pagesize=10');
    });

    it('should move back and forward and follow them in the can-go props', async() => {
      const wrapper = render('/v1/a');

      apiUi(wrapper).vm.$emit('navigate', '/v1/b');
      await wrapper.vm.$nextTick();
      apiUi(wrapper).vm.$emit('back');
      await wrapper.vm.$nextTick();

      expect(apiUi(wrapper).props('at')).toStrictEqual(0);
      expect(apiUi(wrapper).props('url')).toStrictEqual('/v1/a');
      expect(apiUi(wrapper).props('canGoBack')).toStrictEqual(false);
      expect(apiUi(wrapper).props('canGoForward')).toStrictEqual(true);

      apiUi(wrapper).vm.$emit('forward');
      await wrapper.vm.$nextTick();

      expect(apiUi(wrapper).props('at')).toStrictEqual(1);
      expect(apiUi(wrapper).props('url')).toStrictEqual('/v1/b');
      expect(apiUi(wrapper).props('canGoBack')).toStrictEqual(true);
      expect(apiUi(wrapper).props('canGoForward')).toStrictEqual(false);
    });

    it('should go to an index and keep the history', async() => {
      const wrapper = render('/v1/a');

      apiUi(wrapper).vm.$emit('navigate', '/v1/b');
      apiUi(wrapper).vm.$emit('navigate', '/v1/c');
      await wrapper.vm.$nextTick();
      apiUi(wrapper).vm.$emit('goTo', 1);
      await wrapper.vm.$nextTick();

      expect(apiUi(wrapper).props('at')).toStrictEqual(1);
      expect(apiUi(wrapper).props('url')).toStrictEqual('/v1/b');
      expect(apiUi(wrapper).props('history')).toStrictEqual(['/v1/a', '/v1/b', '/v1/c']);
    });
  });

  describe('header', () => {
    // No translation in the mock store: the raw lookup wraps the key in %
    it('should be the resource action label before ApiUi gives a title', () => {
      expect(render().find('.drawer-title').text()).toStrictEqual('%internalApiUi.resourceAction%');
    });

    it('should be the title ApiUi emits', async() => {
      const wrapper = render();

      apiUi(wrapper).vm.$emit('title', 'Pod x in ns');
      await wrapper.vm.$nextTick();

      expect(wrapper.find('.drawer-title').text()).toStrictEqual('Pod x in ns');
    });
  });

  describe('closing', () => {
    it('should emit close when ApiUi is done', async() => {
      const wrapper = render();

      apiUi(wrapper).vm.$emit('done');

      expect(wrapper.emitted('close')).toStrictEqual([[]]);
    });

    it('should emit close when the drawer closes', async() => {
      const wrapper = render();

      await wrapper.find('.drawer-close').trigger('click');

      expect(wrapper.emitted('close')).toStrictEqual([[]]);
    });
  });

  it('should open the API page for a url in a new browser tab', () => {
    const open = jest.spyOn(window, 'open').mockImplementation(() => null);

    resolve.mockReturnValue({ href: '/internal-api-global?api=%2Fv1%2Fpods' });

    const wrapper = render();

    apiUi(wrapper).vm.$emit('open', '/v1/pods');

    expect(resolve).toHaveBeenCalledWith({ path: GLOBAL_PATH, query: { api: '/v1/pods' } });
    expect(open).toHaveBeenCalledWith('/internal-api-global?api=%2Fv1%2Fpods', '_blank');

    open.mockRestore();
  });
});
