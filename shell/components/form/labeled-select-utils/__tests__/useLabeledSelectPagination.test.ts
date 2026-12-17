import { useLabeledSelectPagination } from '@shell/components/form/labeled-select-utils/useLabeledSelectPagination';

const MIN_PAGE_SIZE = 10;

const mockPaginationEnabled = jest.fn();

jest.mock('vuex', () => ({
  useStore: () => ({
    getters: {
      'cluster/paginationEnabled': (args: unknown) => mockPaginationEnabled(args),
      'i18n/t':                    (key: string) => key,
    }
  })
}));

interface PaginateResult {
  page: { label: string }[];
  pages: number;
  total: number;
}

const result = (labels: string[], pages = 1, total = labels.length): PaginateResult => ({
  page: labels.map((label) => ({ label })), pages, total
});

describe('composable: useLabeledSelectPagination', () => {
  let paginate: jest.Mock;

  const setup = (props = {}) => useLabeledSelectPagination({
    paginate,
    inStore:      'cluster',
    resourceType: 'configmap',
    context:      null,
    ...props
  });

  beforeEach(() => {
    jest.useFakeTimers();
    mockPaginationEnabled.mockReturnValue(true);
    paginate = jest.fn().mockResolvedValue(result(['a'], 3, 30));
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.clearAllMocks();
  });

  it('should not paginate on mount', () => {
    setup();

    expect(paginate).toHaveBeenCalledTimes(0);
  });

  describe('startPagination', () => {
    it('should request the first page once at the given page size', () => {
      const { startPagination } = setup();

      startPagination(25);

      expect(paginate).toHaveBeenCalledTimes(1);
      expect(paginate).toHaveBeenCalledWith({
        resetPage: true, pageContent: [], page: 1, filter: '', pageSize: 25
      });
    });

    it('should make no call on a second open and keep the loaded page', async() => {
      const { startPagination, _options } = setup();

      startPagination(25);
      await jest.runAllTimersAsync();
      startPagination(25);
      await jest.runAllTimersAsync();

      expect(paginate).toHaveBeenCalledTimes(1);
      expect(_options.value).toStrictEqual([{ label: 'a' }]);
    });

    it('should request the minimum page size when a smaller one is given', () => {
      const { startPagination } = setup();

      startPagination(3);

      expect(paginate).toHaveBeenCalledWith(expect.objectContaining({ page: 1, pageSize: MIN_PAGE_SIZE }));
    });

    it('should do nothing when pagination is not possible', () => {
      mockPaginationEnabled.mockReturnValue(false);
      const { startPagination } = setup();

      startPagination(25);

      expect(paginate).toHaveBeenCalledTimes(0);
    });
  });

  describe('setPaginationFilter', () => {
    it('should request page 1 with the filter and page size after the debounce', async() => {
      const { setPaginationFilter } = setup();

      setPaginationFilter('abc', 20);
      expect(paginate).toHaveBeenCalledTimes(0);

      await jest.advanceTimersByTimeAsync(700);

      expect(paginate).toHaveBeenCalledTimes(1);
      expect(paginate).toHaveBeenCalledWith({
        resetPage: true, pageContent: [], page: 1, filter: 'abc', pageSize: 20
      });
    });

    it('should keep the current page size when none is given', async() => {
      const { startPagination, setPaginationFilter } = setup();

      startPagination(25);
      await jest.runAllTimersAsync();
      paginate.mockClear();

      setPaginationFilter('abc');
      await jest.runAllTimersAsync();

      expect(paginate).toHaveBeenCalledWith(expect.objectContaining({ filter: 'abc', pageSize: 25 }));
    });

    it('should use the minimum page size when none was ever set', async() => {
      const { setPaginationFilter } = setup();

      setPaginationFilter('abc');
      await jest.runAllTimersAsync();

      expect(paginate).toHaveBeenCalledWith(expect.objectContaining({ pageSize: MIN_PAGE_SIZE }));
    });

    it('should use the minimum page size when a smaller one is given', async() => {
      const { setPaginationFilter } = setup();

      setPaginationFilter('abc', 3);
      await jest.runAllTimersAsync();

      expect(paginate).toHaveBeenCalledWith(expect.objectContaining({ pageSize: MIN_PAGE_SIZE }));
    });
  });

  describe('loadMore', () => {
    it('should make no call while paginating', async() => {
      const {
        startPagination, setPaginationFilter, loadMore, canLoadMore, paginating
      } = setup();

      startPagination(25);
      await jest.runAllTimersAsync();
      setPaginationFilter('abc');
      paginate.mockClear();

      expect(canLoadMore.value).toBe(true);
      expect(paginating.value).toBe(true);

      loadMore();

      expect(paginate).toHaveBeenCalledTimes(0);
    });

    it('should make no call when there are no more pages', async() => {
      paginate.mockResolvedValue(result(['a'], 1, 1));
      const { startPagination, loadMore } = setup();

      startPagination(25);
      await jest.runAllTimersAsync();
      paginate.mockClear();

      loadMore();

      expect(paginate).toHaveBeenCalledTimes(0);
    });

    it('should request the next page at the same page size', async() => {
      const { startPagination, loadMore } = setup();

      startPagination(25);
      await jest.runAllTimersAsync();
      paginate.mockClear();

      loadMore();

      expect(paginate).toHaveBeenCalledTimes(1);
      expect(paginate).toHaveBeenCalledWith({
        resetPage: false, pageContent: [{ label: 'a' }], page: 2, filter: '', pageSize: 25
      });
    });
  });

  it('should drop the response of an older request when a filter is set while it is in flight', async() => {
    let resolveOld: (r: PaginateResult) => void = () => undefined;

    paginate
      .mockReturnValueOnce(new Promise((resolve) => {
        resolveOld = resolve;
      }))
      .mockResolvedValueOnce(result(['new'], 1, 1));

    const {
      startPagination, setPaginationFilter, _options, paginating
    } = setup();

    startPagination(25);
    setPaginationFilter('n');
    await jest.advanceTimersByTimeAsync(700);

    expect(_options.value).toStrictEqual([{ label: 'new' }]);
    expect(paginating.value).toBe(false);

    resolveOld(result(['old'], 5, 50));
    await jest.runAllTimersAsync();

    expect(_options.value).toStrictEqual([{ label: 'new' }]);
  });
});
