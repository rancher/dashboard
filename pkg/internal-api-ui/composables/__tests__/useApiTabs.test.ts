import { effectScope, nextTick } from 'vue';
import { SESSIONS_STORAGE_KEY, TABS_STORAGE_KEY, useApiTabs } from '../useApiTabs';
import { HISTORY_LIMIT } from '../useApiHistory';

const seed = (value: unknown) => sessionStorage.setItem(TABS_STORAGE_KEY, typeof value === 'string' ? value : JSON.stringify(value));
const stored = () => JSON.parse(sessionStorage.getItem(TABS_STORAGE_KEY) as string);

const seedSessions = (value: unknown) => localStorage.setItem(SESSIONS_STORAGE_KEY, typeof value === 'string' ? value : JSON.stringify(value));
const storedSessions = () => JSON.parse(localStorage.getItem(SESSIONS_STORAGE_KEY) as string);

const tab = (id: string, history = [`/v1/${ id }`], at = 0) => ({
  id, history, at
});

/** A saved session of the given tabs, the first active */
const session = (id: string, name: string, tabs = [tab(`${ id }-1`)]) => ({
  id, name, tabs, active: tabs[0].id
});

/** A composable with the given tabs: `a` (active), `b`, `c` */
function withTabs() {
  seed({ tabs: [tab('a'), tab('b'), tab('c')], active: 'a' });

  return useApiTabs();
}

