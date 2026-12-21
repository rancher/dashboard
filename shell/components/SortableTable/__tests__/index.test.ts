import { shallowMount } from '@vue/test-utils';
import { createStore } from 'vuex';
import ActionMenu from '@shell/components/ActionMenuShell.vue';
import SortableTable from '@shell/components/SortableTable/index.vue';

type Column = { hide?: boolean, isColVisible?: boolean } | null | undefined;
type Row = Record<string, unknown>;

const methods = SortableTable.methods as unknown as {
  isColumnVisible: (this: { hasAdvancedFiltering: boolean }, col: Column) => boolean;
  expandAll: (this: { rows: Row[], keyField: string, expanded: Record<string, boolean> }) => void;
  collapseAll: (this: { expanded: Record<string, boolean> }) => void;
};

describe('sortableTable methods', () => {
  describe('isColumnVisible', () => {
    it.each([
      ['a missing column', undefined, false, false],
      ['a hidden column', { hide: true }, false, false],
      ['a column with no advanced filtering', { isColVisible: false }, false, true],
      ['a column included by advanced filtering', { isColVisible: true }, true, true],
      ['a column excluded by advanced filtering', { isColVisible: false }, true, false],
    ])('should determine visibility for %s', (_label, col, hasAdvancedFiltering, expected) => {
      expect(methods.isColumnVisible.call({ hasAdvancedFiltering }, col)).toStrictEqual(expected);
    });
  });

  describe('expandAll', () => {
    it('should mark every row expanded using the configured key field', () => {
      const ctx = {
        rows:     [{ id: 'one' }, { id: 'two' }],
        keyField: 'id',
        expanded: { stale: true },
      };

      methods.expandAll.call(ctx);

      expect(ctx.expanded).toStrictEqual({ one: true, two: true });
    });
  });

  describe('collapseAll', () => {
    it('should clear the expanded state', () => {
      const ctx = { expanded: { one: true, two: true } };

      methods.collapseAll.call(ctx);

      expect(ctx.expanded).toStrictEqual({});
    });
  });

  describe('row selection checkbox cell alignment', () => {
    const mountTable = () => {
      const store = {
        getters: {
          'prefs/get':                                 () => 100,
          'i18n/t':                                    (key: string) => key,
          'i18n/exists':                               () => false,
          'features/get':                              () => false,
          'uiplugins/tableHeaders':                    () => [],
          'uiplugins/listHooks':                       () => [],
          'management/schemaFor':                      () => null,
          'management/byId':                           () => ({ value: 'v2.17.0' }),
          'cluster/schemaFor':                         () => null,
          'resource-fetch/manualRefreshIsLoading':     () => false,
          'resource-fetch/isTooManyItemsToAutoUpdate': () => false,
          currentStore:                                () => 'cluster',
        },
        dispatch: jest.fn(),
      };

      return shallowMount(SortableTable, {
        props: {
          headers: [{
            name: 'name', label: 'Name', value: 'name'
          }],
          rows: [{
            id:               'default/pod-1',
            name:             'pod-1',
            stateDescription: 'Container creating',
            stateObj:         { error: false },
          }],
          keyField:     'id',
          tableActions: true,
          rowActions:   false,
          subRows:      true,
        },
        global: {
          provide: { store },
          mocks:   {
            $store:  store,
            $route:  { query: {}, params: {} },
            $router: { replace: jest.fn(), push: jest.fn() },
          },
          directives: {
            'clean-tooltip':   () => {},
            'ui-context':      () => {},
            'trim-whitespace': () => {},
            shortkey:          () => {},
          },
        },
      });
    };

    it('should not set align on main-row checkbox cell so it left-aligns with the header checkbox', () => {
      const wrapper = mountTable();
      const mainRowCheck = wrapper.find('tr.main-row td.row-check');

      expect(mainRowCheck.exists()).toStrictEqual(true);
      expect(mainRowCheck.attributes('align')).toStrictEqual(undefined);
    });

    it('should not set align on state-description sub-row checkbox spacer cell', () => {
      const wrapper = mountTable();
      const subRowCheck = wrapper.find('tr.state-description td.row-check');

      expect(subRowCheck.exists()).toStrictEqual(true);
      expect(subRowCheck.attributes('align')).toStrictEqual(undefined);
    });
  });
});

