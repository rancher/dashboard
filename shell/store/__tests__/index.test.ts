import { actions, getters, mutations, state as initialState } from '../index';
import { FLEET, HELM } from '@shell/config/types';
import { WORKSPACE_ANNOTATION } from '@shell/config/labels-annotations';
import paginationUtils from '@shell/utils/pagination-utils';
import { LAST_WORKSPACE } from '@shell/store/prefs';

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

    it('returns only the workspaces in view when the product has a workspace switcher', () => {
      const state = makeState({ selectedWorkspaces: ['ws-a', 'ws-b'] });

      const result = getters.productNamespaces(state, makeGetters({ currentProduct: { inStore: 'whatever', showWorkspaceSwitcher: true } }))();

      expect(result).toStrictEqual({ 'ws-a': true, 'ws-b': true });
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

const workspaceGetters = (state: any, storeGetters: Record<string, unknown> = {}, namespaces: unknown[] = []) => {
  const all: Record<string, unknown> = {
    'prefs/get':            () => undefined,
    ...storeGetters,
    'management/schemaFor': () => ({ id: 'namespace' }),
    'management/all':       () => namespaces,
  };

  Object.defineProperty(all, 'fleetWorkspaceOptions', { get: () => getters.fleetWorkspaceOptions(state, all) });

  return all;
};

describe('getters: workspaces', () => {
  const fleet = { currentProduct: { showWorkspaceSwitcher: true } };

  it('should start with no workspace selected until the selection is restored', () => {
    expect(initialState()).toStrictEqual(expect.objectContaining({ workspace: null, selectedWorkspaces: null }));
  });
  const workspaceState = (selectedWorkspaces: string[] | null, allWorkspaces = [{ id: 'fleet-default' }, { id: 'team-a' }]) => ({ selectedWorkspaces, allWorkspaces });
  const teamNamespaces = [
    {
      id: 'team-a', nameDisplay: 'Team A', metadata: { annotations: { [WORKSPACE_ANNOTATION]: 'workspace' } }
    },
    { id: 'kube-system', metadata: { annotations: {} } },
  ];

  describe('fleetWorkspaceOptions', () => {
    it('should be the workspaces when they can be listed', () => {
      const state = workspaceState(null, [{ id: 'fleet-default', nameDisplay: 'Default' }] as any) as any;

      expect(getters.fleetWorkspaceOptions(state, workspaceGetters(state, {}, teamNamespaces))).toStrictEqual([{ label: 'Default', value: 'fleet-default' }]);
    });

    it('should be the workspace namespaces when the workspaces cannot be listed', () => {
      const state = workspaceState(null, []) as any;

      expect(getters.fleetWorkspaceOptions(state, workspaceGetters(state, {}, teamNamespaces))).toStrictEqual([{ label: 'Team A', value: 'team-a' }]);
    });

    it('should be nothing when neither the workspaces nor the namespaces can be listed', () => {
      const all = jest.fn(() => teamNamespaces);
      const state = workspaceState(null, []) as any;

      expect(getters.fleetWorkspaceOptions(state, { 'management/schemaFor': () => undefined, 'management/all': all })).toStrictEqual([]);
      expect(all).not.toHaveBeenCalled();
    });
  });

  describe('workspace', () => {
    const teams = [{ id: 'fleet-default' }, { id: 'team-a' }, { id: 'team-b' }];

    it.each([
      ['the selected workspace when exactly one is selected', ['team-a'], undefined, undefined, 'team-a'],
      ['the selected workspace when exactly one is selected, whatever was used last', ['team-a'], undefined, 'team-b', 'team-a'],
      ['the workspace used last when it is selected', ['team-a', 'team-b'], teams, 'team-b', 'team-b'],
      ['the workspace used last when all are selected', [], teams, 'team-b', 'team-b'],
      ['the default workspace when it is selected and the one used last is not', ['team-a', 'fleet-default'], teams, 'team-b', 'fleet-default'],
      ['the first selected workspace when neither the one used last nor the default one is selected', ['team-b', 'team-a'], teams, 'kube-system', 'team-b'],
      ['the default workspace when all are selected and none was used', [], undefined, undefined, 'fleet-default'],
      ['the default workspace before the selection is restored', null, undefined, 'team-a', 'fleet-default'],
      ['the first workspace when all are selected and the default one is not known', [], [{ id: 'team-a' }, { id: 'team-b' }], undefined, 'team-a'],
      ['the default workspace when no workspace is known', [], [], undefined, 'fleet-default'],
    ])('should be %s', (_, selected, all, lastUsed, expected) => {
      const state = workspaceState(selected, all) as any;
      const prefsGet = (pref: string) => (pref === LAST_WORKSPACE ? lastUsed : undefined);

      expect(getters.workspace(state, workspaceGetters(state, { 'prefs/get': prefsGet }))).toBe(expected);
    });
  });

  it('should give the selected workspaces', () => {
    expect(getters.selectedWorkspaces(workspaceState(['team-a']) as any)).toStrictEqual(['team-a']);
  });

  describe('savedWorkspaces', () => {
    const prefs = (values: Record<string, unknown>) => ({ 'prefs/get': (pref: string) => values[pref] });

    it.each([
      ['the saved selection', { workspaces: ['team-a', 'fleet-default'], workspace: 'fleet-local' }, ['team-a', 'fleet-default']],
      ['all workspaces when that was saved', { workspaces: [], workspace: 'fleet-local' }, []],
      ['the single workspace older versions saved', { workspaces: null, workspace: 'fleet-local' }, ['fleet-local']],
      ['nothing when nothing was saved', { workspaces: null, workspace: '' }, undefined],
    ])('should be %s', (_, values, expected) => {
      expect(getters.savedWorkspaces({} as any, prefs(values))).toStrictEqual(expected);
    });
  });

  describe('defaultNamespace in a workspace product', () => {
    it.each([
      ['the selected workspace when exactly one is selected', 'team-a'],
      ['the workspace picked for new resources when several are selected', 'fleet-default'],
    ])('should be %s, whatever namespace was used last', (_, workspace) => {
      const storeGetters = {
        currentProduct: { showWorkspaceSwitcher: true, inStore: 'management' }, workspace, 'prefs/get': () => 'team-b'
      };

      expect(getters.defaultNamespace({} as any, storeGetters, {}, storeGetters)).toBe(workspace);
    });

    it('should be the namespace used last outside a workspace product, whatever workspace is selected', () => {
      const storeGetters = {
        currentProduct:       { inStore: 'cluster' },
        workspace:            'team-a',
        activeNamespaceCache: { 'team-b': true },
        isAllNamespaces:      false,
        'cluster/all':        () => [{ id: 'team-b' }],
        'prefs/get':          () => 'team-b',
      };

      expect(getters.defaultNamespace({} as any, storeGetters, {}, storeGetters)).toBe('team-b');
    });
  });

  describe('namespaces in a workspace product', () => {
    it.each([
      ['the selected workspaces', ['team-a'], { 'team-a': true }],
      ['every known workspace when all are selected', [], { 'fleet-default': true, 'team-a': true }],
      ['nothing before the selection is restored', null, {}],
    ])('should be %s', (_, selected, expected) => {
      const state = workspaceState(selected) as any;

      expect(getters.namespaces(state, workspaceGetters(state, fleet))()).toStrictEqual(expected);
      expect(state.activeNamespaceCache).toStrictEqual(expected);
    });

    it('should be every workspace namespace when all are selected and the workspaces cannot be listed', () => {
      const state = workspaceState([], []) as any;

      expect(getters.namespaces(state, workspaceGetters(state, fleet, teamNamespaces))()).toStrictEqual({ 'team-a': true });
    });

    it('should be the default workspace when all are selected and no workspace is known', () => {
      const state = workspaceState([], []) as any;

      expect(getters.namespaces(state, workspaceGetters(state, fleet))()).toStrictEqual({ 'fleet-default': true });
    });
  });
});

describe('actions', () => {
  describe('loadManagement', () => {
    it('should restore the saved workspaces against the workspaces it loads', async() => {
      const workspaces = [{ id: 'fleet-default' }, { id: 'team-a' }];
      const known: Record<string, unknown> = {
        savedWorkspaces:        ['team-a'],
        'management/schemaFor': (type: string) => (type === FLEET.WORKSPACE ? { links: { collection: '/v1/workspaces' } } : undefined),
      };
      const storeGetters = new Proxy(known, { get: (all, key: string) => (key in all ? all[key] : () => undefined) });
      const dispatch = jest.fn((action: string, opt?: { type?: string }) => Promise.resolve(action === 'management/findAll' && opt?.type === FLEET.WORKSPACE ? workspaces : []));

      await actions.loadManagement({
        getters: storeGetters, state: { managementReady: false }, commit: jest.fn(), dispatch, rootGetters: storeGetters
      } as any);

      expect(dispatch).toHaveBeenCalledWith('restoreWorkspace', { value: ['team-a'], all: workspaces });
    });
  });

  describe('restoreWorkspace', () => {
    const workspaces = [{ id: 'fleet-default' }, { id: 'fleet-local' }, { id: 'my-workspace' }];

    const context = (allWorkspaces: { id: string }[] = workspaces) => {
      const state = { allWorkspaces, selectedWorkspaces: null as string[] | null };
      const storeGetters = workspaceGetters(state, { currentProduct: { showWorkspaceSwitcher: true } });

      return {
        state,
        getters: storeGetters,
        commit:  (name: string, payload: { value: string | string[], all: { id: string }[], getters: unknown }) => {
          expect(name).toBe('updateWorkspace');

          return mutations.updateWorkspace(state, payload);
        },
      };
    };

    it.each([
      ['keep workspaces that exist', ['my-workspace', 'fleet-local'], ['my-workspace', 'fleet-local']],
      ['keep all workspaces', [], []],
      ['drop a workspace that no longer exists', ['removed-workspace', 'fleet-local'], ['fleet-local']],
      ['replace workspaces that no longer exist with the default one', ['removed-workspace'], ['fleet-default']],
      ['start on the default workspace when nothing was saved', undefined, ['fleet-default']],
      ['accept the single workspace older versions saved', 'my-workspace', ['my-workspace']],
    ])('should %s', (_, value, expected) => {
      const ctx = context();

      actions.restoreWorkspace(ctx, { value, all: undefined });

      expect(ctx.state.selectedWorkspaces).toStrictEqual(expected);
    });

    it('should fall back to the first workspace when there is no default one', () => {
      const ctx = context([{ id: 'my-workspace' }]);

      actions.restoreWorkspace(ctx, { value: ['removed-workspace'], all: undefined });

      expect(ctx.state.selectedWorkspaces).toStrictEqual(['my-workspace']);
    });

    it('should keep the value when no workspaces are known', () => {
      const ctx = context([]);

      actions.restoreWorkspace(ctx, { value: ['my-workspace'], all: undefined });

      expect(ctx.state.selectedWorkspaces).toStrictEqual(['my-workspace']);
    });

    it('should not correct the value when the caller sets it directly', () => {
      const ctx = context();

      actions.setWorkspace(ctx, { value: ['removed-workspace'] });

      expect(ctx.state.selectedWorkspaces).toStrictEqual(['removed-workspace']);
      expect(ctx.state.allWorkspaces).toStrictEqual(workspaces);
    });

    it('should validate against a list given to it', () => {
      const ctx = context([]);

      actions.restoreWorkspace(ctx, { value: ['removed-workspace'], all: workspaces });

      expect(ctx.state.allWorkspaces).toStrictEqual(workspaces);
      expect(ctx.state.selectedWorkspaces).toStrictEqual(['fleet-default']);
    });

    it('should keep the selection it has when given the same workspaces again', () => {
      const ctx = context();

      actions.restoreWorkspace(ctx, { value: ['my-workspace', 'fleet-local'], all: undefined });
      const selection = ctx.state.selectedWorkspaces;

      actions.setWorkspace(ctx, { value: ['my-workspace', 'fleet-local'] });

      expect(ctx.state.selectedWorkspaces).toBe(selection);
    });

    it.each([
      ['the selected workspace when exactly one is selected', ['my-workspace'], 'my-workspace'],
      ['the first selected workspace when several are selected without the default one', ['my-workspace', 'fleet-local'], 'my-workspace'],
      ['the default workspace when several are selected with it', ['my-workspace', 'fleet-default'], 'fleet-default'],
      ['the default workspace when all are selected', [], 'fleet-default'],
    ])('should keep the deprecated single workspace as %s', (_, value, expected) => {
      const ctx = context();

      actions.restoreWorkspace(ctx, { value, all: undefined });

      expect((ctx.state as any).workspace).toBe(expected);
    });

    it('should put the selected workspaces in view', () => {
      const ctx = context();

      actions.restoreWorkspace(ctx, { value: ['my-workspace', 'fleet-local'], all: undefined });

      expect((ctx.state as any).activeNamespaceCache).toStrictEqual({ 'my-workspace': true, 'fleet-local': true });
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
