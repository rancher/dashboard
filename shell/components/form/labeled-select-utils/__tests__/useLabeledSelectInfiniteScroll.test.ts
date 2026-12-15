import {
  computed, defineComponent, h, nextTick, ref, shallowRef, watch, Ref
} from 'vue';
import { flushPromises, mount } from '@vue/test-utils';
import { useLabeledSelectInfiniteScroll, LabeledSelectVueSelect } from '@shell/components/form/labeled-select-utils/useLabeledSelectInfiniteScroll';
import { announce } from '@shell/utils/aria-announce';

jest.mock('@shell/utils/aria-announce', () => ({ announce: jest.fn() }));

jest.mock('vuex', () => ({ useStore: () => ({ getters: { 'i18n/t': (key: string, args?: object) => (args ? `${ key } ${ JSON.stringify(args) }` : key) } }) }));

interface Opt {
  id: string;
}

const isOpt = (o: unknown): o is Opt => typeof o === 'object' && o !== null && 'id' in o;

const opts = (...ids: string[]): Opt[] => ids.map((id) => ({ id }));

const ROW_HEIGHT = 20;
const ROW_COUNT = 10;

class MockIntersectionObserver {
  static instances: MockIntersectionObserver[] = [];
  observe = jest.fn();
  unobserve = jest.fn();
  disconnect = jest.fn();

  constructor(public callback: (entries: { isIntersecting: boolean }[]) => void, public options?: { root: Element | null }) {
    MockIntersectionObserver.instances.push(this);
  }
}

type Api = ReturnType<typeof useLabeledSelectInfiniteScroll>;