describe('sortableTable externalPaginationPage', () => {
  type TableVm = { page: number, setPage: (page: number) => void, paginationChanged: () => void };

  const mountTable = (props: Record<string, unknown>) => {
    const store = {
      getters: {
        'prefs/get':                                 () => 10,
        'i18n/t':                                    (key: string) => key,
        'i18n/exists':                               () => false,
        'features/get':                              () => false,
        'uiplugins/tableHeaders':                    () => [],
        'uiplugins/listHooks':                       () => [],
        'management/schemaFor':                      () => null,
        'management/byId':                           () => ({ value: 'v2.17.0' }),
        'cluster/schemaFor':                         () => null,
        'resource-fetch/manualRefreshIsLoading':     () => false,
        'resource-fetch/isTooManyItemsToAutoUpdate': () => false,
        currentStore:                                () => 'cluster',
      },
      dispatch: jest.fn(),
    };

    return shallowMount(SortableTable, {
      props: {
        headers: [{
          name: 'name', label: 'Name', value: 'name'
        }],
        rows:                     [{ id: 'one', name: 'one' }],
        keyField:                 'id',
        externalPaginationResult: { count: 100 },
        ...props,
      },
      global: {
        provide: { store },
        mocks:   {
          $store:  store,
          $route:  { query: {}, params: {} },
          $router: { replace: jest.fn(), push: jest.fn() },
        },
        directives: {
          'clean-tooltip':   () => {},
          'ui-context':      () => {},
          'trim-whitespace': () => {},
          shortkey:          () => {},
        },
      },
    });
  };

  it('should move to the page the list moved to', async() => {
    const wrapper = mountTable({ externalPaginationEnabled: true, externalPaginationPage: 4 });
    const vm = wrapper.vm as unknown as TableVm;

    vm.setPage(4);
    vm.paginationChanged();
    await wrapper.setProps({ externalPaginationPage: 1 });

    expect(vm.page).toStrictEqual(1);
  });

  it('should keep its page when the list hands back the page the table last asked for', async() => {
    const wrapper = mountTable({ externalPaginationEnabled: true, externalPaginationPage: 1 });
    const vm = wrapper.vm as unknown as TableVm;

    vm.setPage(2);
    vm.paginationChanged();
    vm.setPage(3);
    await wrapper.setProps({ externalPaginationPage: 2 });

    expect(vm.page).toStrictEqual(3);
  });

  it('should ignore the page without external pagination', async() => {
    const wrapper = mountTable({ externalPaginationEnabled: false, externalPaginationPage: 1 });
    const vm = wrapper.vm as unknown as TableVm;

    vm.setPage(4);
    await wrapper.setProps({ externalPaginationPage: 2 });

    expect(vm.page).toStrictEqual(4);
  });
});

describe('sortableTable row menu', () => {
  it('should pass the table to the actions asking for it', () => {
    const headers = [{
      name: 'name', label: 'Name', value: 'id'
    }];
    const rows = [{ id: 'one' }, { id: 'two' }];
    const store = createStore({
      getters: {
        'i18n/t':          () => (key: string) => key,
        'prefs/get':       () => () => 10,
        'management/byId': () => () => ({ value: 'v2.17.0' }),
      }
    });
    const wrapper = shallowMount(SortableTable, {
      props:  { headers, rows },
      global: {
        plugins: [store],
        mocks:   {
          $store: store, $route: { query: {} }, $router: { applyQuery: jest.fn() }
        },
        directives: {
          shortkey: () => {}, 'trim-whitespace': () => {}, 'ui-context': () => {}
        },
      },
    });
    const menu = wrapper.findAllComponents(ActionMenu)[1];
    const argsFor = menu.props('actionArgs') as (action: object, resources: unknown[]) => unknown;

    expect(argsFor({ action: 'download', passTable: true }, [menu.props('resource')])).toStrictEqual([{ headers, rows: [rows[1]] }]);
    expect(argsFor({ action: 'promptRemove' }, [menu.props('resource')])).toBeUndefined();
  });
});
