import { nextTick } from 'vue';
import { HISTORY_LIMIT, TABS_STORAGE_KEY, useApiTabs } from '../useApiTabs';

const seed = (value: unknown) => sessionStorage.setItem(TABS_STORAGE_KEY, typeof value === 'string' ? value : JSON.stringify(value));
const stored = () => JSON.parse(sessionStorage.getItem(TABS_STORAGE_KEY) as string);

const tab = (id: string, history = [`/v1/${ id }`], at = 0) => ({
  id, history, at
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

      expect(HISTORY_LIMIT).toStrictEqual(50);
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
});
