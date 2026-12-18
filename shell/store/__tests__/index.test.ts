import { actions, getters, mutations } from '../index';
import { HELM } from '@shell/config/types';
import paginationUtils from '@shell/utils/pagination-utils';

describe('mutations', () => {
  describe('updateNamespaces', () => {
    it.each([
      ['drops a filter left over from the removed "Only Namespaced Resources" option', ['namespaced://true'], []],
      ['drops a filter left over from the removed "Only Cluster Resources" option', ['namespaced://false'], []],
      ['keeps namespace and project filters alongside a leftover one', ['ns://a', 'namespaced://true', 'project://p'], ['ns://a', 'project://p']],
      ['keeps the filters it is given', ['all://user'], ['all://user']],
      ['keeps an empty selection, which means all namespaces', [], []],
    ])('%s', (_label, filters, expectation) => {
      const state = { namespaceFilters: [], allNamespaces: [] } as any;

      mutations.updateNamespaces(state, {
        filters, all: [], getters: { currentProduct: undefined }
      });

      expect(state.namespaceFilters).toStrictEqual(expectation);
    });

    it('leaves a leftover filter meaning all namespaces, as it did before the options were removed', () => {
      const state = { namespaceFilters: [], allNamespaces: [] } as any;

      mutations.updateNamespaces(state, {
        filters: ['namespaced://true'], all: [], getters: { currentProduct: undefined }
      });

      expect(getters.isAllNamespaces(state, { currentProduct: { showNamespaceFilter: true } })).toStrictEqual(true);
    });
  });
});

describe('getters', () => {
  describe('namespaces', () => {
    it('should return empty dictionary', () => {
      const expectation = {};
      const state = {};
      const stateGetters = { currentProduct: () => ({}) };

      const result = getters.namespaces(state, stateGetters)();

      expect(result).toStrictEqual(expectation);
    });

    it('should return all the namespaces for related category', () => {
      const clusterId = 'my-cluster';
      const namespaceId = 'my-namespace';
      const expectation = { [namespaceId]: true };
      const state = {
        allNamespaces:    [{ id: namespaceId }],
        prefs:            { data: { 'all-namespaces': false } },
        namespaceFilters: []
      };
      const stateGetters = {
        isAllNamespaces: true,
        currentProduct:  { inStore: 'whatever' },
        'whatever/all':  {},
        currentCluster:  { id: clusterId },
      };

      const result = getters.namespaces(state, stateGetters)();

      expect(result).toStrictEqual(expectation);
    });

    it('should return Rancher system namespaces', () => {
      const clusterId = 'my-cluster';
      const namespaceId = 'my-rancher-system-namespace';
      const expectation = { [namespaceId]: true };
      const state = {
        allNamespaces: [{
          id:        namespaceId,
          isObscure: true
        }],
        prefs:            { data: { 'all-namespaces': true } },
        namespaceFilters: []
      };
      const stateGetters = {
        isAllNamespaces: true,
        currentProduct:  { inStore: 'whatever' },
        'whatever/all':  {},
        currentCluster:  { id: clusterId },
      };

      const result = getters.namespaces(state, stateGetters)();

      expect(result).toStrictEqual(expectation);
    });

    it('should filter Rancher system namespaces', () => {
      const clusterId = 'my-cluster';
      const namespaceId = 'my-rancher-system-namespace';
      const expectation = { };
      const state = {
        allNamespaces: [{
          id:        namespaceId,
          isObscure: true
        }],
        prefs:            { data: { 'all-namespaces': false } },
        namespaceFilters: []
      };
      const stateGetters = {
        isAllNamespaces: true,
        currentProduct:  { inStore: 'whatever' },
        'whatever/all':  {},
        currentCluster:  { id: clusterId },
      };

      const result = getters.namespaces(state, stateGetters)();

      expect(result).toStrictEqual(expectation);
    });

    it('should filter namespaces by project', () => {
      const clusterId = 'my-cluster';
      const namespaceId = 'my-product-namespace';
      const projectId = 'my-project';
      const expectation = { [namespaceId]: true };
      const state = {
        allNamespaces:    [{ id: namespaceId }],
        prefs:            { data: { 'all-namespaces': false } },
        namespaceFilters: [`project://${ projectId }`]
      };
      const stateGetters = {
        isAllNamespaces:   false,
        currentProduct:    { inStore: 'whatever' },
        'whatever/all':    {},
        'management/byId': () => ({
          id:         projectId,
          namespaces: [{ id: namespaceId }]
        }),
        currentCluster: { id: clusterId },
      };

      const result = getters.namespaces(state, stateGetters)();

      expect(result).toStrictEqual(expectation);
    });
  });

  describe('productNamespaces', () => {
    const makeState = (overrides: Record<string, unknown> = {}) => ({
      allNamespaces:           [{ id: 'a' }, { id: 'b' }],
      prefs:                   { data: { 'all-namespaces': false } },
      namespaceFilters:        [] as string[],
      workspace:               'my-workspace',
      activeNamespaceCache:    { cached: true },
      activeNamespaceCacheKey: 'cached-key',
      ...overrides
    });
    const makeGetters = (overrides: Record<string, unknown> = {}) => ({
      currentProduct: { inStore: 'whatever' },
      currentCluster: { id: 'my-cluster' },
      'whatever/all': () => [],
      ...overrides
    });

    it('returns every namespace whatever the namespace filter holds', () => {
      const state = makeState({ namespaceFilters: ['ns://a'] });

      const result = getters.productNamespaces(state, makeGetters())();

      expect(result).toStrictEqual({ a: true, b: true });
    });

    it.each([
      ['leaves out obscure namespaces when the all-namespaces pref is off', false, { a: true }],
      ['includes obscure namespaces when the all-namespaces pref is on', true, { a: true, obscure: true }],
    ])('%s', (_label, allNamespacesPref, expected) => {
      const state = makeState({
        allNamespaces: [{ id: 'a' }, { id: 'obscure', isObscure: true }],
        prefs:         { data: { 'all-namespaces': allNamespacesPref } }
      });

      const result = getters.productNamespaces(state, makeGetters())();

      expect(result).toStrictEqual(expected);
    });

    it.each([
      ['leaves out system namespaces when the product hides system resources', true, { a: true }],
      ['includes system namespaces when the product shows system resources', false, { a: true, sys: true }],
    ])('%s', (_label, hideSystemResources, expected) => {
      const state = makeState({ allNamespaces: [{ id: 'a' }, { id: 'sys', isSystem: true }] });

      const result = getters.productNamespaces(state, makeGetters({ currentProduct: { inStore: 'whatever', hideSystemResources } }))();

      expect(result).toStrictEqual(expected);
    });

    it('returns only the workspace when the product has a workspace switcher', () => {
      const result = getters.productNamespaces(makeState(), makeGetters({ currentProduct: { inStore: 'whatever', showWorkspaceSwitcher: true } }))();

      expect(result).toStrictEqual({ 'my-workspace': true });
    });

    it.each([
      ['no product', { currentProduct: undefined }],
      ['no current cluster', { currentCluster: undefined }],
      ['no inStore', { currentProduct: {} }],
    ])('returns an empty object with %s', (_label, overrides) => {
      const result = getters.productNamespaces(makeState(), makeGetters(overrides))();

      expect(result).toStrictEqual({});
    });

    it('does not change the active namespace cache', () => {
      const state = makeState({ namespaceFilters: ['ns://a'] });

      getters.productNamespaces(state, makeGetters())();

      expect({ cache: state.activeNamespaceCache, key: state.activeNamespaceCacheKey }).toStrictEqual({ cache: { cached: true }, key: 'cached-key' });
    });

    it('does not change what namespaces returns for the filter', () => {
      const state = makeState({ namespaceFilters: ['ns://a'] });

      const result = getters.namespaces(state, makeGetters({ isAllNamespaces: false }))();

      expect(result).toStrictEqual({ a: true });
    });
  });
});

