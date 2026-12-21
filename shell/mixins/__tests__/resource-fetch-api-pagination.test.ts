import paginationMixin, { parseNameFilter, parseStateFilter } from '@shell/mixins/resource-fetch-api-pagination';
import { PaginationFilterEquality, PaginationFilterField, PaginationParamObscureNamespaces, NAMESPACE_CLASSIFICATION_FILTER } from '@shell/types/store/pagination.types';
import stevePaginationUtils from '@shell/plugins/steve/steve-pagination-utils';
import paginationUtils from '@shell/utils/pagination-utils';

describe('parseStateFilter', () => {
  it('should return null for null input', () => {
    expect(parseStateFilter(null)).toBeNull();
  });

  it('should return null for undefined input', () => {
    expect(parseStateFilter(undefined)).toBeNull();
  });

  it('should return null for empty string', () => {
    expect(parseStateFilter('')).toBeNull();
  });

  it('should parse a single state', () => {
    const result = parseStateFilter('running');

    expect(result).toHaveLength(1);
    expect(result?.[0].field).toStrictEqual('metadata.state.name');
    expect(result?.[0].value).toStrictEqual('running');
    expect(result?.[0].equality).toStrictEqual(PaginationFilterEquality.IN);
  });

  it('should parse multiple comma-separated states', () => {
    const result = parseStateFilter('running,active');

    expect(result).toHaveLength(1);
    expect(result?.[0].field).toStrictEqual('metadata.state.name');
    expect(result?.[0].value).toStrictEqual('running,active');
    expect(result?.[0].equality).toStrictEqual(PaginationFilterEquality.IN);
  });

  it('should parse three comma-separated states', () => {
    const result = parseStateFilter('running,active,waiting');

    expect(result).toHaveLength(1);
    expect(result?.[0].value).toStrictEqual('running,active,waiting');
  });

  it('should ignore empty segments from trailing commas', () => {
    const result = parseStateFilter('running,,active,');

    expect(result).toHaveLength(1);
    expect(result?.[0].value).toStrictEqual('running,active');
  });
});

describe('function: parseNameFilter', () => {
  it.each([
    ['null', null],
    ['undefined', undefined],
    ['an empty string', ''],
  ])('should return null for %s', (_, input) => {
    expect(parseNameFilter(input)).toBeNull();
  });

  it('should return a single partial-match filter on metadata.name', () => {
    const result = parseNameFilter('nginx');

    expect(result).toStrictEqual([new PaginationFilterField({
      field: 'metadata.name',
      value: 'nginx',
      exact: false,
    })]);
  });

  it('should use the contains equality', () => {
    const result = parseNameFilter('nginx');

    expect(result?.[0].equality).toStrictEqual(PaginationFilterEquality.CONTAINS);
  });

  it('should pass the value through unchanged, including commas', () => {
    const result = parseNameFilter('nginx,web');

    expect(result?.[0].value).toStrictEqual('nginx,web');
  });
});

describe('mixin: resource-fetch-api-pagination', () => {
  describe('computed: paginationScope', () => {
    interface ScopeRequest {
      sort: { field: string }[];
      filters: object[];
    }

    const scopeOf = (ctx: Record<string, unknown> = {}) => paginationMixin.computed.paginationScope.call({
      requestFilters: { filters: [], projectsOrNamespaces: [] },
      apiFilter:      undefined,
      ...ctx,
    });

    it('should carry the fields of a whole request, not only the two the scope is about', () => {
      const scope = scopeOf();

      expect(scope.sort).toStrictEqual([]);
      expect(scope.filters).toStrictEqual([]);
      expect(scope.projectsOrNamespaces).toStrictEqual([]);
    });

    it('should not trip a page filter that reads a field the scope does not set', () => {
      // The project secrets list rewrites a sort field, so it reads `sort` on whatever it is given
      const apiFilter = jest.fn((pagination: ScopeRequest) => {
        pagination.sort.find((s) => s.field === 'metadata.name');

        return pagination;
      });

      expect(() => scopeOf({ apiFilter })).not.toThrow();
      expect(apiFilter).toHaveBeenCalledTimes(1);
    });

    it('should keep a page filter away from the request it is scoping', () => {
      const filters = [{ fields: [{ field: 'metadata.name' }] }];
      const apiFilter = (pagination: ScopeRequest) => {
        pagination.filters.push({ fields: [{ field: 'metadata.namespace' }] });

        return pagination;
      };

      const scope = scopeOf({ requestFilters: { filters, projectsOrNamespaces: [] }, apiFilter });

      expect(filters).toHaveLength(1);
      expect(scope.filters).toHaveLength(2);
    });
  });
});

