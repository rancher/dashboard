import { mount, VueWrapper } from '@vue/test-utils';
import { nextTick } from 'vue';
import { createStore } from 'vuex';
import { createRouter, createMemoryHistory, Router } from 'vue-router';
import ApiTabs from '../ApiTabs.vue';
import { TABS_STORAGE_KEY } from '../../composables/useApiTabs';
import { GLOBAL_PATH, GLOBAL_ROUTE_NAME } from '../../routing';

const store = createStore({ getters: { 'i18n/t': () => (key: string) => `%${ key }%` } });

const STUB_VIEW = { template: '<div />' };
const ApiUiStub = {
  name:     'ApiUiStub',
  props:    ['url', 'canGoBack', 'canGoForward'],
  emits:    ['navigate', 'back', 'forward', 'replace', 'open', 'title'],
  template: '<div class="api-ui-stub" />',
};
const RcButton = { template: '<button><slot /></button>' };

const tab = (id: string, url: string) => ({
  id, history: [url], at: 0
});

let wrapper: VueWrapper<any>;
let router: Router;
let replace: jest.SpyInstance;
let push: jest.SpyInstance;

/**
 * @param api the page's `api` query param, a repeated one as an array
 * @param tabs the tabs in `sessionStorage`, the first active
 */
async function mountTabs(api?: string | string[], tabs: ReturnType<typeof tab>[] = [tab('a', '/v1/a')]) {
  sessionStorage.setItem(TABS_STORAGE_KEY, JSON.stringify({ tabs, active: tabs[0].id }));

  router = createRouter({
    history: createMemoryHistory(),
    routes:  [
      { path: '/', component: STUB_VIEW },
      {
        path: GLOBAL_PATH, name: GLOBAL_ROUTE_NAME, component: STUB_VIEW
      },
    ],
  });
  await router.push({ path: GLOBAL_PATH, query: api ? { api } : {} });
  await router.isReady();

  replace = jest.spyOn(router, 'replace');
  push = jest.spyOn(router, 'push');

  wrapper = mount(ApiTabs, {
    attachTo: document.body,
    global:   {
      plugins: [store, router],
      provide: { $shell: { modal: { open: jest.fn() } } },
      stubs:   { ApiUi: ApiUiStub, RcButton },
    },
  });
  await nextTick();
}

const tabButtons = () => wrapper.findAll('[data-testid="api-ui-tab"]');
const closeButtons = () => wrapper.findAll('[data-testid="api-ui-tab-close"]');
const apiUi = () => wrapper.findComponent({ name: 'ApiUiStub' });
const storedTabs = () => JSON.parse(sessionStorage.getItem(TABS_STORAGE_KEY) as string);