describe('composable: useApiTabs', () => {
  let info: jest.SpyInstance;

  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    info = jest.spyOn(console, 'info').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('reading', () => {
    it('should start with one active root tab when nothing is stored', () => {
      const { tabs, active, urlOf } = useApiTabs();

      expect(tabs.value).toHaveLength(1);
      expect(tabs.value[0].history).toStrictEqual(['']);
      expect(active.value.id).toStrictEqual(tabs.value[0].id);
      expect(urlOf(active.value)).toStrictEqual('');
    });

    it('should read back stored tabs with their active one', () => {
      seed({ tabs: [tab('a'), tab('b', ['/v1/x', '/v1/y'], 1)], active: 'b' });

      const { tabs, active, urlOf } = useApiTabs();

      expect(tabs.value.map((t) => t.id)).toStrictEqual(['a', 'b']);
      expect(active.value.id).toStrictEqual('b');
      expect(urlOf(active.value)).toStrictEqual('/v1/y');
    });

    it('should make the first tab active when the stored active one is unknown', async() => {
      seed({ tabs: [tab('a'), tab('b')], active: 'nope' });

      const { active, add } = useApiTabs();

      expect(active.value.id).toStrictEqual('a');

      // Added after the first tab, and written with it as the active one
      add('/v1/new', false);
      await nextTick();

      expect(stored().active).toStrictEqual('a');
    });

    it.each([
      ['bad JSON', '{nope'],
      ['a non-array', { tabs: 'a', active: 'a' }],
      ['an empty list', { tabs: [], active: 'a' }],
      ['a tab with no history', { tabs: [{ id: 'a', at: 0 }], active: 'a' }],
      ['a tab with an empty history', { tabs: [tab('a', [])], active: 'a' }],
      ['a tab with a string-less history', { tabs: [tab('a', [1 as any])], active: 'a' }],
      ['a tab with `at` past its history', { tabs: [tab('a', ['/v1/a'], 1)], active: 'a' }],
      ['a tab with a negative `at`', { tabs: [tab('a', ['/v1/a'], -1)], active: 'a' }],
    ])('should start with one root tab for %s', (_, value) => {
      seed(value);

      const { tabs, urlOf } = useApiTabs();

      expect(tabs.value).toHaveLength(1);
      expect(urlOf(tabs.value[0])).toStrictEqual('');
    });

    it('should start with one root tab, logging, when sessionStorage throws', () => {
      const error = new Error('denied');

      jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
        throw error;
      });

      const { tabs, urlOf } = useApiTabs();

      expect(tabs.value).toHaveLength(1);
      expect(urlOf(tabs.value[0])).toStrictEqual('');
      expect(info).toHaveBeenCalledWith(expect.any(String), error);
    });

    it('should start with one root tab, logging, when the stored JSON does not parse', () => {
      seed('{nope');

      useApiTabs();

      expect(info).toHaveBeenCalledWith(expect.any(String), expect.any(SyntaxError));
    });
  });

  describe('writing', () => {
    it('should write every change to storage as JSON', async() => {
      const { tabs, active, add } = withTabs();

      add('/v1/new');
      await nextTick();

      expect(stored()).toStrictEqual({ tabs: JSON.parse(JSON.stringify(tabs.value)), active: active.value.id });
      expect(stored().tabs.map((t: any) => t.history[0])).toStrictEqual(['/v1/a', '/v1/new', '/v1/b', '/v1/c']);
    });

    it('should not throw, and log, when setItem throws', async() => {
      const error = new Error('full');
      const { add } = withTabs();

      jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw error;
      });

      expect(() => add('/v1/new')).not.toThrow();
      await nextTick();

      expect(info).toHaveBeenCalledWith(expect.any(String), error);
    });
  });

  describe('add and select', () => {
    it('should put a new tab after the active one and select it', () => {
      const {
        tabs, active, add, urlOf
      } = withTabs();

      add('/v1/new');

      expect(tabs.value.map((t) => t.history[0])).toStrictEqual(['/v1/a', '/v1/new', '/v1/b', '/v1/c']);
      expect(urlOf(active.value)).toStrictEqual('/v1/new');
    });

    it('should add a root tab without a url', () => {
      const { active, add, urlOf } = withTabs();

      add();

      expect(urlOf(active.value)).toStrictEqual('');
    });

    it('should not select a tab added with select false', () => {
      const { tabs, active, add } = withTabs();

      add('/v1/new', false);

      expect(tabs.value).toHaveLength(4);
      expect(tabs.value[1].history).toStrictEqual(['/v1/new']);
      expect(active.value.id).toStrictEqual('a');
    });

    it('should select a known tab', () => {
      const { active, select } = withTabs();

      select('c');

      expect(active.value.id).toStrictEqual('c');
    });

    it('should do nothing when selecting an unknown tab', () => {
      const { active, select } = withTabs();

      select('c');
      select('nope');

      expect(active.value.id).toStrictEqual('c');
    });
  });

  describe('close', () => {
    it('should make the next tab active when the active one is closed', () => {
      const { tabs, active, close } = withTabs();

      close('a');

      expect(tabs.value.map((t) => t.id)).toStrictEqual(['b', 'c']);
      expect(active.value.id).toStrictEqual('b');
    });

    it('should make the next tab active when the active middle one is closed', () => {
      const { active, select, close } = withTabs();

      select('b');
      close('b');

      expect(active.value.id).toStrictEqual('c');
    });

    it('should make the previous tab active when the active last one is closed', () => {
      const { active, select, close } = withTabs();

      select('c');
      close('c');

      expect(active.value.id).toStrictEqual('b');
    });

    it('should keep the active tab when another is closed', () => {
      const {
        tabs, active, select, close
      } = withTabs();

      select('c');
      close('a');

      expect(tabs.value.map((t) => t.id)).toStrictEqual(['b', 'c']);
      expect(active.value.id).toStrictEqual('c');
    });

    it('should leave one root tab when the only tab is closed', () => {
      seed({ tabs: [tab('a')], active: 'a' });

      const {
        tabs, active, close, urlOf
      } = useApiTabs();

      close('a');

      expect(tabs.value).toHaveLength(1);
      expect(tabs.value[0].id).not.toStrictEqual('a');
      expect(urlOf(active.value)).toStrictEqual('');
    });

    it('should do nothing for an unknown id', () => {
      const { tabs, active, close } = withTabs();

      close('nope');

      expect(tabs.value).toHaveLength(3);
      expect(active.value.id).toStrictEqual('a');
    });

    it('should leave one root tab on closeAll', () => {
      const {
        tabs, active, closeAll, urlOf
      } = withTabs();

      closeAll();

      expect(tabs.value).toHaveLength(1);
      expect(urlOf(active.value)).toStrictEqual('');
    });
  });

  describe('navigate', () => {
    it('should append the url to the active tab and move to it', () => {
      const { active, navigate, urlOf } = withTabs();

      navigate('/v1/next');

      expect(active.value.history).toStrictEqual(['/v1/a', '/v1/next']);
      expect(active.value.at).toStrictEqual(1);
      expect(urlOf(active.value)).toStrictEqual('/v1/next');
    });

    it('should drop the forward entries after going back', () => {
      const { active, navigate, back } = withTabs();

      navigate('/v1/one');
      navigate('/v1/two');
      back();
      back();
      navigate('/v1/other');

      expect(active.value.history).toStrictEqual(['/v1/a', '/v1/other']);
      expect(active.value.at).toStrictEqual(1);
    });

    it('should do nothing for the url it is on', () => {
      const { active, navigate } = withTabs();

      navigate('/v1/a');

      expect(active.value.history).toStrictEqual(['/v1/a']);
    });

    it('should drop the oldest entries past the history limit', () => {
      const { active, navigate } = withTabs();

      for (let i = 0; i < HISTORY_LIMIT + 5; i++) {
        navigate(`/v1/n${ i }`);
      }

      expect(active.value.history).toHaveLength(HISTORY_LIMIT);
      expect(active.value.history[0]).toStrictEqual('/v1/n5');
      expect(active.value.history[HISTORY_LIMIT - 1]).toStrictEqual(`/v1/n${ HISTORY_LIMIT + 4 }`);
      expect(active.value.at).toStrictEqual(HISTORY_LIMIT - 1);
    });

    it('should keep titles only for the urls left in the history', () => {
      const { active, navigate, setTitle } = withTabs();

      setTitle('A');
      navigate('/v1/one');
      setTitle('One');

      expect(active.value.titles).toStrictEqual({ '/v1/a': 'A', '/v1/one': 'One' });

      for (let i = 0; i < HISTORY_LIMIT; i++) {
        navigate(`/v1/n${ i }`);
      }

      expect(active.value.titles).toStrictEqual({});
    });
  });

  describe('replace', () => {
    it('should overwrite the current entry with no new one', () => {
      const {
        active, navigate, replace, urlOf
      } = withTabs();

      navigate('/v1/one');
      replace('/v1/one?pagesize=5');

      expect(active.value.history).toStrictEqual(['/v1/a', '/v1/one?pagesize=5']);
      expect(urlOf(active.value)).toStrictEqual('/v1/one?pagesize=5');
    });

    it('should still show the url the active tab was asked for once it is reworded', () => {
      const { navigate, replace, shows } = withTabs();

      navigate('/v1/one');
      replace('/v1/one?pagesize=5');

      expect(shows('/v1/one')).toStrictEqual(true);
    });

    it('should keep what a reworded url was asked for with the tab, so it lasts a reload', async() => {
      const { navigate, replace } = withTabs();

      navigate('/v1/one');
      replace('/v1/one?pagesize=5');
      await nextTick();

      expect(stored().tabs[0].asked).toStrictEqual({ '/v1/one?pagesize=5': '/v1/one' });
    });
  });

  describe('back and forward', () => {
    it('should move within the history', () => {
      const {
        active, navigate, back, forward, urlOf
      } = withTabs();

      navigate('/v1/one');
      navigate('/v1/two');
      back();

      expect(active.value.at).toStrictEqual(1);
      expect(urlOf(active.value)).toStrictEqual('/v1/one');

      forward();

      expect(urlOf(active.value)).toStrictEqual('/v1/two');
    });

    it('should not move past the ends', () => {
      const {
        active, navigate, back, forward
      } = withTabs();

      back();

      expect(active.value.at).toStrictEqual(0);

      navigate('/v1/one');
      forward();

      expect(active.value.at).toStrictEqual(1);
    });

    it('should report canGoBack and canGoForward at the ends', () => {
      const {
        navigate, back, canGoBack, canGoForward
      } = withTabs();

      expect([canGoBack.value, canGoForward.value]).toStrictEqual([false, false]);

      navigate('/v1/one');

      expect([canGoBack.value, canGoForward.value]).toStrictEqual([true, false]);

      back();

      expect([canGoBack.value, canGoForward.value]).toStrictEqual([false, true]);
    });
  });

  describe('titles', () => {
    it('should store the title for the active tab\'s current url', () => {
      const { active, setTitle, titleOf } = withTabs();

      setTitle('Title A');

      expect(active.value.titles).toStrictEqual({ '/v1/a': 'Title A' });
      expect(titleOf(active.value)).toStrictEqual('Title A');
    });

    it('should leave the stored title for an empty one', () => {
      const { active, setTitle, titleOf } = withTabs();

      setTitle('Title A');
      setTitle('');
      setTitle(undefined);

      expect(titleOf(active.value)).toStrictEqual('Title A');
    });

    it('should give no title for a url without one', () => {
      const {
        active, navigate, setTitle, titleOf
      } = withTabs();

      setTitle('Title A');
      navigate('/v1/one');

      expect(titleOf(active.value)).toBeUndefined();
    });

    it('should give the title of the url the tab is on after going back', () => {
      const {
        active, navigate, setTitle, back, titleOf
      } = withTabs();

      setTitle('Title A');
      navigate('/v1/one');
      setTitle('Title One');
      back();

      expect(titleOf(active.value)).toStrictEqual('Title A');
    });
  });

  describe('saved sessions', () => {
    describe('reading', () => {
      it('should start with none when nothing is saved', () => {
        expect(useApiTabs().sessions.value).toStrictEqual([]);
      });

      it('should read back the sessions in localStorage', () => {
        seedSessions([session('s1', 'One'), session('s2', 'Two')]);

        expect(useApiTabs().sessions.value.map((s) => s.name)).toStrictEqual(['One', 'Two']);
      });

      it.each([
        ['one with no id', {
          name: 'x', tabs: [tab('a')], active: 'a'
        }],
        ['one with no name', {
          id: 's', tabs: [tab('a')], active: 'a'
        }],
        ['one with no tabs', {
          id: 's', name: 'x', tabs: [], active: 'a'
        }],
        ['one with a tab that is not one', {
          id: 's', name: 'x', tabs: [{ id: 'a' }], active: 'a'
        }],
        ['one with no active tab', {
          id: 's', name: 'x', tabs: [tab('a')]
        }],
        ['a string', 'nope'],
      ])('should leave out %s', (_, invalid) => {
        seedSessions([session('s1', 'One'), invalid]);

        expect(useApiTabs().sessions.value.map((s) => s.id)).toStrictEqual(['s1']);
      });

      it('should have none, without logging, for JSON that is not an array', () => {
        seedSessions({ id: 's1' });

        expect(useApiTabs().sessions.value).toStrictEqual([]);
        expect(info).not.toHaveBeenCalled();
      });

      it('should have none, logging, for JSON that does not parse', () => {
        seedSessions('{nope');

        expect(useApiTabs().sessions.value).toStrictEqual([]);
        expect(info).toHaveBeenCalledWith(expect.stringContaining('sessions'), expect.any(SyntaxError));
      });

      it('should have none, logging, when localStorage throws', () => {
        const error = new Error('denied');

        jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
          throw error;
        });

        expect(useApiTabs().sessions.value).toStrictEqual([]);
        expect(info).toHaveBeenCalledWith(expect.stringContaining('sessions'), error);
      });
    });

    describe('writing', () => {
      it('should keep a saved session in localStorage', async() => {
        const { saveSession } = withTabs();

        saveSession('Work', true);
        await nextTick();

        expect(storedSessions().map((s: any) => s.name)).toStrictEqual(['Work']);
        expect(localStorage.getItem(TABS_STORAGE_KEY)).toBeNull();
      });

      it('should not throw, and log, when setItem throws for the sessions', async() => {
        const error = new Error('full');
        const { saveSession } = withTabs();

        jest.spyOn(Storage.prototype, 'setItem').mockImplementation((key: string) => {
          if (key === SESSIONS_STORAGE_KEY) {
            throw error;
          }
        });

        expect(() => saveSession('Work', true)).not.toThrow();
        await nextTick();

        expect(info).toHaveBeenCalledWith(expect.stringContaining('sessions'), error);
      });
    });

    describe('another browser tab', () => {
      const change = (key: string | null) => {
        window.dispatchEvent(new StorageEvent('storage', { key }));
      };

      it('should read the sessions again when they change there', () => {
        seedSessions([session('s1', 'One')]);

        const { sessions } = useApiTabs();

        seedSessions([session('s1', 'One'), session('s2', 'Two')]);
        change(SESSIONS_STORAGE_KEY);

        expect(sessions.value.map((s) => s.name)).toStrictEqual(['One', 'Two']);
      });

      it('should leave the sessions alone for another key', () => {
        seedSessions([session('s1', 'One')]);

        const { sessions } = useApiTabs();

        seedSessions([session('s1', 'One'), session('s2', 'Two')]);
        change('something-else');

        expect(sessions.value.map((s) => s.name)).toStrictEqual(['One']);
      });

      it('should leave the sessions alone for a storage event with no key', () => {
        seedSessions([session('s1', 'One')]);

        const { sessions } = useApiTabs();

        seedSessions([session('s1', 'One'), session('s2', 'Two')]);
        change(null);

        expect(sessions.value.map((s) => s.name)).toStrictEqual(['One']);
      });

      it('should stop listening when the scope stops', () => {
        seedSessions([session('s1', 'One')]);

        const scope = effectScope();
        const { sessions } = scope.run(() => useApiTabs())!;

        scope.stop();
        seedSessions([session('s1', 'One'), session('s2', 'Two')]);
        change(SESSIONS_STORAGE_KEY);

        expect(sessions.value.map((s) => s.name)).toStrictEqual(['One']);
      });
    });

    describe('saveSession', () => {
      it('should add a session of a copy of the open tabs and the active one, and bind them to it', () => {
        seed({ tabs: [tab('a'), tab('b')], active: 'b' });

        const {
          tabs, sessions, session: bound, saveSession
        } = useApiTabs();

        saveSession('Work', true);

        expect(sessions.value).toHaveLength(1);
        expect(sessions.value[0]).toStrictEqual({
          id: expect.any(String), name: 'Work', tabs: [tab('a'), tab('b')], active: 'b'
        });
        expect(bound.value?.id).toStrictEqual(sessions.value[0].id);
        expect(tabs.value.map((t) => t.id)).toStrictEqual(['a', 'b']);
      });

      it('should keep the session\'s tabs apart from the open ones', () => {
        const { tabs, sessions, saveSession } = withTabs();

        saveSession('Work', true);

        expect(sessions.value[0].tabs[0]).not.toBe(tabs.value[0]);
      });

      it('should store the binding with the tabs', async() => {
        const { sessions, saveSession } = withTabs();

        saveSession('Work', true);
        await nextTick();

        expect(stored().session).toStrictEqual(sessions.value[0].id);
      });

      it('should bind one root tab, dropping the open ones, when not keeping them', async() => {
        const {
          tabs, active, sessions, session: bound, saveSession, urlOf
        } = withTabs();

        saveSession('Fresh', false);
        await nextTick();

        expect(tabs.value).toHaveLength(1);
        expect(urlOf(active.value)).toStrictEqual('');
        expect(tabs.value[0].id).not.toStrictEqual('a');
        expect(bound.value?.id).toStrictEqual(sessions.value[0].id);
        expect(storedSessions()[0].tabs.map((t: any) => t.id)).toStrictEqual([tabs.value[0].id]);
        expect(storedSessions()[0].active).toStrictEqual(active.value.id);
      });

      it('should add to the sessions already saved', () => {
        seedSessions([session('s1', 'One')]);

        const { sessions, saveSession } = withTabs();

        saveSession('Two', true);

        expect(sessions.value.map((s) => s.name)).toStrictEqual(['One', 'Two']);
      });
    });

    describe('a bound session', () => {
      const bind = async() => {
        const tabsApi = withTabs();

        tabsApi.saveSession('Work', true);
        await nextTick();

        return tabsApi;
      };

      it('should follow a navigate', async() => {
        const { navigate } = await bind();

        navigate('/v1/z');
        await nextTick();

        expect(storedSessions()[0].tabs[0].history).toStrictEqual(['/v1/a', '/v1/z']);
      });

      it('should follow an add', async() => {
        const { add } = await bind();

        add('/v1/new');
        await nextTick();

        expect(storedSessions()[0].tabs.map((t: any) => t.history[0])).toStrictEqual(['/v1/a', '/v1/new', '/v1/b', '/v1/c']);
      });

      it('should follow a select, with the active tab', async() => {
        const { select } = await bind();

        select('c');
        await nextTick();

        expect(storedSessions()[0].active).toStrictEqual('c');
      });

      it('should follow a close', async() => {
        const { close } = await bind();

        close('b');
        await nextTick();

        expect(storedSessions()[0].tabs.map((t: any) => t.id)).toStrictEqual(['a', 'c']);
      });

      it('should follow it in its own sessions list', async() => {
        const { navigate, session: bound } = await bind();

        navigate('/v1/z');
        await nextTick();

        expect(bound.value?.tabs[0].history).toStrictEqual(['/v1/a', '/v1/z']);
      });

      it('should write a copy, not the open tabs themselves', async() => {
        const { tabs, session: bound, navigate } = await bind();

        navigate('/v1/z');
        await nextTick();

        expect(bound.value?.tabs[0]).not.toBe(tabs.value[0]);
      });

      it('should leave the other sessions as they are', async() => {
        seedSessions([session('s1', 'One')]);

        const { saveSession, navigate } = withTabs();

        saveSession('Work', true);
        await nextTick();
        navigate('/v1/z');
        await nextTick();

        expect(storedSessions()[0]).toStrictEqual(session('s1', 'One'));
      });
    });

    describe('with no session bound', () => {
      it('should write no sessions as the tabs change', async() => {
        const { navigate, add, select } = withTabs();

        navigate('/v1/z');
        add('/v1/new');
        select('b');
        await nextTick();

        expect(localStorage.getItem(SESSIONS_STORAGE_KEY)).toBeNull();
      });

      it('should leave the saved sessions as they are as the tabs change', async() => {
        seedSessions([session('s1', 'One')]);

        const { navigate } = withTabs();

        navigate('/v1/z');
        await nextTick();

        expect(storedSessions()).toStrictEqual([session('s1', 'One')]);
      });
    });

    describe('loadSession', () => {
      const saved = session('s1', 'One', [tab('x'), tab('y', ['/v1/y', '/v1/yy'], 1)]);

      it('should replace the tabs and the active one with the session\'s, and bind it', () => {
        seedSessions([{ ...saved, active: 'y' }]);

        const {
          tabs, active, session: bound, loadSession, urlOf
        } = withTabs();

        loadSession('s1');

        expect(tabs.value.map((t) => t.id)).toStrictEqual(['x', 'y']);
        expect(active.value.id).toStrictEqual('y');
        expect(urlOf(active.value)).toStrictEqual('/v1/yy');
        expect(bound.value?.id).toStrictEqual('s1');
      });

      it('should open a copy, so the open tabs are not the session\'s objects', () => {
        seedSessions([saved]);

        const { tabs, sessions, loadSession } = withTabs();

        loadSession('s1');

        expect(tabs.value[0]).not.toBe(sessions.value[0].tabs[0]);
        expect(tabs.value[0]).toStrictEqual(sessions.value[0].tabs[0]);
      });

      it('should do nothing for an unknown id', () => {
        seedSessions([saved]);

        const {
          tabs, active, session: bound, loadSession
        } = withTabs();

        loadSession('nope');

        expect(tabs.value.map((t) => t.id)).toStrictEqual(['a', 'b', 'c']);
        expect(active.value.id).toStrictEqual('a');
        expect(bound.value).toBeUndefined();
      });
    });

    describe('deleteSession', () => {
      it('should remove it from the sessions and from localStorage', () => {
        seedSessions([session('s1', 'One'), session('s2', 'Two')]);

        const { sessions, deleteSession } = withTabs();

        deleteSession('s1');

        expect(sessions.value.map((s) => s.id)).toStrictEqual(['s2']);
        expect(storedSessions().map((s: any) => s.id)).toStrictEqual(['s2']);
      });

      it('should keep the open tabs, unbound, when it is the bound one', async() => {
        const {
          tabs, sessions, session: bound, saveSession, deleteSession
        } = withTabs();

        saveSession('Work', true);
        await nextTick();
        deleteSession(sessions.value[0].id);
        await nextTick();

        expect(tabs.value.map((t) => t.id)).toStrictEqual(['a', 'b', 'c']);
        expect(bound.value).toBeUndefined();
        expect(stored().session).toBeUndefined();
      });

      it('should keep the binding when it is another', async() => {
        seedSessions([session('s1', 'One')]);

        const { session: bound, saveSession, deleteSession } = withTabs();

        saveSession('Work', true);
        await nextTick();
        deleteSession('s1');

        expect(bound.value?.name).toStrictEqual('Work');
      });

      it('should do nothing for an unknown id', () => {
        seedSessions([session('s1', 'One')]);

        const { sessions, deleteSession } = withTabs();

        deleteSession('nope');

        expect(sessions.value.map((s) => s.id)).toStrictEqual(['s1']);
      });
    });

    describe('the binding across a reload', () => {
      it('should be read back from the stored tabs', async() => {
        const { sessions, saveSession } = withTabs();

        saveSession('Work', true);
        await nextTick();

        expect(useApiTabs().session.value?.id).toStrictEqual(sessions.value[0].id);
      });

      it('should be none for a session no longer saved', () => {
        seed({
          tabs: [tab('a')], active: 'a', session: 'gone'
        });
        seedSessions([session('s1', 'One')]);

        expect(useApiTabs().session.value).toBeUndefined();
      });
    });

    describe('closing', () => {
      it('should leave one root tab in the same session on closeAll', async() => {
        const {
          tabs, session: bound, saveSession, closeAll, urlOf
        } = withTabs();

        saveSession('Work', true);
        await nextTick();

        const id = bound.value?.id;

        closeAll();
        await nextTick();

        expect(tabs.value).toHaveLength(1);
        expect(urlOf(tabs.value[0])).toStrictEqual('');
        expect(bound.value?.id).toStrictEqual(id);
        expect(storedSessions()[0].tabs.map((t: any) => t.id)).toStrictEqual([tabs.value[0].id]);
      });

      it('should leave one root tab in the same session when the last tab is closed', async() => {
        seed({ tabs: [tab('a')], active: 'a' });

        const {
          tabs, session: bound, saveSession, close, urlOf
        } = useApiTabs();

        saveSession('Work', true);
        await nextTick();

        const id = bound.value?.id;

        close('a');
        await nextTick();

        expect(tabs.value).toHaveLength(1);
        expect(urlOf(tabs.value[0])).toStrictEqual('');
        expect(bound.value?.id).toStrictEqual(id);
      });
    });
  });

  describe('duplicate', () => {
    const seedRich = () => seed({
      tabs:   [tab('a'), { ...tab('b', ['/v1/b', '/v1/bb', '/v1/bbb'], 1), titles: { '/v1/b': 'B', '/v1/bb': 'BB' } }, tab('c')],
      active: 'a'
    });

    it('should put a copy right after the tab', () => {
      seedRich();

      const { tabs, duplicate } = useApiTabs();

      duplicate('b');

      expect(tabs.value.map((t) => t.id)).toStrictEqual(['a', 'b', expect.any(String), 'c']);
    });

    it('should make the copy the active tab', () => {
      seedRich();

      const { tabs, active, duplicate } = useApiTabs();

      duplicate('b');

      expect(active.value.id).toStrictEqual(tabs.value[2].id);
    });

    it('should give the copy a new id', () => {
      seedRich();

      const { tabs, duplicate } = useApiTabs();

      duplicate('b');

      expect(tabs.value[2].id).not.toStrictEqual('b');
    });

    it('should copy the history, where it is and the titles', () => {
      seedRich();

      const { tabs, duplicate } = useApiTabs();

      duplicate('b');

      expect(tabs.value[2].history).toStrictEqual(['/v1/b', '/v1/bb', '/v1/bbb']);
      expect(tabs.value[2].at).toStrictEqual(1);
      expect(tabs.value[2].titles).toStrictEqual({ '/v1/b': 'B', '/v1/bb': 'BB' });
    });

    it('should leave the original as it was', () => {
      seedRich();

      const { tabs, duplicate } = useApiTabs();

      duplicate('b');

      expect(tabs.value[1]).toStrictEqual({
        id: 'b', history: ['/v1/b', '/v1/bb', '/v1/bbb'], at: 1, titles: { '/v1/b': 'B', '/v1/bb': 'BB' }
      });
    });

    it('should keep the copy\'s history and titles independent of the original\'s', () => {
      seedRich();

      const { tabs, duplicate } = useApiTabs();

      duplicate('b');
      tabs.value[2].history.push('/v1/more');
      tabs.value[2].titles!['/v1/b'] = 'Changed';

      expect(tabs.value[1].history).toStrictEqual(['/v1/b', '/v1/bb', '/v1/bbb']);
      expect(tabs.value[1].titles).toStrictEqual({ '/v1/b': 'B', '/v1/bb': 'BB' });
    });

    it('should do nothing for an unknown id', () => {
      seedRich();

      const { tabs, active, duplicate } = useApiTabs();

      duplicate('nope');

      expect(tabs.value.map((t) => t.id)).toStrictEqual(['a', 'b', 'c']);
      expect(active.value.id).toStrictEqual('a');
    });
  });

  describe('reorder', () => {
    it('should put the tabs in that order of ids', () => {
      const { tabs, reorder } = withTabs();

      reorder(['c', 'a', 'b']);

      expect(tabs.value.map((t) => t.id)).toStrictEqual(['c', 'a', 'b']);
    });

    it.each([
      [['c'], ['c', 'a', 'b']],
      [['b'], ['b', 'a', 'c']],
      [['c', 'b'], ['c', 'b', 'a']],
      [[], ['a', 'b', 'c']],
    ])('should keep the tabs %j leaves out, in their relative order, at the end: %j', (order, expected) => {
      const { tabs, reorder } = withTabs();

      reorder(order);

      expect(tabs.value.map((t) => t.id)).toStrictEqual(expected);
    });

    it('should ignore ids that are not tabs', () => {
      const { tabs, reorder } = withTabs();

      reorder(['nope', 'b', 'a', 'c', 'also-nope']);

      expect(tabs.value.map((t) => t.id)).toStrictEqual(['b', 'a', 'c']);
    });

    it('should keep the active tab', () => {
      const { active, reorder } = withTabs();

      reorder(['c', 'b', 'a']);

      expect(active.value.id).toStrictEqual('a');
    });

    it('should write the new order', async() => {
      const { reorder } = withTabs();

      reorder(['c', 'a', 'b']);
      await nextTick();

      expect(stored().tabs.map((t: any) => t.id)).toStrictEqual(['c', 'a', 'b']);
    });
  });

  describe('goTo', () => {
    const withHistory = () => {
      const tabsApi = withTabs();

      tabsApi.navigate('/v1/one');
      tabsApi.navigate('/v1/two');

      return tabsApi;
    };

    it('should move to an entry of the history', () => {
      const { active, goTo, urlOf } = withHistory();

      goTo(0);

      expect(active.value.at).toStrictEqual(0);
      expect(urlOf(active.value)).toStrictEqual('/v1/a');
    });

    it('should keep the history as it was, so it can go forward again', () => {
      const { active, goTo, canGoForward } = withHistory();

      goTo(0);

      expect(active.value.history).toStrictEqual(['/v1/a', '/v1/one', '/v1/two']);
      expect(canGoForward.value).toStrictEqual(true);

      goTo(2);

      expect(active.value.at).toStrictEqual(2);
    });

    it.each([
      ['past the end', 3],
      ['negative', -1],
      ['not an integer', 0.5],
      ['not a number', NaN],
    ])('should do nothing for an index %s', (_, index) => {
      const { active, goTo } = withHistory();

      goTo(1);
      goTo(index);

      expect(active.value.at).toStrictEqual(1);
    });
  });
});