describe('paginationChanged', () => {
  const event = {
    page: 1, perPage: 100, filter: { searchQuery: '', searchFields: [] }, sort: ['metadata.name'], descending: false
  };

  const fieldsFor = (path: string) => (tableViews: boolean, query: Record<string, string> = {}) => {
    const debouncedSetPagination = jest.fn();

    paginationMixin.methods.paginationChanged.call({
      debouncedSetPagination,
      requestFilters: { filters: [], projectsOrNamespaces: [] },
      $route:         { query },
      $store:         { getters: { 'features/get': () => tableViews } },
    }, event);

    return debouncedSetPagination.mock.calls[0][0].filters
      .flatMap((filter: { fields: { field: string }[] }) => filter.fields)
      .filter((field: { field: string }) => field.field === path);
  };
  const stateFieldsFor = fieldsFor('metadata.state.name');
  const nameFieldsFor = fieldsFor('metadata.name');

  it('should ask for the linked states without table views', () => {
    const [field] = stateFieldsFor(false, { stateFilter: 'completed,running' });

    expect(field.value).toStrictEqual('completed,running');
    expect(field.equality).toStrictEqual(PaginationFilterEquality.IN);
  });

  it('should leave the linked states to the table views when they are on', () => {
    expect(stateFieldsFor(true, { stateFilter: 'completed' })).toStrictEqual([]);
  });

  it('should ask for the linked name, as a partial match, without table views', () => {
    const [field] = nameFieldsFor(false, { nameFilter: 'nginx' });

    expect(field.value).toStrictEqual('nginx');
    expect(field.equality).toStrictEqual(PaginationFilterEquality.CONTAINS);
  });

  it('should ask for the linked name alongside the linked states', () => {
    expect(nameFieldsFor(false, { nameFilter: 'nginx', stateFilter: 'running' })).toHaveLength(1);
    expect(stateFieldsFor(false, { nameFilter: 'nginx', stateFilter: 'running' })).toHaveLength(1);
  });

  it('should leave the linked name to the table views when they are on', () => {
    expect(nameFieldsFor(true, { nameFilter: 'nginx' })).toStrictEqual([]);
  });
});

describe('paginationChanged with ns filters', () => {
  const event = {
    page: 1, perPage: 100, filter: { searchQuery: '', searchFields: [] }, sort: [], descending: false
  };
  const run = (requestFilters: Record<string, unknown>) => {
    const ctx = {
      debouncedSetPagination: jest.fn(),
      paginationFromList:     undefined,
      requestFilters:         {
        filters: [], projectsOrNamespaces: [], ...requestFilters
      },
      $route: { query: {} },
      $store: { getters: { 'features/get': () => false } },
    };

    paginationMixin.methods.paginationChanged.call(ctx, event);

    return ctx;
  };

  it('should not ask for the list while the ns filters are pending', () => {
    const ctx = run({ pending: true });

    expect(ctx.debouncedSetPagination).not.toHaveBeenCalled();
  });

  it('should remember the list event while the ns filters are pending', () => {
    const ctx = run({ pending: true });

    expect(ctx.paginationFromList).toStrictEqual(event);
  });

  it('should ask for the list with the namespace classification params', () => {
    const excludeObscure = new PaginationParamObscureNamespaces(NAMESPACE_CLASSIFICATION_FILTER.EXCLUDE);
    const ctx = run({ projectsOrNamespaces: [excludeObscure] });

    expect(ctx.debouncedSetPagination.mock.calls[0][0].projectsOrNamespaces).toStrictEqual([excludeObscure]);
  });
});

