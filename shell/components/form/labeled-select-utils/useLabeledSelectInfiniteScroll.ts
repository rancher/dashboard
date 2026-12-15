/**
 * composable to load a paginated LabeledSelect's next page as its list is scrolled, keeping the list still as pages land
 */
import {
  nextTick, onBeforeUnmount, watch, ComputedRef, Ref, ShallowRef
} from 'vue';
import { useStore } from 'vuex';
import { announce } from '@shell/utils/aria-announce';

/**
 * The parts of a vue-select instance this composable reads and writes
 */
export interface LabeledSelectVueSelect {
  filteredOptions: unknown[];
  typeAheadPointer: number;
  getOptionKey: (option: unknown) => unknown;
  $refs: { dropdownMenu?: HTMLElement };
}

interface LabeledSelectInfiniteScrollOptions {
  canPaginate: ComputedRef<boolean>;
  canLoadMore: ComputedRef<boolean>;
  paginating: Ref<boolean>;
  optionCounts: ComputedRef<string>;
  totalResults: Ref<number>;
  loadMore: () => void;
  isOpen: Ref<boolean>;
  options: ComputedRef<unknown[]>;
  /**
   * The vue-select instance, once mounted
   */
  select: ShallowRef<LabeledSelectVueSelect | null>;
}

interface ListAnchor {
  key: unknown;
  offset: number;
  highlightedKey: unknown;
}

type KeydownHandler = (e: KeyboardEvent) => unknown;

interface UseLabeledSelectInfiniteScroll {
  /**
   * Template ref for a sentinel at the end of the list. Loads the next page when it scrolls into view
   *
   * @param el - the sentinel, or null when it's removed (the list closed, or every page is loaded)
   */
  observeSentinel: (el: unknown) => void;
  /**
   * Wrap vue-select's down key handler so that down on the last loaded option loads the next page
   *
   * @param down - the handler to wrap
   * @param vm - the vue-select instance the handler is for
   * @returns the wrapped handler
   */
  loadNextPageOnDown: (down: KeydownHandler, vm: LabeledSelectVueSelect) => KeydownHandler;
  /**
   * Stop a next page that's loading from being kept in place when it lands (e.g. a search replaces it)
   */
  cancelNextPage: () => void;
}

export const useLabeledSelectInfiniteScroll = ({
  canPaginate,
  canLoadMore,
  paginating,
  optionCounts,
  totalResults,
  loadMore,
  isOpen,
  options,
  select,
}: LabeledSelectInfiniteScrollOptions): UseLabeledSelectInfiniteScroll => {
  const store = useStore();

  let loadingNextPage = false;
  let nextPageRequested = false;
  let listAnchor: ListAnchor | null = null;
  let sentinel: HTMLElement | null = null;
  let observer: IntersectionObserver | null = null;

  // Load the next page, unless one is loading or there are none left
  const loadNextPage = () => {
    if (paginating.value || !canLoadMore.value) {
      return;
    }

    announce(store.getters['i18n/t']('labelSelect.pagination.loading'));
    loadingNextPage = true;
    nextPageRequested = true;
    loadMore();
  };

  const observeSentinel = (el: unknown) => {
    // A function ref is called on every render, not only when the element changes
    if (el === sentinel) {
      return;
    }

    observer?.disconnect();
    observer = null;
    sentinel = el instanceof HTMLElement ? el : null;

    if (!sentinel) {
      return;
    }

    observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        loadNextPage();
      }
    }, { root: sentinel.closest('[role="listbox"]') });
    observer.observe(sentinel);
  };

  const loadNextPageOnDown = (down: KeydownHandler, vm: LabeledSelectVueSelect): KeydownHandler => (e) => {
    const pointer = vm.typeAheadPointer;
    const res = down(e);

    if (canPaginate.value && vm.typeAheadPointer === pointer) {
      loadNextPage();
    }

    return res;
  };

  const cancelNextPage = () => {
    loadingNextPage = false;
    nextPageRequested = false;
  };

  /**
   * The option at the top of the open list, its distance from the list's top edge, and the highlighted option
   */
  const findListAnchor = (): ListAnchor | null => {
    const vs = select.value;
    const menu = vs?.$refs.dropdownMenu;

    if (!vs || !menu) {
      return null;
    }

    const menuTop = menu.getBoundingClientRect().top;
    const rows = Array.from(menu.querySelectorAll<HTMLElement>('.vs__dropdown-option'));
    const index = rows.findIndex((row) => row.getBoundingClientRect().bottom > menuTop);
    const highlighted = vs.filteredOptions[vs.typeAheadPointer];

    if (index < 0) {
      return null;
    }

    return {
      key:            vs.getOptionKey(vs.filteredOptions[index]),
      offset:         rows[index].offsetTop - menu.scrollTop,
      highlightedKey: highlighted ? vs.getOptionKey(highlighted) : undefined,
    };
  };

  const restoreListAnchor = (anchor: ListAnchor) => {
    const vs = select.value;
    const menu = vs?.$refs.dropdownMenu;

    if (!vs || !menu) {
      return;
    }

    const keys = vs.filteredOptions.map((option) => vs.getOptionKey(option));
    const row = menu.querySelectorAll<HTMLElement>('.vs__dropdown-option')[keys.indexOf(anchor.key)];

    if (anchor.highlightedKey !== undefined && keys.includes(anchor.highlightedKey)) {
      vs.typeAheadPointer = keys.indexOf(anchor.highlightedKey);
    }

    if (row) {
      const scrollTop = row.offsetTop - anchor.offset;

      menu.scrollTop = scrollTop;
      // Moving the highlight makes vue-select scroll it fully into view on the next update: keep the list where it was
      nextTick(() => {
        menu.scrollTop = scrollTop;
      });
    }
  };

  // Runs before vue-select gets the new options: it then moves the highlight to the first option and scrolls to it
  watch(options, () => {
    listAnchor = loadingNextPage ? findListAnchor() : null;
    loadingNextPage = false;
  }, { flush: 'pre' });

  watch(options, () => {
    if (listAnchor) {
      restoreListAnchor(listAnchor);
      listAnchor = null;
    }
  }, { flush: 'post' });

  watch(paginating, (isPaginating) => {
    if (isPaginating || !isOpen.value) {
      return;
    }

    if (optionCounts.value) {
      announce(optionCounts.value);
    } else if (nextPageRequested) {
      // The count is hidden once everything is loaded: say so, rather than leave "loading" unanswered
      announce(store.getters['i18n/t']('labelSelect.pagination.allLoaded', { count: totalResults.value }));
    }
    nextPageRequested = false;

    // The observer only reports the sentinel as it comes into or goes out of view, and can miss both happening between
    // two of its checks. Observe it again so it reports where it is now: still in view after a page that didn't push
    // it out, or back in view after a scroll while the page loaded
    nextTick(() => {
      if (sentinel) {
        observer?.unobserve(sentinel);
        observer?.observe(sentinel);
      }
    });
  });

  onBeforeUnmount(() => {
    observer?.disconnect();
  });

  return {
    observeSentinel,
    loadNextPageOnDown,
    cancelNextPage,
  };
};