describe('component: ApiTabs', () => {
  beforeEach(() => {
    sessionStorage.clear();
    // jsdom has no layout, and the strip scrolls the tab it focuses into view
    Element.prototype.scrollIntoView = jest.fn();
  });

  afterEach(() => {
    wrapper.unmount();
    jest.restoreAllMocks();
  });

  describe('the page\'s api query', () => {
    it('should keep the stored active tab and add none when there is no api query', async() => {
      await mountTabs(undefined, [tab('a', '/v1/a'), tab('b', '/v1/b')]);

      expect(tabButtons()).toHaveLength(2);
      expect(apiUi().props('url')).toStrictEqual('/v1/a');
    });

    it('should do nothing when it equals the active tab\'s url, as on a reload', async() => {
      await mountTabs('/v1/a');

      expect(tabButtons()).toHaveLength(1);
      expect(replace).not.toHaveBeenCalled();
    });

    it('should open an active tab for a different url', async() => {
      await mountTabs('/v3/clusters');

      expect(tabButtons()).toHaveLength(2);
      expect(apiUi().props('url')).toStrictEqual('/v3/clusters');
      expect(tabButtons()[1].attributes('aria-selected')).toStrictEqual('true');
    });

    it('should open a tab for a url that is only in a background tab', async() => {
      await mountTabs('/v1/b', [tab('a', '/v1/a'), tab('b', '/v1/b')]);

      expect(tabButtons()).toHaveLength(3);
      expect(apiUi().props('url')).toStrictEqual('/v1/b');
    });

    it('should use the first of a repeated api query', async() => {
      await mountTabs(['/v1/x', '/v1/y']);

      expect(tabButtons()).toHaveLength(2);
      expect(apiUi().props('url')).toStrictEqual('/v1/x');
    });

    it.each([
      ['/foo'],
      ['/v1/subscribe'],
      ['/apis'],
    ])('should add no tab for %s and put the active tab\'s url back', async(api) => {
      await mountTabs(api);

      expect(tabButtons()).toHaveLength(1);
      expect(apiUi().props('url')).toStrictEqual('/v1/a');
      expect(replace).toHaveBeenCalledWith({ query: { api: '/v1/a' } });
    });

    it('should put the active tab\'s url back when a refused url arrives later', async() => {
      await mountTabs('/v1/a');

      await router.push({ path: GLOBAL_PATH, query: { api: '/foo' } });
      await nextTick();

      expect(tabButtons()).toHaveLength(1);
      expect(replace).toHaveBeenCalledWith({ query: { api: '/v1/a' } });
    });

    it('should open an active tab when a new url arrives later', async() => {
      await mountTabs('/v1/a');

      await router.push({ path: GLOBAL_PATH, query: { api: '/v3/users' } });
      await nextTick();

      expect(tabButtons()).toHaveLength(2);
      expect(apiUi().props('url')).toStrictEqual('/v3/users');
    });

    it('should put an empty query back for a refused url on the root tab', async() => {
      await mountTabs('/foo', [tab('a', '')]);

      expect(tabButtons()).toHaveLength(1);
      expect(replace).toHaveBeenCalledWith({ query: {} });
    });
  });

  describe('the page url following the active tab', () => {
    it('should replace the query when selecting a tab', async() => {
      await mountTabs('/v1/a', [tab('a', '/v1/a'), tab('b', '/v1/b')]);

      await tabButtons()[1].trigger('click');

      expect(replace).toHaveBeenCalledWith({ query: { api: '/v1/b' } });
    });

    it('should replace the query when navigating', async() => {
      await mountTabs('/v1/a');

      apiUi().vm.$emit('navigate', '/v1/z');
      await nextTick();

      expect(replace).toHaveBeenCalledWith({ query: { api: '/v1/z' } });
    });

    it('should replace with an empty query when closing leaves the root', async() => {
      await mountTabs('/v1/a');

      await closeButtons()[0].trigger('click');

      expect(replace).toHaveBeenCalledWith({ query: {} });
    });

    it('should never push to the browser history', async() => {
      await mountTabs('/v1/a', [tab('a', '/v1/a'), tab('b', '/v1/b')]);

      await tabButtons()[1].trigger('click');
      apiUi().vm.$emit('navigate', '/v1/z');
      await nextTick();
      await closeButtons()[1].trigger('click');

      expect(push).not.toHaveBeenCalled();
    });
  });

  describe('the view', () => {
    it('should give the view the active tab\'s url, keyed by the tab', async() => {
      await mountTabs('/v1/a', [tab('a', '/v1/a'), tab('b', '/v1/b')]);

      const first = apiUi().vm.$.uid;

      apiUi().vm.$emit('navigate', '/v1/n');
      await nextTick();

      expect(apiUi().vm.$.uid).toStrictEqual(first);

      await tabButtons()[1].trigger('click');

      expect(apiUi().props('url')).toStrictEqual('/v1/b');
      expect(apiUi().vm.$.uid).not.toStrictEqual(first);
    });

    it('should navigate the tab, with a history to go back through', async() => {
      await mountTabs('/v1/a');

      apiUi().vm.$emit('navigate', '/v1/n');
      await nextTick();

      expect(apiUi().props('url')).toStrictEqual('/v1/n');
      expect(storedTabs().tabs[0].history).toStrictEqual(['/v1/a', '/v1/n']);
    });

    it('should replace the tab\'s url with no history entry', async() => {
      await mountTabs('/v1/a');

      apiUi().vm.$emit('replace', '/v1/a?pagesize=5');
      await nextTick();

      expect(apiUi().props('url')).toStrictEqual('/v1/a?pagesize=5');
      expect(apiUi().props('canGoBack')).toStrictEqual(false);
      expect(storedTabs().tabs[0].history).toStrictEqual(['/v1/a?pagesize=5']);
    });

    it('should label the tab with the title', async() => {
      await mountTabs('/v1/a');

      apiUi().vm.$emit('title', 'Pods');
      await nextTick();

      expect(tabButtons()[0].text()).toStrictEqual('Pods');
    });

    it('should add a background tab on open, leaving the active one', async() => {
      await mountTabs('/v1/a');

      apiUi().vm.$emit('open', '/v1/o');
      await nextTick();

      expect(tabButtons()).toHaveLength(2);
      expect(tabButtons()[1].text()).toStrictEqual('/v1/o');
      expect(tabButtons()[0].attributes('aria-selected')).toStrictEqual('true');
      expect(apiUi().props('url')).toStrictEqual('/v1/a');
    });

    it('should step the tab\'s history back on back', async() => {
      await mountTabs('/v1/a');

      apiUi().vm.$emit('navigate', '/v1/n');
      await nextTick();
      apiUi().vm.$emit('back');
      await nextTick();

      expect(apiUi().props('url')).toStrictEqual('/v1/a');
    });

    it('should step the tab\'s history forward on forward', async() => {
      await mountTabs('/v1/a');

      apiUi().vm.$emit('navigate', '/v1/n');
      await nextTick();
      apiUi().vm.$emit('back');
      await nextTick();
      apiUi().vm.$emit('forward');
      await nextTick();

      expect(apiUi().props('url')).toStrictEqual('/v1/n');
    });

    it('should have can-go-back follow the history', async() => {
      await mountTabs('/v1/a');

      expect(apiUi().props('canGoBack')).toStrictEqual(false);

      apiUi().vm.$emit('navigate', '/v1/n');
      await nextTick();

      expect(apiUi().props('canGoBack')).toStrictEqual(true);
    });

    it('should have can-go-forward follow the history', async() => {
      await mountTabs('/v1/a');

      expect(apiUi().props('canGoForward')).toStrictEqual(false);

      apiUi().vm.$emit('navigate', '/v1/n');
      await nextTick();
      apiUi().vm.$emit('back');
      await nextTick();

      expect(apiUi().props('canGoForward')).toStrictEqual(true);
    });

    it('should have its can-go-back per tab', async() => {
      await mountTabs('/v1/a', [tab('a', '/v1/a'), tab('b', '/v1/b')]);

      apiUi().vm.$emit('navigate', '/v1/n');
      await nextTick();
      await tabButtons()[1].trigger('click');

      expect(apiUi().props('canGoBack')).toStrictEqual(false);

      await tabButtons()[0].trigger('click');

      expect(apiUi().props('canGoBack')).toStrictEqual(true);
    });

    it('should have a new tab with nothing to go back to', async() => {
      await mountTabs('/v1/a');

      apiUi().vm.$emit('navigate', '/v1/n');
      await nextTick();
      await wrapper.find('[data-testid="api-ui-tab-new"]').trigger('click');

      expect(apiUi().props('canGoBack')).toStrictEqual(false);
    });
  });

  describe('the strip', () => {
    const threeStored = () => mountTabs('/v1/a', [tab('a', '/v1/a'), tab('b', '/v1/b'), tab('c', '/v1/c')]);

    it('should have one tab button per tab with the tab role', async() => {
      await threeStored();

      expect(tabButtons().map((b) => b.attributes('role'))).toStrictEqual(['tab', 'tab', 'tab']);
    });

    it('should select only the active tab', async() => {
      await threeStored();

      expect(tabButtons().map((b) => b.attributes('aria-selected'))).toStrictEqual(['true', 'false', 'false']);
    });

    it('should make only the active tab tabbable', async() => {
      await threeStored();

      expect(tabButtons().map((b) => b.attributes('tabindex'))).toStrictEqual(['0', '-1', '-1']);
    });

    it('should label a tab with its title', async() => {
      await mountTabs('/v1/a');

      apiUi().vm.$emit('title', 'Title A');
      await nextTick();

      expect(tabButtons()[0].text()).toStrictEqual('Title A');
    });

    it('should label a tab with no title with its url', async() => {
      await mountTabs('/v1/a');

      expect(tabButtons()[0].text()).toStrictEqual('/v1/a');
    });

    it('should label a root tab with the intro title', async() => {
      await mountTabs('/v1/a', [tab('a', '')]);

      // The script's `t` is `jest.setup.js`'s `useI18n` mock, which appends the arguments it is given
      expect(tabButtons()[0].text()).toStrictEqual('internalApiUi.intro.title-{}');
    });

    it('should select a tab on click', async() => {
      await mountTabs('/v1/a', [tab('a', '/v1/a'), tab('b', '/v1/b')]);

      await tabButtons()[1].trigger('click');

      expect(tabButtons().map((b) => b.attributes('aria-selected'))).toStrictEqual(['false', 'true']);
    });

    it('should label the close button', async() => {
      await mountTabs('/v1/a', [tab('a', '/v1/a'), tab('b', '/v1/b')]);

      // `jest.setup.js` gives templates a `t` that translates a key to `%key%`, dropping its arguments
      expect(closeButtons()[1].attributes('aria-label')).toStrictEqual('%internalApiUi.tabs.close%');
    });

    it('should close a tab with its close button', async() => {
      await mountTabs('/v1/a', [tab('a', '/v1/a'), tab('b', '/v1/b')]);

      await closeButtons()[1].trigger('click');

      expect(tabButtons().map((b) => b.text())).toStrictEqual(['/v1/a']);
    });

    it('should add an active root tab with New tab', async() => {
      await mountTabs('/v1/a');

      await wrapper.find('[data-testid="api-ui-tab-new"]').trigger('click');

      expect(tabButtons()).toHaveLength(2);
      expect(tabButtons()[1].attributes('aria-selected')).toStrictEqual('true');
      expect(apiUi().props('url')).toStrictEqual('');
    });

    it('should leave one root tab with Close all', async() => {
      await mountTabs('/v1/a', [tab('a', '/v1/a'), tab('b', '/v1/b')]);

      await wrapper.find('[data-testid="api-ui-tabs-close-all"]').trigger('click');

      expect(tabButtons()).toHaveLength(1);
      expect(apiUi().props('url')).toStrictEqual('');
    });
  });

  describe('keyboard', () => {
    const threeTabs = () => mountTabs('/v1/a', [tab('a', '/v1/a'), tab('b', '/v1/b'), tab('c', '/v1/c')]);

    it.each([
      ['c', 'keydown.left', 1],
      ['b', 'keydown.right', 2],
      ['a', 'keydown.left', 2],
      ['c', 'keydown.right', 0],
      ['b', 'keydown.home', 0],
      ['b', 'keydown.end', 2],
    ])('should move from the focused tab %s on %s to tab %s', async(from, key, to) => {
      await threeTabs();

      const buttons = tabButtons();

      (buttons[['a', 'b', 'c'].indexOf(from)].element as HTMLElement).focus();
      await buttons[['a', 'b', 'c'].indexOf(from)].trigger(key);
      await nextTick();

      expect(tabButtons().map((b) => b.attributes('aria-selected'))).toStrictEqual([0, 1, 2].map((i) => String(i === to)));
    });

    it.each([
      ['c', 'keydown.left', 1],
      ['c', 'keydown.right', 0],
      ['b', 'keydown.home', 0],
      ['b', 'keydown.end', 2],
    ])('should focus the tab moved to from the focused tab %s on %s: tab %s', async(from, key, to) => {
      await threeTabs();

      const buttons = tabButtons();

      (buttons[['a', 'b', 'c'].indexOf(from)].element as HTMLElement).focus();
      await buttons[['a', 'b', 'c'].indexOf(from)].trigger(key);
      await nextTick();

      expect(document.activeElement).toBe(tabButtons()[to].element);
    });
  });

  describe('focus after closing', () => {
    it.each([
      ['an inactive tab', 1],
      ['the active tab', 0],
    ])('should focus the active tab\'s button after closing %s', async(_, closing) => {
      await mountTabs('/v1/a', [tab('a', '/v1/a'), tab('b', '/v1/b')]);

      await closeButtons()[closing].trigger('click');
      await nextTick();

      expect(tabButtons()).toHaveLength(1);
      expect(document.activeElement).toBe(tabButtons()[0].element);
      expect(document.activeElement).not.toBe(document.body);
    });

    it('should focus the new root tab after closing the last tab', async() => {
      await mountTabs('/v1/a');

      await closeButtons()[0].trigger('click');
      await nextTick();

      expect(tabButtons()).toHaveLength(1);
      expect(tabButtons()[0].text()).toStrictEqual('internalApiUi.intro.title-{}');
      expect(document.activeElement).toBe(tabButtons()[0].element);
    });
  });
});
