import { mount, VueWrapper } from '@vue/test-utils';
import { defineComponent, inject, nextTick, provide } from 'vue';
import { createStore } from 'vuex';
import { createRouter, createMemoryHistory, Router } from 'vue-router';
import { RcDropdown } from '@components/RcDropdown';
import { RcIcon } from '@components/RcIcon';
import ApiTabs from '../ApiTabs.vue';
import SessionNameModal from '../SessionNameModal.vue';
import { SESSIONS_STORAGE_KEY, TABS_STORAGE_KEY } from '../../composables/useApiTabs';
import { GLOBAL_PATH, GLOBAL_ROUTE_NAME } from '../../routing';

const store = createStore({ getters: { 'i18n/t': () => (key: string) => `%${ key }%` } });

const STUB_VIEW = { template: '<div />' };
const ApiUiStub = {
  name:     'ApiUiStub',
  props:    ['url', 'canGoBack', 'canGoForward', 'history', 'at'],
  emits:    ['navigate', 'back', 'forward', 'goTo', 'replace', 'open', 'title'],
  template: '<div class="api-ui-stub" />',
};

// The menus render their content in place, always: opened or not is the dropdown's own
const RcDropdownStub = defineComponent({
  name:  'RcDropdown',
  props: { open: { type: Boolean, default: false } },
  emits: ['update:open'],
  setup(props, { emit }) {
    // What a click on the trigger does: ask for the opposite
    provide('toggleDropdown', () => emit('update:open', !props.open));
  },
  template: '<div class="dropdown-stub"><slot /><slot name="dropdownCollection" /></div>',
});
const RcDropdownTriggerStub = {
  name:     'RcDropdownTrigger',
  setup:    () => ({ toggle: inject<() => void>('toggleDropdown') }),
  template: '<button type="button" @click="toggle"><slot name="before" /><slot /><slot name="after" /></button>',
};
const RcDropdownItemStub = { template: '<button type="button"><slot /><slot name="after" /></button>' };
const RcDropdownSubmenuStub = {
  name:     'RcDropdownSubmenu',
  props:    ['disabled'],
  template: '<div><slot /><slot name="submenu" /></div>',
};
const RcDropdownSeparatorStub = { template: '<hr>' };

const tab = (id: string, url: string) => ({
  id, history: [url], at: 0
});

const savedSession = (id: string, name: string, urls: string[]) => ({
  id, name, tabs: urls.map((url, i) => tab(`${ id }-${ i }`, url)), active: `${ id }-0`
});

let wrapper: VueWrapper<any>;
let router: Router;
let replace: jest.SpyInstance;
let push: jest.SpyInstance;
let openModal: jest.Mock;

/**
 * @param api the page's `api` query param, a repeated one as an array
 * @param tabs the tabs in `sessionStorage`, the first active
 * @param session the saved session they are bound to, if any
 */
async function mountTabs(api?: string | string[], tabs: ReturnType<typeof tab>[] = [tab('a', '/v1/a')], session?: string) {
  sessionStorage.setItem(TABS_STORAGE_KEY, JSON.stringify({
    tabs, active: tabs[0].id, session
  }));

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

  openModal = jest.fn();

  wrapper = mount(ApiTabs, {
    attachTo: document.body,
    global:   {
      plugins: [store, router],
      provide: { $shell: { modal: { open: openModal } } },
      stubs:   {
        ApiUi:               ApiUiStub,
        RcDropdown:          RcDropdownStub,
        RcDropdownTrigger:   RcDropdownTriggerStub,
        RcDropdownItem:      RcDropdownItemStub,
        RcDropdownSubmenu:   RcDropdownSubmenuStub,
        RcDropdownSeparator: RcDropdownSeparatorStub,
      },
    },
  });
  await nextTick();
}

const tabButtons = () => wrapper.findAll('[data-testid="api-ui-tab"]');
const tabMenus = () => wrapper.findAll('[data-testid="api-ui-tab-menu"]');
const closeButtons = () => wrapper.findAll('[data-testid="api-ui-tab-close"]');
const duplicateButtons = () => wrapper.findAll('[data-testid="api-ui-tab-duplicate"]');
const tabDropdowns = () => wrapper.findAllComponents(RcDropdown).filter((dropdown) => dropdown.find('[data-testid="api-ui-tab-menu"]').exists());
const openMenus = () => tabDropdowns().map((dropdown) => dropdown.props('open'));
const apiUi = () => wrapper.findComponent({ name: 'ApiUiStub' });
const storedTabs = () => JSON.parse(sessionStorage.getItem(TABS_STORAGE_KEY) as string);
const storedSessions = () => JSON.parse(localStorage.getItem(SESSIONS_STORAGE_KEY) as string);

