import { computed, onScopeDispose, ref, watch } from 'vue';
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
  // The saved session the tabs are kept in, if any
  session?: string,
}

/**
 * A named set of tabs, kept in `localStorage` so it lasts after the browser closes. The tabs open in it keep it up to
 * date as they change
 */
export interface ApiSession {
  id: string,
  name: string,
  tabs: ApiTab[],
  active: string,
}

export const TABS_STORAGE_KEY = 'internal-api-ui-tabs';
export const SESSIONS_STORAGE_KEY = 'internal-api-ui-sessions';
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
      return {
        tabs:    stored.tabs,
        active:  stored.tabs.some((tab: ApiTab) => tab.id === stored.active) ? stored.active : stored.tabs[0].id,
        session: typeof stored.session === 'string' ? stored.session : undefined,
      };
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

const isSession = (session: any): session is ApiSession => typeof session?.id === 'string' && typeof session.name === 'string' &&
  Array.isArray(session.tabs) && session.tabs.length > 0 && session.tabs.every(isTab) && typeof session.active === 'string';

// The saved sessions, leaving out any that don't hold tabs
function readSessions(): ApiSession[] {
  try {
    const stored = JSON.parse(localStorage.getItem(SESSIONS_STORAGE_KEY) || '[]');

    return Array.isArray(stored) ? stored.filter(isSession) : [];
  } catch (e) {
    console.info('internal-api-ui: the saved sessions couldn\'t be read', e); // eslint-disable-line no-console
  }

  return [];
}

function writeSessions(sessions: ApiSession[]) {
  try {
    localStorage.setItem(SESSIONS_STORAGE_KEY, JSON.stringify(sessions));
  } catch (e) {
    console.info('internal-api-ui: the sessions couldn\'t be saved', e); // eslint-disable-line no-console
  }
}

// A copy, so the open tabs and the session they're saved in don't share objects
const copyOf = <T>(value: T): T => JSON.parse(JSON.stringify(value));

/**
 * The api views open in this browser tab, kept in `sessionStorage` so they last until it's closed. Each keeps only its
 * urls, not what they showed. They can be saved as a session, which then follows them as they change
 *
 * @returns the tabs, the active one, and what moves between and within them (add, select, close, navigate, back, ...),
 * and the saved sessions with what saves, loads and deletes them
 */
export function useApiTabs() {
  const state = ref<TabsState>(read());
  const sessions = ref<ApiSession[]>(readSessions());

  // The session the tabs are kept in. One deleted elsewhere (another browser tab) leaves them unsaved
  const session = computed(() => sessions.value.find((saved) => saved.id === state.value.session));

  watch(state, (neu) => {
    write(neu);

    if (session.value) {
      session.value.tabs = copyOf(neu.tabs);
      session.value.active = neu.active;
      writeSessions(sessions.value);
    }
  }, { deep: true });

  // Sessions saved or deleted in another browser tab
  const onStorage = (e: StorageEvent) => {
    if (e.key === SESSIONS_STORAGE_KEY) {
      sessions.value = readSessions();
    }
  };

  window.addEventListener('storage', onStorage);
  onScopeDispose(() => window.removeEventListener('storage', onStorage));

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

  // A copy of the tab (where it is, its history and titles) after it, made active
  function duplicate(id: string) {
    const at = state.value.tabs.findIndex((tab) => tab.id === id);

    if (at < 0) {
      return;
    }

    const copy = { ...copyOf(state.value.tabs[at]), id: randomStr(8) };

    state.value.tabs.splice(at + 1, 0, copy);
    state.value.active = copy.id;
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
      closeAll();
    } else if (state.value.active === id) {
      state.value.active = state.value.tabs[Math.min(at, state.value.tabs.length - 1)].id;
    }
  }

  // One tab at the root, still in the session
  function closeAll() {
    state.value = { ...fresh(), session: state.value.session };
  }

  /**
   * A new session, kept in from now on
   *
   * @param name what it's called
   * @param keepTabs whether it starts with the open tabs (save as) or one at the root (new)
   */
  function saveSession(name: string, keepTabs: boolean) {
    const id = randomStr(8);
    const { tabs, active } = keepTabs ? state.value : fresh();

    sessions.value.push({
      id, name, tabs: copyOf(tabs), active
    });
    state.value = {
      tabs: copyOf(tabs), active, session: id
    };
  }

  // The session's tabs replace the open ones
  function loadSession(id: string) {
    const saved = sessions.value.find((s) => s.id === id);

    if (saved) {
      state.value = {
        tabs: copyOf(saved.tabs), active: saved.active, session: id
      };
    }
  }

  // The open tabs stay, unsaved, when it's the session they're in
  function deleteSession(id: string) {
    sessions.value = sessions.value.filter((s) => s.id !== id);
    writeSessions(sessions.value);

    if (state.value.session === id) {
      state.value.session = undefined;
    }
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

  // Straight to an entry of the active tab's history, which stays as it is
  function goTo(index: number) {
    if (Number.isInteger(index) && index >= 0 && index < active.value.history.length) {
      active.value.at = index;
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
    tabs,
    active,
    urlOf,
    titleOf,
    add,
    duplicate,
    select,
    close,
    closeAll,
    reorder,
    navigate,
    replace,
    canGoBack,
    canGoForward,
    back,
    forward,
    goTo,
    setTitle,
    sessions,
    session,
    saveSession,
    loadSession,
    deleteSession
  };
}
