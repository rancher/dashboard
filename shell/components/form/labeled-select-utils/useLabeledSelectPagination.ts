/**
 * composable to provide pagination support to LabeledSelect
 */
import {
  ref, computed, ComputedRef, Ref, PropType
} from 'vue';
import { useStore } from 'vuex';
import { debounce } from 'lodash';
import { LabelSelectPaginateFn, LABEL_SELECT_NOT_OPTION_KINDS, LABEL_SELECT_KINDS } from '@shell/types/components/labeledSelect';

interface LabeledSelectPaginationProps {
  paginate?: LabelSelectPaginateFn | null;
  inStore?: string;
  resourceType?: string | null;
  context?: string | null;
  options?: Array<any>;
}

interface UseLabeledSelectPagination {
  canPaginate: ComputedRef<boolean>;
  canLoadMore: ComputedRef<boolean>;
  optionCounts: ComputedRef<string>;
  _options: ComputedRef<any[]>;
  pages: Ref<number>;
  totalResults: Ref<number>;
  paginating: Ref<boolean>;
  loadMore: () => void;
  /**
   * Fetch the first page when the select is first opened. Later calls do nothing, the results already loaded are kept
   *
   * @param pageSize - number of items per page (at least 10), fixed until the filter changes
   */
  openPagination: (pageSize: number) => void;
  /**
   * Filter the results, starting again from the first page
   *
   * @param filter - text to filter by
   * @param pageSize - optional new number of items per page (at least 10)
   */
  setPaginationFilter: (filter: string, pageSize?: number) => void;
}

/**
 * Smallest number of items requested per page
 */
const LABELED_SELECT_MIN_PAGE_SIZE = 10;

export const labeledSelectPaginationProps = {
  paginate: {
    default: null,
    type:    Function as PropType<LabelSelectPaginateFn>,
  },

  inStore: {
    type:    String,
    default: 'cluster',
  },

  context: {
    type:    String,
    default: null,
  },

  /**
   * Resource to show
  */
  resourceType: {
    type:    String,
    default: null,
  },
};

export const useLabeledSelectPagination = (props: LabeledSelectPaginationProps): UseLabeledSelectPagination => {
  const store = useStore();

  // Internal
  const currentPage = ref(1);
  const search = ref('');
  const pageSize = ref(LABELED_SELECT_MIN_PAGE_SIZE);
  const pages = ref(0);
  let opened = false;
  let requestId = 0;

  // External
  const page = ref<any[]>([]);
  const totalResults = ref(0);
  const paginating = ref(false);

  const canPaginate = computed(() => {
    return !!props.paginate && !!props.resourceType && store.getters[`${ props.inStore }/paginationEnabled`]({ id: props.resourceType, context: props.context });
  });

  const _options = computed(() => canPaginate.value ? page.value : (props.options || []));

  const canLoadMore = computed(() => pages.value > currentPage.value);

  const optionsInPage = computed(() => {
    // Number of genuine options (not groups, dividers, etc)
    return canPaginate.value ? _options.value.filter((o: any) => {
      return o.kind !== LABEL_SELECT_KINDS.NONE && !LABEL_SELECT_NOT_OPTION_KINDS.includes(o.kind);
    }).length : 0;
  });

  const optionCounts = computed(() => {
    if (!canPaginate.value || optionsInPage.value === totalResults.value) {
      return '';
    }

    return store.getters['i18n/t']('labelSelect.pagination.counts', {
      count:      optionsInPage.value,
      totalCount: totalResults.value
    });
  });

  const requestPagination = async(resetPage = false) => {
    paginating.value = true;

    const id = ++requestId;
    const { page: p, pages: pg, total } = await (props.paginate as LabelSelectPaginateFn)({
      resetPage,
      pageContent: page.value || [],
      page:        currentPage.value,
      filter:      search.value,
      pageSize:    pageSize.value,
    });

    // A newer request (e.g. a new filter) replaces this one's results
    if (id !== requestId) {
      return;
    }

    page.value = p;
    pages.value = pg || 0;
    totalResults.value = total || 0;
    paginating.value = false;
  };

  const debouncedRequestPagination = debounce(requestPagination, 700);

  const setPaginationFilter = (filter: string, newPageSize?: number) => {
    paginating.value = true; // Do this before debounce
    requestId++; // Drop any response still due for the previous filter
    currentPage.value = 1;
    search.value = filter;

    if (newPageSize) {
      pageSize.value = Math.max(LABELED_SELECT_MIN_PAGE_SIZE, newPageSize);
    }

    debouncedRequestPagination(true);
  };

  const loadMore = () => {
    if (paginating.value || !canLoadMore.value) {
      return;
    }

    currentPage.value++;
    requestPagination();
  };

  const openPagination = (newPageSize: number) => {
    if (opened || !canPaginate.value) {
      return;
    }

    opened = true;
    pageSize.value = Math.max(LABELED_SELECT_MIN_PAGE_SIZE, newPageSize);
    requestPagination(true);
  };

  return {
    canPaginate,
    canLoadMore,
    optionCounts,
    _options,
    pages,
    totalResults,
    paginating,
    loadMore,
    openPagination,
    setPaginationFilter,
  };
};