describe('composable: useLabeledSelectInfiniteScroll', () => {
  const originalObserver = global.IntersectionObserver;

  let canPaginateRef: ReturnType<typeof ref<boolean>>;
  let canLoadMoreRef: ReturnType<typeof ref<boolean>>;
  let paginating: Ref<boolean>;
  let optionCountsRef: ReturnType<typeof ref<string>>;
  let totalResults: Ref<number>;
  let isOpen: Ref<boolean>;
  let optionsRef: Ref<Opt[]>;
  let renderedOptions: Opt[];
  let loadMore: jest.Mock;
  let menu: HTMLElement;
  let fakeSelect: LabeledSelectVueSelect;
  let api: Api;
  let wrapper: ReturnType<typeof mount>;

  const mountComposable = () => {
    wrapper = mount(defineComponent({
      setup() {
        api = useLabeledSelectInfiniteScroll({
          canPaginate:  computed(() => !!canPaginateRef.value),
          canLoadMore:  computed(() => !!canLoadMoreRef.value),
          paginating,
          optionCounts: computed(() => optionCountsRef.value || ''),
          totalResults,
          loadMore,
          isOpen,
          options:      computed(() => optionsRef.value || []),
          select:       shallowRef(fakeSelect),
        });

        // vue-select gets the new options and moves the highlight to the first option as it renders (after the composable's pre watcher)
        watch(optionsRef, (newOptions) => {
          renderedOptions = newOptions || [];
          fakeSelect.typeAheadPointer = 0;
        }, { flush: 'pre' });

        return () => h('div');
      }
    }));
  };

  /**
   * A sentinel in a listbox
   */
  const buildSentinel = () => {
    const listbox = document.createElement('ul');
    const sentinel = document.createElement('li');

    listbox.setAttribute('role', 'listbox');
    listbox.appendChild(sentinel);

    return { listbox, sentinel };
  };

  beforeEach(() => {
    MockIntersectionObserver.instances = [];
    global.IntersectionObserver = MockIntersectionObserver as never;

    canPaginateRef = ref(true);
    canLoadMoreRef = ref(true);
    paginating = ref(false);
    optionCountsRef = ref('');
    totalResults = ref(30);
    isOpen = ref(true);
    optionsRef = ref(opts('a', 'b', 'c', 'd', 'e', 'f'));
    renderedOptions = optionsRef.value;
    loadMore = jest.fn();

    // Rows are fixed in the dom: which option a row shows follows the options
    menu = document.createElement('div');
    menu.getBoundingClientRect = () => ({ top: 0, bottom: 100 } as DOMRect);
    Object.defineProperty(menu, 'scrollTop', {
      value: 50, writable: true, configurable: true
    });

    for (let i = 0; i < ROW_COUNT; i++) {
      const row = document.createElement('li');

      row.className = 'vs__dropdown-option';
      Object.defineProperty(row, 'offsetTop', { value: i * ROW_HEIGHT });
      row.getBoundingClientRect = () => ({
        top:    i * ROW_HEIGHT - menu.scrollTop,
        bottom: i * ROW_HEIGHT + ROW_HEIGHT - menu.scrollTop
      } as DOMRect);
      menu.appendChild(row);
    }

    fakeSelect = {
      get filteredOptions() {
        return renderedOptions;
      },
      typeAheadPointer: 1,
      getOptionKey:     (option: unknown) => (isOpt(option) ? option.id : undefined),
      $refs:            { dropdownMenu: menu },
    };
  });

  afterEach(() => {
    wrapper?.unmount();
    global.IntersectionObserver = originalObserver;
    jest.clearAllMocks();
  });

  describe('sentinel', () => {
    it('should load the next page and announce it when the sentinel intersects', () => {
      mountComposable();
      const { sentinel } = buildSentinel();

      api.observeSentinel(sentinel);
      MockIntersectionObserver.instances[0].callback([{ isIntersecting: true }]);

      expect(loadMore).toHaveBeenCalledTimes(1);
      expect(announce).toHaveBeenCalledWith('labelSelect.pagination.loading');
    });

    it('should not load when the sentinel is not intersecting', () => {
      mountComposable();
      const { sentinel } = buildSentinel();

      api.observeSentinel(sentinel);
      MockIntersectionObserver.instances[0].callback([{ isIntersecting: false }]);

      expect(loadMore).toHaveBeenCalledTimes(0);
    });

    it('should not load or announce while paginating', () => {
      mountComposable();
      const { sentinel } = buildSentinel();

      paginating.value = true;
      api.observeSentinel(sentinel);
      MockIntersectionObserver.instances[0].callback([{ isIntersecting: true }]);

      expect(loadMore).toHaveBeenCalledTimes(0);
      expect(announce).toHaveBeenCalledTimes(0);
    });

    it('should not load or announce when there are no more pages', () => {
      mountComposable();
      const { sentinel } = buildSentinel();

      canLoadMoreRef.value = false;
      api.observeSentinel(sentinel);
      MockIntersectionObserver.instances[0].callback([{ isIntersecting: true }]);

      expect(loadMore).toHaveBeenCalledTimes(0);
      expect(announce).toHaveBeenCalledTimes(0);
    });

    it('should observe the sentinel with the listbox as root', () => {
      mountComposable();
      const { sentinel, listbox } = buildSentinel();

      api.observeSentinel(sentinel);

      expect(MockIntersectionObserver.instances[0].observe).toHaveBeenCalledWith(sentinel);
      expect(MockIntersectionObserver.instances[0].options).toStrictEqual({ root: listbox });
    });

    it('should disconnect when the sentinel is removed', () => {
      mountComposable();
      const { sentinel } = buildSentinel();

      api.observeSentinel(sentinel);
      api.observeSentinel(null);

      expect(MockIntersectionObserver.instances[0].disconnect).toHaveBeenCalledTimes(1);
      expect(MockIntersectionObserver.instances).toHaveLength(1);
    });

    it('should keep the same observer when called again with the same sentinel', () => {
      mountComposable();
      const { sentinel } = buildSentinel();

      api.observeSentinel(sentinel);
      api.observeSentinel(sentinel);

      expect(MockIntersectionObserver.instances).toHaveLength(1);
      expect(MockIntersectionObserver.instances[0].disconnect).not.toHaveBeenCalled();
    });

    it('should observe a new sentinel when it replaces the previous one', () => {
      mountComposable();
      const { sentinel: first } = buildSentinel();
      const { sentinel: second } = buildSentinel();

      api.observeSentinel(first);
      api.observeSentinel(second);

      expect(MockIntersectionObserver.instances).toHaveLength(2);
      expect(MockIntersectionObserver.instances[0].disconnect).toHaveBeenCalledTimes(1);
      expect(MockIntersectionObserver.instances[1].observe).toHaveBeenCalledWith(second);
    });

    it('should disconnect on unmount', () => {
      mountComposable();
      const { sentinel } = buildSentinel();

      api.observeSentinel(sentinel);
      wrapper.unmount();

      expect(MockIntersectionObserver.instances[0].disconnect).toHaveBeenCalledTimes(1);
    });
  });

  describe('when paginating finishes', () => {
    const finishPaginating = async() => {
      paginating.value = true;
      await flushPromises();
      paginating.value = false;
      await flushPromises();
    };

    it('should announce the option counts', async() => {
      mountComposable();
      optionCountsRef.value = '10 of 30';

      await finishPaginating();

      expect(announce).toHaveBeenCalledWith('10 of 30');
    });

    it('should not announce empty option counts', async() => {
      mountComposable();

      await finishPaginating();

      expect(announce).toHaveBeenCalledTimes(0);
    });

    it('should announce that every item is loaded when a next page leaves nothing more to load', async() => {
      mountComposable();
      const { sentinel } = buildSentinel();

      api.observeSentinel(sentinel);
      MockIntersectionObserver.instances[0].callback([{ isIntersecting: true }]);
      await finishPaginating();

      expect(announce).toHaveBeenLastCalledWith('labelSelect.pagination.allLoaded {"count":30}');
    });

    it('should not announce that every item is loaded after a next page was cancelled', async() => {
      mountComposable();
      const { sentinel } = buildSentinel();

      api.observeSentinel(sentinel);
      MockIntersectionObserver.instances[0].callback([{ isIntersecting: true }]);
      api.cancelNextPage();
      await finishPaginating();

      expect(announce).toHaveBeenCalledTimes(1);
      expect(announce).toHaveBeenCalledWith('labelSelect.pagination.loading');
    });

    it('should observe the sentinel again so the observer reports whether it is in view', async() => {
      mountComposable();
      const { sentinel } = buildSentinel();

      api.observeSentinel(sentinel);
      await finishPaginating();

      expect(MockIntersectionObserver.instances).toHaveLength(1);
      expect(MockIntersectionObserver.instances[0].unobserve).toHaveBeenCalledWith(sentinel);
      expect(MockIntersectionObserver.instances[0].observe).toHaveBeenNthCalledWith(2, sentinel);
    });

    it('should not observe again when there is no sentinel', async() => {
      mountComposable();
      const { sentinel } = buildSentinel();

      api.observeSentinel(sentinel);
      api.observeSentinel(null);
      await finishPaginating();

      expect(MockIntersectionObserver.instances[0].unobserve).not.toHaveBeenCalled();
      expect(MockIntersectionObserver.instances[0].observe).toHaveBeenCalledTimes(1);
    });

    it('should do nothing while closed', async() => {
      mountComposable();
      const { sentinel } = buildSentinel();

      optionCountsRef.value = '10 of 30';
      isOpen.value = false;
      api.observeSentinel(sentinel);
      await finishPaginating();

      expect(announce).toHaveBeenCalledTimes(0);
      expect(MockIntersectionObserver.instances[0].observe).toHaveBeenCalledTimes(1);
    });
  });

  describe('loadNextPageOnDown', () => {
    it('should load the next page when the pointer does not move', () => {
      mountComposable();
      const down = jest.fn();

      api.loadNextPageOnDown(down, fakeSelect)(new KeyboardEvent('keydown'));

      expect(loadMore).toHaveBeenCalledTimes(1);
    });

    it('should not load the next page when the pointer moves', () => {
      mountComposable();
      const down = jest.fn(() => {
        fakeSelect.typeAheadPointer++;
      });

      api.loadNextPageOnDown(down, fakeSelect)(new KeyboardEvent('keydown'));

      expect(loadMore).toHaveBeenCalledTimes(0);
    });

    it('should not load the next page when the select is not paginated', () => {
      mountComposable();
      canPaginateRef.value = false;

      api.loadNextPageOnDown(jest.fn(), fakeSelect)(new KeyboardEvent('keydown'));

      expect(loadMore).toHaveBeenCalledTimes(0);
    });

    it('should call the wrapped handler with the event and return its result', () => {
      mountComposable();
      const event = new KeyboardEvent('keydown');
      const down = jest.fn().mockReturnValue('result');

      const res = api.loadNextPageOnDown(down, fakeSelect)(event);

      expect(down).toHaveBeenCalledWith(event);
      expect(res).toStrictEqual('result');
    });
  });

  describe('keeping the list still as a page lands', () => {
    // Scrolled so row 2 ('c') is the top row, 10px above the list's top edge. The new page sorts in before it
    const loadNextPageViaSentinel = () => {
      const { sentinel } = buildSentinel();

      api.observeSentinel(sentinel);
      MockIntersectionObserver.instances[0].callback([{ isIntersecting: true }]);
    };

    it('should scroll the option that was at the top back to the same offset', async() => {
      mountComposable();
      loadNextPageViaSentinel();

      optionsRef.value = opts('n1', 'n2', 'a', 'b', 'c', 'd');
      await nextTick();

      // 'c' is now row 4 (offsetTop 80), previously row 2 (offsetTop 40) at offset -10
      expect(menu.scrollTop).toStrictEqual(90);
    });

    it('should put the highlight back on the highlighted option', async() => {
      mountComposable();
      loadNextPageViaSentinel();

      optionsRef.value = opts('n1', 'n2', 'a', 'b', 'c', 'd');
      await nextTick();

      expect(fakeSelect.typeAheadPointer).toStrictEqual(3);
    });

    it('should keep the scroll when vue-select scrolls the restored highlight into view', async() => {
      mountComposable();
      loadNextPageViaSentinel();

      // vue-select scrolls a highlight that's out of view into view after the highlight moves
      let pointer = fakeSelect.typeAheadPointer;

      Object.defineProperty(fakeSelect, 'typeAheadPointer', {
        get: () => pointer,
        set: (value: number) => {
          pointer = value;
          Promise.resolve().then(() => {
            menu.scrollTop = value * ROW_HEIGHT;
          });
        },
        configurable: true
      });

      optionsRef.value = opts('n1', 'n2', 'a', 'b', 'c', 'd');
      await flushPromises();

      expect(menu.scrollTop).toStrictEqual(90);
    });

    it('should not move the scroll or the highlight when options change without a next page', async() => {
      mountComposable();

      optionsRef.value = opts('n1', 'n2', 'a', 'b', 'c', 'd');
      await nextTick();

      expect(menu.scrollTop).toStrictEqual(50);
      expect(fakeSelect.typeAheadPointer).toStrictEqual(0);
    });

    it('should restore nothing after cancelNextPage', async() => {
      mountComposable();
      loadNextPageViaSentinel();
      api.cancelNextPage();

      optionsRef.value = opts('n1', 'n2', 'a', 'b', 'c', 'd');
      await nextTick();

      expect(menu.scrollTop).toStrictEqual(50);
      expect(fakeSelect.typeAheadPointer).toStrictEqual(0);
    });

    it('should only restore for the next page that landed, not a later options change', async() => {
      mountComposable();
      loadNextPageViaSentinel();

      optionsRef.value = opts('n1', 'n2', 'a', 'b', 'c', 'd');
      await flushPromises();
      menu.scrollTop = 50;
      optionsRef.value = opts('x', 'a', 'b', 'c', 'd');
      await nextTick();

      expect(menu.scrollTop).toStrictEqual(50);
    });
  });
});