describe('watch: namespaceFilters', () => {
  const handler = paginationMixin.watch.namespaceFilters.handler;
  const params = { projectsOrNamespaces: [new PaginationParamObscureNamespaces(NAMESPACE_CLASSIFICATION_FILTER.EXCLUDE)], filters: [] };
  const makeCtx = () => ({
    canPaginate:                  true,
    isNamespaced:                 true,
    isResourceList:               false,
    isAllNamespaces:              false,
    currentProduct:               { showNamespaceFilter: true, inStore: 'cluster' },
    showDynamicRancherNamespaces: false,
    productHidesSystemNamespaces: false,
    requestFilters:               {
      filters: [], projectsOrNamespaces: [], pending: false
    },
    $store: {
      dispatch: jest.fn(),
      getters:  { 'cluster/all': () => [], currentCluster: { isLocal: false } }
    },
  });

  let createParams: jest.SpyInstance;
  let isSupported: jest.SpyInstance;

  beforeEach(() => {
    createParams = jest.spyOn(stevePaginationUtils, 'createParamsFromNsFilter').mockReturnValue(params);
    isSupported = jest.spyOn(paginationUtils, 'isNamespaceClassificationSupported');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('should be pending until steve support is known', async() => {
    let resolveSupport: (supported: boolean) => void = () => {};

    isSupported.mockReturnValue(new Promise((resolve) => {
      resolveSupport = resolve;
    }));
    const ctx = makeCtx();
    const done = handler.call(ctx, ['ns://a'], undefined);

    expect(ctx.requestFilters.pending).toStrictEqual(true);

    resolveSupport(true);
    await done;

    expect(ctx.requestFilters.pending).toStrictEqual(false);
  });

  it.each([true, false])('given steve support is %p, should pass it on', async(supported) => {
    isSupported.mockResolvedValue(supported);

    await handler.call(makeCtx(), ['ns://a'], undefined);

    expect(createParams).toHaveBeenCalledWith(expect.objectContaining({ supportsNamespaceClassification: supported }));
  });

  it('should keep the namespace classification params for the request', async() => {
    isSupported.mockResolvedValue(true);
    const ctx = makeCtx();

    await handler.call(ctx, ['ns://a'], undefined);

    expect(ctx.requestFilters.projectsOrNamespaces).toStrictEqual(params.projectsOrNamespaces);
  });

  it('should not stay pending when the filters fail', async() => {
    const error = new Error('no namespaces');

    isSupported.mockResolvedValue(true);
    createParams.mockImplementation(() => {
      throw error;
    });
    const ctx = makeCtx();

    await expect(handler.call(ctx, ['ns://a'], undefined)).rejects.toThrow(error);
    expect(ctx.requestFilters.pending).toStrictEqual(false);
  });
});

describe.each(['requestFilters.filters', 'requestFilters.projectsOrNamespaces'])('watch: %s', (key) => {
  const watcher = paginationMixin.watch[key as 'requestFilters.filters'];
  const listEvent = {
    page: 3, perPage: 50, filter: { searchQuery: 'abc', searchFields: ['metadata.name'] }, sort: ['metadata.name'], descending: true
  };
  const run = (paginationFromList: typeof listEvent | null) => {
    const paginationChanged = jest.fn();

    watcher.call({ paginationChanged, paginationFromList });

    return paginationChanged;
  };

  it('should ask for the list again from page 1, keeping the other fields of the last event', () => {
    expect(run(listEvent)).toHaveBeenCalledWith({ ...listEvent, page: 1 });
  });

  it('should not make a request when there is no last event', () => {
    const debouncedSetPagination = jest.fn();

    watcher.call({
      paginationChanged:  paginationMixin.methods.paginationChanged,
      paginationFromList: null,
      debouncedSetPagination,
    });

    expect(debouncedSetPagination).not.toHaveBeenCalled();
  });
});

describe.each(['stateFilter', 'nameFilter'])('watch: %s', (key) => {
  const watcher = paginationMixin.watch[`$route.query.${ key }` as '$route.query.stateFilter'];
  const run = (tableViews: boolean) => {
    const paginationChanged = jest.fn();

    watcher.call({
      linkedFilterChanged: paginationMixin.methods.linkedFilterChanged,
      paginationChanged,
      paginationFromList:  { page: 1 },
      $store:              { getters: { 'features/get': () => tableViews } },
    });

    return paginationChanged;
  };

  it('should ask for the list again, as it was asked for, when the link changes', () => {
    expect(run(false)).toHaveBeenCalledWith({ page: 1 });
  });

  it('should leave it to the table views when they are on', () => {
    expect(run(true)).not.toHaveBeenCalled();
  });
});

describe('beforeUnmount', () => {
  const runBeforeUnmount = async(havePaginated: boolean, canPaginate: boolean) => {
    const dispatch = jest.fn(() => Promise.resolve());

    await paginationMixin.beforeUnmount.call({
      havePaginated,
      canPaginate,
      inStore:  'cluster',
      resource: 'apps.deployment',
      $store:   { dispatch },
    });

    return dispatch;
  };

  it('forgets the resource type when canPaginate is true even before the first page has loaded', async() => {
    const dispatch = await runBeforeUnmount(false, true);

    expect(dispatch).toHaveBeenCalledWith('cluster/forgetType', expect.objectContaining({
      type:    'apps.deployment',
      unwatch: true,
      forget:  true,
    }));
  });

  it('forgets the resource type when havePaginated is true', async() => {
    const dispatch = await runBeforeUnmount(true, false);

    expect(dispatch).toHaveBeenCalledWith('cluster/forgetType', expect.objectContaining({
      type:    'apps.deployment',
      unwatch: true,
      forget:  true,
    }));
  });

  it('does nothing when neither havePaginated nor canPaginate is true', async() => {
    const dispatch = await runBeforeUnmount(false, false);

    expect(dispatch).not.toHaveBeenCalledWith('cluster/forgetType', expect.anything());
  });
});
