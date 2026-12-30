import { shallowMount } from '@vue/test-utils';
import ListSecret from '@shell/list/secret.vue';
import PaginatedResourceTable from '@shell/components/PaginatedResourceTable.vue';
import { AGE, NAME, NAMESPACE, STATE } from '@shell/config/table-headers';
import { TableColumn } from '@shell/types/store/type-map';
import { STEVE_AGE_COL, STEVE_NAME_COL, STEVE_NAMESPACE_COL, STEVE_STATE_COL } from '@shell/config/pagination-table-headers';

describe('list: secret', () => {
  const mountList = async(props = {}) => {
    const wrapper = shallowMount(ListSecret, {
      props: {
        resource: 'secret', schema: { id: 'secret' }, ...props
      },
      global: {
        mocks: {
          $store: {
            getters: {
              'management/schemaFor': () => undefined,
              'management/byId':      () => undefined,
              'type-map/headersFor':  (schema: object, pagination: boolean) => (pagination ? [STEVE_STATE_COL, STEVE_NAME_COL, STEVE_NAMESPACE_COL, STEVE_AGE_COL] : [STATE, NAME, NAMESPACE, AGE]),
              'prefs/get':            () => false,
              currentStore:           () => 'cluster',
              currentCluster:         { id: 'local' },
            },
            dispatch: jest.fn(),
          },
          $fetchState: { pending: false },
          $route:      { query: {}, params: {} },
        },
        stubs: { Masthead: true },
      },
    });

    await wrapper.vm.$nextTick();

    return wrapper.findComponent(PaginatedResourceTable);
  };
  const names = (headers: unknown[]) => (headers as TableColumn[]).map(({ name }) => name);

  it('should show the namespace column', async() => {
    const table = await mountList();

    expect(names(table.props('headers'))).toStrictEqual(['state', 'name', 'namespace', 'age']);
    expect(names(table.props('paginationHeaders'))).toStrictEqual(['state', 'name', 'namespace', 'age']);
    expect(table.props('groupable')).toBeNull();
  });

  it('should leave it and the namespace grouping out when its rows are all in one namespace', async() => {
    const table = await mountList({ hideNamespace: true });

    expect(names(table.props('headers'))).toStrictEqual(['state', 'name', 'age']);
    expect(names(table.props('paginationHeaders'))).toStrictEqual(['state', 'name', 'age']);
    expect(table.props('groupable')).toBe(false);
  });
});