describe('actions', () => {
  describe('restoreWorkspace', () => {
    const workspaces = [{ id: 'fleet-default' }, { id: 'fleet-local' }, { id: 'my-workspace' }];

    const context = (allWorkspaces: { id: string }[] = workspaces) => {
      const state = { allWorkspaces, workspace: '' };
      const storeGetters = { currentProduct: { showWorkspaceSwitcher: true } };

      return {
        state,
        getters: storeGetters,
        commit:  (name: string, payload: { value: string, all: { id: string }[], getters: unknown }) => {
          expect(name).toBe('updateWorkspace');

          return mutations.updateWorkspace(state, payload);
        },
      };
    };

    it('should keep a workspace that exists', () => {
      const ctx = context();

      actions.restoreWorkspace(ctx, { value: 'my-workspace', all: undefined });

      expect(ctx.state.workspace).toBe('my-workspace');
    });

    it('should replace a workspace that no longer exists with the default one', () => {
      const ctx = context();

      actions.restoreWorkspace(ctx, { value: 'removed-workspace', all: undefined });

      expect(ctx.state.workspace).toBe('fleet-default');
    });

    it('should fall back to the first workspace when there is no default one', () => {
      const ctx = context([{ id: 'my-workspace' }]);

      actions.restoreWorkspace(ctx, { value: 'removed-workspace', all: undefined });

      expect(ctx.state.workspace).toBe('my-workspace');
    });

    it('should keep the value when no workspaces are known', () => {
      const ctx = context([]);

      actions.restoreWorkspace(ctx, { value: 'my-workspace', all: undefined });

      expect(ctx.state.workspace).toBe('my-workspace');
    });

    it('should not correct the value when the caller sets it directly', () => {
      const ctx = context();

      actions.setWorkspace(ctx, { value: 'removed-workspace' });

      expect(ctx.state.workspace).toBe('removed-workspace');
      expect(ctx.state.allWorkspaces).toStrictEqual(workspaces);
    });

    it('should validate against a list given to it', () => {
      const ctx = context([]);

      actions.restoreWorkspace(ctx, { value: 'removed-workspace', all: workspaces });

      expect(ctx.state.allWorkspaces).toStrictEqual(workspaces);
      expect(ctx.state.workspace).toBe('fleet-default');
    });
  });

  describe('loadCluster', () => {
    const failure = (status: number) => () => Promise.reject(Object.assign(new Error('Failed'), { status }));

    beforeEach(() => {
      jest.spyOn(paginationUtils, 'isEnabled').mockReturnValue(false);
    });

    afterEach(() => {
      jest.restoreAllMocks();
    });

    const load = async(hasSchema: boolean, find: () => Promise<unknown>) => {
      const commit = jest.fn();
      const dispatch = jest.fn((action: string) => {
        if (action === 'management/find') {
          return Promise.resolve({ isReady: true });
        }

        return action === 'cluster/find' ? find() : Promise.resolve([]);
      });
      const storeGetters = {
        'cluster/schemaFor':    (type: string) => (hasSchema && type === HELM.PROJECTHELMCHART ? {} : undefined),
        'management/schemaFor': () => undefined,
        'prefs/get':            () => ({}),
      };

      await actions.loadCluster({
        state: { managementReady: true }, commit, dispatch, getters: storeGetters, rootGetters: {}
      }, {
        id: 'c-abc', product: 'monitoring', oldProduct: undefined, oldPkg: undefined, newPkg: undefined, targetRoute: undefined
      });

      return commit;
    };

    it.each([
      [false, 'the config map exists', () => Promise.resolve({})],
      [false, 'find returns nothing', () => Promise.resolve(undefined)],
      [false, 'the config map request is forbidden', failure(403)],
      [false, 'the config map request fails', failure(500)],
      [true, 'the config map is not found', failure(404)],
    ])('should set federatorMissing to %p when %s', async(federatorMissing, _label, find) => {
      const commit = await load(true, find);

      expect(commit).toHaveBeenCalledWith('federatorMissing', federatorMissing);
    });

    it('should not look for the config map without the project helm chart schema', async() => {
      const find = jest.fn();
      const commit = await load(false, find);

      expect(find).not.toHaveBeenCalled();
      expect(commit).toHaveBeenCalledWith('federatorMissing', false);
    });

    it('should set federatorMissing before the cluster is ready, as that builds the side nav', async() => {
      const commit = await load(true, failure(404));
      const names = commit.mock.calls.map(([name]) => name);

      expect(commit).toHaveBeenCalledWith('federatorMissing', true);
      expect(commit).toHaveBeenCalledWith('clusterReady', true);
      expect(names.indexOf('federatorMissing')).toBeLessThan(names.indexOf('clusterReady'));
    });

    it('loads the cluster into the management store when find returned an uncached model', async() => {
      const cluster = { id: 'c-abc', isReady: true };
      const commit = jest.fn();
      const dispatch = jest.fn((action: string) => {
        if (action === 'management/find') {
          return Promise.resolve(cluster);
        }

        return Promise.resolve();
      });
      const storeGetters = {
        'cluster/schemaFor':    () => undefined,
        'management/schemaFor': () => undefined,
        'management/byId':      () => undefined,
        'prefs/get':            () => ({}),
      };

      await actions.loadCluster({
        state: { managementReady: true }, commit, dispatch, getters: storeGetters, rootGetters: {}
      }, {
        id: 'c-abc', product: 'explorer', oldProduct: undefined, oldPkg: undefined, newPkg: undefined, targetRoute: undefined
      });

      expect(dispatch).toHaveBeenCalledWith('management/load', { data: cluster, invalidatePageCache: false });
    });

    it('does not reload the cluster when it is already in the management store', async() => {
      const cluster = { id: 'c-abc', isReady: true };
      const commit = jest.fn();
      const dispatch = jest.fn((action: string) => {
        if (action === 'management/find') {
          return Promise.resolve(cluster);
        }

        return Promise.resolve();
      });
      const storeGetters = {
        'cluster/schemaFor':    () => undefined,
        'management/schemaFor': () => undefined,
        'management/byId':      () => cluster,
        'prefs/get':            () => ({}),
      };

      await actions.loadCluster({
        state: { managementReady: true }, commit, dispatch, getters: storeGetters, rootGetters: {}
      }, {
        id: 'c-abc', product: 'explorer', oldProduct: undefined, oldPkg: undefined, newPkg: undefined, targetRoute: undefined
      });

      expect(dispatch).not.toHaveBeenCalledWith('management/load', expect.anything());
    });
  });

  describe('onLogout', () => {
    it('clears the page saved before login', async() => {
      const store = {
        dispatch: jest.fn().mockResolvedValue(undefined),
        commit:   jest.fn(),
        state:    { $router: { currentRoute: { value: { name: 'index', query: {} } }, replace: jest.fn() } },
      };

      await actions.onLogout.call({ $extension: { getPlugins: () => ({}) } }, store);

      expect(store.commit).toHaveBeenCalledWith('prefs/setAuthRedirect', null);
    });
  });
});