/** Closes the tab through its menu, as a user does */
async function closeTab(index: number) {
  await tabMenus()[index].trigger('click');
  await closeButtons()[index].trigger('click');
}

describe('component: ApiTabs', () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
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

    it('should select the active tab, adding none, for the url it was asked for before the page reworded it', async() => {
      await mountTabs('/v1/a');

      apiUi().vm.$emit('replace', '/v1/a?pagesize=100');
      await nextTick();
      await router.push({ path: GLOBAL_PATH, query: { api: '/v1/a' } });
      await nextTick();

      expect(tabButtons()).toHaveLength(1);
      expect(apiUi().props('url')).toStrictEqual('/v1/a?pagesize=100');
      expect(replace).toHaveBeenLastCalledWith({ query: { api: '/v1/a?pagesize=100' } });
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

      await closeTab(0);

      expect(replace).toHaveBeenCalledWith({ query: {} });
    });

    it('should never push to the browser history', async() => {
      await mountTabs('/v1/a', [tab('a', '/v1/a'), tab('b', '/v1/b')]);

      await tabButtons()[1].trigger('click');
      apiUi().vm.$emit('navigate', '/v1/z');
      await nextTick();
      await closeTab(1);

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

  describe('for assistive tech', () => {
    it('should make the view a tabpanel, labelled by the active tab', async() => {
      await mountTabs('/v1/b', [tab('a', '/v1/a'), tab('b', '/v1/b')]);
      const active = tabButtons().find((button) => button.attributes('aria-selected') === 'true');

      expect(apiUi().attributes('role')).toStrictEqual('tabpanel');
      expect(apiUi().attributes('aria-labelledby')).toStrictEqual(active?.attributes('id'));
    });

    it('should have every tab control the view', async() => {
      await mountTabs('/v1/a', [tab('a', '/v1/a'), tab('b', '/v1/b')]);
      const panelId = apiUi().attributes('id');

      expect(panelId).toBeTruthy();
      expect(tabButtons().map((button) => button.attributes('aria-controls'))).toStrictEqual([panelId, panelId]);
    });

    it('should say each tab has a menu, opened by the down arrow, closes with Delete and moves with Alt+Shift and the arrows', async() => {
      await mountTabs('/v1/a');

      expect(tabButtons()[0].attributes('aria-haspopup')).toStrictEqual('menu');
      expect(tabButtons()[0].attributes('aria-keyshortcuts')).toStrictEqual('ArrowDown Delete Backspace Alt+Shift+ArrowLeft Alt+Shift+ArrowRight');
    });
  });

  describe('moving a tab from its menu', () => {
    const moveItem = (index: number, direction: 'left' | 'right') => wrapper.findAll(`[data-testid="api-ui-tab-move-${ direction }"]`)[index];
    const threeTabs = () => mountTabs('/v1/a', [tab('a', '/v1/a'), tab('b', '/v1/b'), tab('c', '/v1/c')]);

    it('should move a tab right with Move right', async() => {
      await threeTabs();

      await moveItem(0, 'right').trigger('click');

      expect(storedTabs().tabs.map((stored: { id: string }) => stored.id)).toStrictEqual(['b', 'a', 'c']);
    });

    it('should move a tab left with Move left', async() => {
      await threeTabs();

      await moveItem(2, 'left').trigger('click');

      expect(storedTabs().tabs.map((stored: { id: string }) => stored.id)).toStrictEqual(['a', 'c', 'b']);
    });

    it('should disable Move left on the first tab and Move right on the last', async() => {
      await threeTabs();

      expect([0, 1, 2].map((i) => moveItem(i, 'left').attributes('disabled') !== undefined)).toStrictEqual([true, false, false]);
      expect([0, 1, 2].map((i) => moveItem(i, 'right').attributes('disabled') !== undefined)).toStrictEqual([false, false, true]);
    });

    it('should show the keys on the tab that do the same as Move left, Move right and Close tab', async() => {
      await threeTabs();
      const keys = ['move-left', 'move-right', 'close'].map((item) => wrapper.findAll(`[data-testid="api-ui-tab-${ item }"]`)[1].find('.menu-shortcut').text());

      expect(keys).toStrictEqual(['Alt-Shift-←', 'Alt-Shift-→', 'Delete']);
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

    it('should label each tab\'s menu trigger with the tab\'s name, and keep it out of the tab sequence', async() => {
      await mountTabs('/v1/a', [tab('a', '/v1/a'), tab('b', '/v1/b')]);

      // The script's raw `t` gives the key and its arguments
      expect(tabMenus().map((menu) => menu.attributes('aria-label'))).toStrictEqual(['internalApiUi.tabs.menu-{"name":"/v1/a"}', 'internalApiUi.tabs.menu-{"name":"/v1/b"}']);
      expect(tabMenus().map((menu) => menu.attributes('tabindex'))).toStrictEqual(['-1', '-1']);
    });

    it('should give each tab its own menu trigger, beside the tab\'s button rather than in it', async() => {
      await mountTabs('/v1/a', [tab('a', '/v1/a'), tab('b', '/v1/b')]);

      expect(wrapper.findAll('.view-tab-wrap > .dropdown-stub [data-testid="api-ui-tab-menu"]')).toHaveLength(2);
      expect(wrapper.findAll('[data-testid="api-ui-tab"] [data-testid="api-ui-tab-menu"]')).toHaveLength(0);
    });

    it('should close a tab with Close tab in its menu', async() => {
      await mountTabs('/v1/a', [tab('a', '/v1/a'), tab('b', '/v1/b')]);

      await closeTab(1);

      expect(tabButtons().map((b) => b.text())).toStrictEqual(['/v1/a']);
    });

    it('should label Close tab', async() => {
      await mountTabs('/v1/a');

      expect(closeButtons()[0].text()).toStrictEqual('%internalApiUi.tabs.closeTab% Delete');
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

    it('should make the strip reorderable, with an add button labelled New tab', async() => {
      await mountTabs('/v1/a');

      const addButton = wrapper.find('[data-testid="api-ui-tab-new"]');

      expect(addButton.exists()).toStrictEqual(true);
      expect(addButton.text()).toStrictEqual('%internalApiUi.tabs.new%');
      expect(wrapper.findComponent({ name: 'RcTabStrip' }).props('reorderable')).toStrictEqual(true);
    });

    it('should name the strip', async() => {
      await mountTabs('/v1/a');

      expect(wrapper.find('[role="tablist"]').attributes('aria-label')).toStrictEqual('%internalApiUi.tabs.label%');
    });

    describe('new tab', () => {
      it('should focus the new tab and bring it into view', async() => {
        await mountTabs('/v1/a', [tab('a', '/v1/a'), tab('b', '/v1/b')]);

        await wrapper.find('[data-testid="api-ui-tab-new"]').trigger('click');
        await nextTick();

        expect(tabButtons()).toHaveLength(3);
        expect(document.activeElement).toBe(tabButtons()[1].element);
        expect(tabButtons()[1].attributes('aria-selected')).toStrictEqual('true');
        expect(Element.prototype.scrollIntoView).toHaveBeenCalledWith({ block: 'nearest', inline: 'nearest' });
      });
    });

    describe('reordering', () => {
      // jsdom lays nothing out, so every gap between tabs is at 0 and anywhere right of it is the end
      const drag = async(index: number) => {
        await wrapper.findAll('.view-tab-wrap')[index].trigger('mousedown', { button: 0, clientX: 0 });
        window.dispatchEvent(new MouseEvent('mousemove', { clientX: 20 }));
        await nextTick();
        window.dispatchEvent(new MouseEvent('mouseup'));
        await nextTick();
        await new Promise((resolve) => setTimeout(resolve));
      };

      it('should reorder the stored tabs when one is dragged', async() => {
        await mountTabs('/v1/a', [tab('a', '/v1/a'), tab('b', '/v1/b'), tab('c', '/v1/c')]);

        await drag(0);
        await nextTick();

        expect(storedTabs().tabs.map((t: any) => t.id)).toStrictEqual(['b', 'c', 'a']);
        expect(tabButtons().map((b) => b.text())).toStrictEqual(['/v1/b', '/v1/c', '/v1/a']);
      });

      it('should keep the active tab', async() => {
        await mountTabs('/v1/a', [tab('a', '/v1/a'), tab('b', '/v1/b'), tab('c', '/v1/c')]);

        await drag(0);

        expect(apiUi().props('url')).toStrictEqual('/v1/a');
      });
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

      await closeTab(closing);
      await nextTick();

      expect(tabButtons()).toHaveLength(1);
      expect(document.activeElement).toBe(tabButtons()[0].element);
      expect(document.activeElement).not.toBe(document.body);
    });

    it('should focus the new root tab after closing the last tab', async() => {
      await mountTabs('/v1/a');

      await closeTab(0);
      await nextTick();

      expect(tabButtons()).toHaveLength(1);
      expect(tabButtons()[0].text()).toStrictEqual('internalApiUi.intro.title-{}');
      expect(document.activeElement).toBe(tabButtons()[0].element);
    });

    it.each([
      ['Delete', 'an inactive tab', 1],
      ['Backspace', 'an inactive tab', 1],
      ['Delete', 'the active tab', 0],
      ['Backspace', 'the active tab', 0],
    ])('should close the tab on %s on %s, and focus the active tab', async(key, _, closing) => {
      await mountTabs('/v1/a', [tab('a', '/v1/a'), tab('b', '/v1/b')]);

      await tabButtons()[closing].trigger('keydown', { key });
      await nextTick();

      expect(tabButtons().map((b) => b.text())).toStrictEqual([closing === 0 ? '/v1/b' : '/v1/a']);
      expect(document.activeElement).toBe(tabButtons()[0].element);
    });

    it('should close only the tab Delete is pressed on, not the active one', async() => {
      await mountTabs('/v1/a', [tab('a', '/v1/a'), tab('b', '/v1/b'), tab('c', '/v1/c')]);

      await tabButtons()[2].trigger('keydown', { key: 'Delete' });

      expect(tabButtons().map((b) => b.text())).toStrictEqual(['/v1/a', '/v1/b']);
      expect(apiUi().props('url')).toStrictEqual('/v1/a');
    });
  });

  describe('a tab\'s menu', () => {
    const threeTabs = () => mountTabs('/v1/a', [tab('a', '/v1/a'), tab('b', '/v1/b'), tab('c', '/v1/c')]);

    it('should open with the down arrow on its tab, and no other', async() => {
      await threeTabs();

      expect(openMenus()).toStrictEqual([false, false, false]);

      await tabButtons()[1].trigger('keydown', { key: 'ArrowDown' });

      expect(openMenus()).toStrictEqual([false, true, false]);
    });

    it('should offer Duplicate tab and Close tab', async() => {
      await mountTabs('/v1/a');

      const items = tabDropdowns()[0].findAll('[data-testid="api-ui-tab-duplicate"], [data-testid="api-ui-tab-close"]');

      expect(items.map((item) => item.attributes('data-testid'))).toStrictEqual(['api-ui-tab-duplicate', 'api-ui-tab-close']);
      expect(items.map((item) => item.text())).toStrictEqual(['%internalApiUi.tabs.duplicate%', '%internalApiUi.tabs.closeTab% Delete']);
    });

    it('should close when the dropdown asks to', async() => {
      await threeTabs();

      await tabButtons()[1].trigger('keydown', { key: 'ArrowDown' });
      tabDropdowns()[1].vm.$emit('update:open', false);
      await nextTick();

      expect(openMenus()).toStrictEqual([false, false, false]);
    });

    it('should hand focus back to its tab when it closes', async() => {
      await threeTabs();

      await tabButtons()[1].trigger('keydown', { key: 'ArrowDown' });
      (tabMenus()[1].element as HTMLElement).focus();

      expect(document.activeElement).toBe(tabMenus()[1].element);

      tabDropdowns()[1].vm.$emit('update:open', false);
      await nextTick();
      await nextTick();

      expect(document.activeElement).toBe(tabButtons()[1].element);
    });

    it('should close when the strip scrolls', async() => {
      await threeTabs();

      await tabButtons()[1].trigger('keydown', { key: 'ArrowDown' });
      await wrapper.find('.view-tabs').trigger('scroll');

      expect(openMenus()).toStrictEqual([false, false, false]);
    });

    it('should close when a tab is picked up to be dragged', async() => {
      await threeTabs();

      await tabButtons()[1].trigger('keydown', { key: 'ArrowDown' });

      expect(openMenus()).toStrictEqual([false, true, false]);

      await wrapper.findAll('.view-tab-wrap')[0].trigger('mousedown', { button: 0, clientX: 0 });
      window.dispatchEvent(new MouseEvent('mousemove', { clientX: 20 }));
      await nextTick();
      window.dispatchEvent(new MouseEvent('mouseup'));
      await nextTick();
      await new Promise((resolve) => setTimeout(resolve));

      expect(openMenus()).toStrictEqual([false, false, false]);
    });

    describe('Duplicate tab', () => {
      it('should add a copy after the tab, active', async() => {
        await mountTabs('/v1/a', [tab('a', '/v1/a'), tab('b', '/v1/b')]);

        await duplicateButtons()[0].trigger('click');

        expect(tabButtons().map((b) => b.text())).toStrictEqual(['/v1/a', '/v1/a', '/v1/b']);
        expect(tabButtons().map((b) => b.attributes('aria-selected'))).toStrictEqual(['false', 'true', 'false']);
      });

      it('should focus the copy', async() => {
        await mountTabs('/v1/a', [tab('a', '/v1/a'), tab('b', '/v1/b')]);

        await duplicateButtons()[0].trigger('click');
        await nextTick();

        expect(document.activeElement).toBe(tabButtons()[1].element);
      });

      it('should copy where the tab is in its history', async() => {
        await mountTabs('/v1/a');

        apiUi().vm.$emit('navigate', '/v1/n');
        await nextTick();
        await duplicateButtons()[0].trigger('click');

        expect(apiUi().props('url')).toStrictEqual('/v1/n');
        expect(apiUi().props('canGoBack')).toStrictEqual(true);
      });
    });
  });

  describe('the history', () => {
    it('should give the view the active tab\'s history and where it is in it', async() => {
      await mountTabs('/v1/a');

      apiUi().vm.$emit('navigate', '/v1/n');
      apiUi().vm.$emit('navigate', '/v1/m');
      await nextTick();

      expect(apiUi().props('history')).toStrictEqual(['/v1/a', '/v1/n', '/v1/m']);
      expect(apiUi().props('at')).toStrictEqual(2);
    });

    it('should move the tab to the entry the view goes to', async() => {
      await mountTabs('/v1/a');

      apiUi().vm.$emit('navigate', '/v1/n');
      apiUi().vm.$emit('navigate', '/v1/m');
      await nextTick();
      apiUi().vm.$emit('goTo', 0);
      await nextTick();

      expect(apiUi().props('url')).toStrictEqual('/v1/a');
      expect(apiUi().props('at')).toStrictEqual(0);
      expect(apiUi().props('history')).toStrictEqual(['/v1/a', '/v1/n', '/v1/m']);
    });
  });

  describe('sessions', () => {
    const sessionsTrigger = () => wrapper.find('[data-testid="api-ui-sessions"]');
    const sessionItem = (testid: string) => wrapper.find(`[data-testid="${ testid }"]`);
    const openItems = () => wrapper.findAll('[data-testid="api-ui-sessions-open-item"]');

    const saved = [savedSession('s1', 'One', ['/v1/x', '/v1/y']), savedSession('s2', 'Two', ['/v3/z'])];

    describe('the trigger', () => {
      it('should show the unsaved label when no session is bound', async() => {
        await mountTabs('/v1/a');

        expect(sessionsTrigger().text()).toStrictEqual('internalApiUi.sessions.unsaved-{}');
      });

      it('should show the bound session\'s name', async() => {
        localStorage.setItem(SESSIONS_STORAGE_KEY, JSON.stringify(saved));
        await mountTabs('/v1/a', [tab('a', '/v1/a')], 's2');

        expect(sessionsTrigger().text()).toStrictEqual('Two');
      });

      it('should label itself as the session menu', async() => {
        await mountTabs('/v1/a');

        expect(sessionsTrigger().attributes('aria-label')).toStrictEqual('%internalApiUi.sessions.menu%');
      });

      it('should show the unsaved label for a binding to a session that is gone', async() => {
        localStorage.setItem(SESSIONS_STORAGE_KEY, JSON.stringify(saved));
        await mountTabs('/v1/a', [tab('a', '/v1/a')], 'gone');

        expect(sessionsTrigger().text()).toStrictEqual('internalApiUi.sessions.unsaved-{}');
      });
    });

    describe('the items', () => {
      const itemIds = () => wrapper.findAll('.api-tabs-bar [data-testid]').map((el) => el.attributes('data-testid'));

      it('should offer New session, Save as, Open session and Close all, in that order, when unbound', async() => {
        await mountTabs('/v1/a');

        expect(itemIds()).toStrictEqual([
          'api-ui-sessions',
          'api-ui-sessions-new',
          'api-ui-sessions-save-as',
          'api-ui-sessions-open',
          'api-ui-tabs-close-all'
        ]);
      });

      it('should offer Delete session before Close all when bound', async() => {
        localStorage.setItem(SESSIONS_STORAGE_KEY, JSON.stringify(saved));
        await mountTabs('/v1/a', [tab('a', '/v1/a')], 's1');

        expect(itemIds()).toStrictEqual([
          'api-ui-sessions',
          'api-ui-sessions-new',
          'api-ui-sessions-save-as',
          'api-ui-sessions-open',
          'api-ui-sessions-open-item',
          'api-ui-sessions-open-item',
          'api-ui-sessions-delete',
          'api-ui-tabs-close-all'
        ]);
      });

      it('should disable Open session when there are no sessions', async() => {
        await mountTabs('/v1/a');

        expect(wrapper.findComponent(RcDropdownSubmenuStub).props('disabled')).toStrictEqual(true);
      });

      it('should enable Open session when there are sessions', async() => {
        localStorage.setItem(SESSIONS_STORAGE_KEY, JSON.stringify(saved));
        await mountTabs('/v1/a');

        expect(wrapper.findComponent(RcDropdownSubmenuStub).props('disabled')).toStrictEqual(false);
      });

      it('should list each session under Open session', async() => {
        localStorage.setItem(SESSIONS_STORAGE_KEY, JSON.stringify(saved));
        await mountTabs('/v1/a');

        expect(openItems().map((item) => item.text())).toStrictEqual(['One', 'Two']);
      });

      it('should put a checkmark on the bound session only', async() => {
        localStorage.setItem(SESSIONS_STORAGE_KEY, JSON.stringify(saved));
        await mountTabs('/v1/a', [tab('a', '/v1/a')], 's2');

        const marked = openItems().map((item) => item.findComponent(RcIcon).exists());

        expect(marked).toStrictEqual([false, true]);
        expect(openItems()[1].findComponent(RcIcon).props('type')).toStrictEqual('checkmark');
      });

      it('should name the bound session as current to assistive tech, as the checkmark is hidden from it', async() => {
        localStorage.setItem(SESSIONS_STORAGE_KEY, JSON.stringify(saved));
        await mountTabs('/v1/a', [tab('a', '/v1/a')], 's2');

        expect(openItems().map((item) => (item.find('.sr-only').exists() ? item.find('.sr-only').text() : null))).toStrictEqual([null, '%internalApiUi.urlBar.current%']);
      });

      it('should load a session that is clicked', async() => {
        localStorage.setItem(SESSIONS_STORAGE_KEY, JSON.stringify(saved));
        await mountTabs('/v1/a');

        await openItems()[0].trigger('click');

        expect(tabButtons().map((b) => b.text())).toStrictEqual(['/v1/x', '/v1/y']);
        expect(apiUi().props('url')).toStrictEqual('/v1/x');
        expect(sessionsTrigger().text()).toStrictEqual('One');
      });

      it('should delete the bound session with Delete session', async() => {
        localStorage.setItem(SESSIONS_STORAGE_KEY, JSON.stringify(saved));
        await mountTabs('/v1/a', [tab('a', '/v1/a')], 's1');

        await sessionItem('api-ui-sessions-delete').trigger('click');

        expect(storedSessions().map((s: any) => s.id)).toStrictEqual(['s2']);
        expect(sessionsTrigger().text()).toStrictEqual('internalApiUi.sessions.unsaved-{}');
        expect(tabButtons().map((b) => b.text())).toStrictEqual(['/v1/a']);
      });

      it('should label Delete session with the bound name', async() => {
        localStorage.setItem(SESSIONS_STORAGE_KEY, JSON.stringify(saved));
        await mountTabs('/v1/a', [tab('a', '/v1/a')], 's1');

        expect(sessionItem('api-ui-sessions-delete').text()).toStrictEqual('%internalApiUi.sessions.delete%');
      });

      it('should close all the tabs with Close all tabs, keeping the session', async() => {
        localStorage.setItem(SESSIONS_STORAGE_KEY, JSON.stringify(saved));
        await mountTabs('/v1/a', [tab('a', '/v1/a'), tab('b', '/v1/b')], 's1');

        await sessionItem('api-ui-tabs-close-all').trigger('click');

        expect(tabButtons()).toHaveLength(1);
        expect(sessionsTrigger().text()).toStrictEqual('One');
      });
    });

    describe('naming a new session', () => {
      const modalOptions = () => openModal.mock.calls[0][1].props;

      it('should open the name modal for New session', async() => {
        await mountTabs('/v1/a');

        await sessionItem('api-ui-sessions-new').trigger('click');

        expect(openModal).toHaveBeenCalledWith(SessionNameModal, { props: expect.any(Object) });
        expect(modalOptions()).toStrictEqual({
          title:        'internalApiUi.sessions.new-{}',
          confirmLabel: 'generic.create',
          initialName:  'internalApiUi.sessions.defaultName-{"n":1}',
          taken:        [],
          onConfirm:    expect.any(Function),
        });
      });

      it('should open the name modal for Save as new session', async() => {
        await mountTabs('/v1/a');

        await sessionItem('api-ui-sessions-save-as').trigger('click');

        expect(modalOptions()).toStrictEqual({
          title:        'internalApiUi.sessions.saveAs-{}',
          confirmLabel: 'generic.save',
          initialName:  'internalApiUi.sessions.defaultName-{"n":1}',
          taken:        [],
          onConfirm:    expect.any(Function),
        });
      });

      it('should suggest the name for one more than the sessions saved, and offer their names as taken', async() => {
        localStorage.setItem(SESSIONS_STORAGE_KEY, JSON.stringify(saved));
        await mountTabs('/v1/a');

        await sessionItem('api-ui-sessions-new').trigger('click');

        expect(modalOptions().initialName).toStrictEqual('internalApiUi.sessions.defaultName-{"n":3}');
        expect(modalOptions().taken).toStrictEqual(['One', 'Two']);
      });

      it('should suggest the first default name that is not taken', async() => {
        localStorage.setItem(SESSIONS_STORAGE_KEY, JSON.stringify([
          savedSession('s1', 'internalApiUi.sessions.defaultName-{"n":2}', ['/v1/x']),
          savedSession('s2', 'internalApiUi.sessions.defaultName-{"n":3}', ['/v1/y']),
        ]));
        await mountTabs('/v1/a');

        await sessionItem('api-ui-sessions-new').trigger('click');

        expect(modalOptions().initialName).toStrictEqual('internalApiUi.sessions.defaultName-{"n":4}');
      });

      it('should save a session of one root tab when New session is confirmed', async() => {
        await mountTabs('/v1/a', [tab('a', '/v1/a'), tab('b', '/v1/b')]);

        await sessionItem('api-ui-sessions-new').trigger('click');
        modalOptions().onConfirm('Fresh');
        await nextTick();

        expect(storedSessions().map((s: any) => s.name)).toStrictEqual(['Fresh']);
        expect(tabButtons()).toHaveLength(1);
        expect(apiUi().props('url')).toStrictEqual('');
        expect(sessionsTrigger().text()).toStrictEqual('Fresh');
      });

      it('should save a session of the open tabs when Save as is confirmed', async() => {
        await mountTabs('/v1/a', [tab('a', '/v1/a'), tab('b', '/v1/b')]);

        await sessionItem('api-ui-sessions-save-as').trigger('click');
        modalOptions().onConfirm('Kept');
        await nextTick();

        expect(storedSessions().map((s: any) => s.name)).toStrictEqual(['Kept']);
        expect(storedSessions()[0].tabs.map((t: any) => t.history[0])).toStrictEqual(['/v1/a', '/v1/b']);
        expect(tabButtons()).toHaveLength(2);
        expect(sessionsTrigger().text()).toStrictEqual('Kept');
      });

      it('should save nothing until it is confirmed', async() => {
        await mountTabs('/v1/a');

        await sessionItem('api-ui-sessions-new').trigger('click');
        await nextTick();

        expect(localStorage.getItem(SESSIONS_STORAGE_KEY)).toBeNull();
      });
    });
  });
});
