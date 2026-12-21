import { computed, ref, watch } from 'vue';
import { randomStr } from '@shell/utils/string';

/**
 * One api view: the urls it has shown, newest last, and which of them it shows now. The title each url showed is kept,
 * so a tab's label doesn't fall back to its url while its view loads again (switching tabs, back / forward)
 */
export interface ApiTab {
  id: string,
  history: string[],
  at: number,
  titles?: Record<string, string>,
}

interface TabsState {
  tabs: ApiTab[],
  active: string,
}

export const TABS_STORAGE_KEY = 'internal-api-ui-tabs';
export const HISTORY_LIMIT = 50;

const newTab = (url = ''): ApiTab => ({
  id: randomStr(8), history: [url], at: 0
});

const fresh = (): TabsState => {
  const tab = newTab();

  return { tabs: [tab], active: tab.id };
};

const isTab = (tab: any): tab is ApiTab => typeof tab?.id === 'string' && Array.isArray(tab.history) && tab.history.length > 0 &&
  tab.history.every((url: unknown) => typeof url === 'string') && Number.isInteger(tab.at) && tab.at >= 0 && tab.at < tab.history.length;

/**
 * The tabs this browser tab had open, or one at the root. Storage that can't be read or doesn't hold tabs starts again
 */
function read(): TabsState {
  try {
    const stored = JSON.parse(sessionStorage.getItem(TABS_STORAGE_KEY) || 'null');

    if (Array.isArray(stored?.tabs) && stored.tabs.length && stored.tabs.every(isTab)) {
      return { tabs: stored.tabs, active: stored.tabs.some((tab: ApiTab) => tab.id === stored.active) ? stored.active : stored.tabs[0].id };
    }
  } catch (e) {
    console.info('internal-api-ui: the stored tabs couldn\'t be read, starting afresh', e); // eslint-disable-line no-console
  }

  return fresh();
}

function write(state: TabsState) {
  try {
    sessionStorage.setItem(TABS_STORAGE_KEY, JSON.stringify(state));
  } catch (e) {
    console.info('internal-api-ui: the tabs couldn\'t be stored', e); // eslint-disable-line no-console
  }
}

/**
 * The api views open in this browser tab, kept in `sessionStorage` so they last until it's closed. Each keeps only its
 * urls, not what they showed
 *
 * @returns the tabs, the active one, and what moves between and within them (add, select, close, navigate, back, ...)
 */
export function useApiTabs() {
  const state = ref<TabsState>(read());

  watch(state, (neu) => write(neu), { deep: true });

  const tabs = computed(() => state.value.tabs);
  const active = computed(() => state.value.tabs.find((tab) => tab.id === state.value.active) || state.value.tabs[0]);

  const urlOf = (tab: ApiTab) => tab.history[tab.at];

  /**
   * A new tab after the active one
   *
   * @param url what it shows, '' for the root
   * @param select whether it becomes the active tab
   */
  function add(url = '', select = true) {
    const tab = newTab(url);
    const at = state.value.tabs.indexOf(active.value);

    state.value.tabs.splice(at + 1, 0, tab);

    if (select) {
      state.value.active = tab.id;
    }
  }

  function select(id: string) {
    if (state.value.tabs.some((tab) => tab.id === id)) {
      state.value.active = id;
    }
  }

  // Closing the active tab makes its neighbour active (the one after, else before). The last one leaves the root
  function close(id: string) {
    const at = state.value.tabs.findIndex((tab) => tab.id === id);

    if (at < 0) {
      return;
    }

    state.value.tabs.splice(at, 1);

    if (!state.value.tabs.length) {
      state.value = fresh();
    } else if (state.value.active === id) {
      state.value.active = state.value.tabs[Math.min(at, state.value.tabs.length - 1)].id;
    }
  }

  function closeAll() {
    state.value = fresh();
  }

  // The tabs in a new order, by id. Any the order leaves out keep their place at the end
  function reorder(order: string[]) {
    const byId = Object.fromEntries(state.value.tabs.map((tab) => [tab.id, tab]));
    const ordered = order.map((id) => byId[id]).filter(Boolean);

    state.value.tabs = [...ordered, ...state.value.tabs.filter((tab) => !order.includes(tab.id))];
  }

  // The active tab goes somewhere new: anything it had gone forward to is dropped, the oldest past HISTORY_LIMIT too
  function navigate(url: string) {
    const tab = active.value;

    if (url === urlOf(tab)) {
      return;
    }

    tab.history = [...tab.history.slice(0, tab.at + 1), url].slice(-HISTORY_LIMIT);
    tab.at = tab.history.length - 1;
    // Only the urls still in its history keep a title
    tab.titles = Object.fromEntries(Object.entries(tab.titles || {}).filter(([titled]) => tab.history.includes(titled)));
  }

  // The active tab's url reworded (e.g. the default page size added), with no history entry
  function replace(url: string) {
    active.value.history[active.value.at] = url;
  }

  const canGoBack = computed(() => active.value.at > 0);
  const canGoForward = computed(() => active.value.at < active.value.history.length - 1);

  function back() {
    if (canGoBack.value) {
      active.value.at--;
    }
  }

  function forward() {
    if (canGoForward.value) {
      active.value.at++;
    }
  }

  // A view with nothing to show yet (loading, an error) leaves the url's last title
  function setTitle(title?: string) {
    if (title) {
      active.value.titles = { ...active.value.titles, [urlOf(active.value)]: title };
    }
  }

  const titleOf = (tab: ApiTab) => tab.titles?.[urlOf(tab)];

  return {
    tabs, active, urlOf, titleOf, add, select, close, closeAll, reorder, navigate, replace, canGoBack, canGoForward, back, forward, setTitle
  };
}
