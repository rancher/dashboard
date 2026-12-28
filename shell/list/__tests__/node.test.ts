import { shallowMount } from '@vue/test-utils';
import ListNode from '@shell/list/node.vue';
import { NODE, POD } from '@shell/config/types';
import { NODE_ROLES } from '@shell/config/labels-annotations';

describe('list: node', () => {
  const ROLE_HEADERS = [{ name: 'name' }, { name: 'controlPlane' }, { name: 'etcd' }, { name: 'worker' }, { name: 'age' }];

  const createWrapper = ({
    canPaginate = false, canListPods = false, headers = [{ name: 'name' }, { name: 'age' }], nodes = [] as any[], page = [] as any[], pending = false
  } = {}) => {
    const dispatch = jest.fn((action: string) => Promise.resolve(action === 'cluster/findPage' ? { data: page } : []));
    const getters = {
      'cluster/schemaFor':         jest.fn((type: string) => (type === POD && !canListPods ? undefined : { id: type })),
      'rancher/schemaFor':         jest.fn(() => undefined),
      'management/schemaFor':      jest.fn(() => undefined),
      'cluster/all':               jest.fn(() => nodes),
      'cluster/paginationEnabled': jest.fn(() => canPaginate),
      'type-map/headersFor':       jest.fn(() => headers),
      'prefs/get':                 jest.fn(),
      'i18n/t':                    (key: string) => key,
      currentCluster:              { provClusterId: 'fleet-default/a-cluster' },
    };

    return shallowMount(ListNode, {
      props:  { resource: 'node', schema: { id: 'node' } as any },
      global: { mocks: { $store: { getters, dispatch }, $fetchState: { pending } } },
    });
  };

  const podsRequests = (wrapper: any) => wrapper.vm.$store.dispatch.mock.calls.filter(([, args]: any[]) => args?.type === POD || args === POD);
  const names = (headers: any[]) => headers.map((header: any) => header.name);

  it.each([
    ['headers', {}],
    ['paginationHeaders', { canPaginate: true }],
  ])('should add the pods column before the last column of the %s, from the node, even when the user can not list pods', (computed, opts) => {
    const wrapper: any = createWrapper(opts);
    const headers = wrapper.vm[computed];

    expect(names(headers)).toStrictEqual(['name', 'pods', 'age']);
    expect(headers[1].getValue({ podUsagePercentage: '25' })).toStrictEqual('25');
  });

  it('should not fetch pods for the pods column, even when the user can list them', async() => {
    const wrapper: any = createWrapper({ canListPods: true });

    await wrapper.vm.fetchSecondaryResources({ canPaginate: false });
    await wrapper.vm.fetchPageSecondaryResources({
      canPaginate: true, force: false, page: [{ id: 'node-1' }]
    });
    wrapper.unmount();

    expect(podsRequests(wrapper)).toStrictEqual([]);
  });

  describe('etcd and worker columns', () => {
    describe('paginated', () => {
      it('should ask for one node with an etcd or worker label, without caching or watching it', async() => {
        const wrapper: any = createWrapper({ canPaginate: true });

        await wrapper.vm.$options.fetch.call(wrapper.vm);

        const [, { type, opt }] = wrapper.vm.$store.dispatch.mock.calls.find(([action]: string[]) => action === 'cluster/findPage');

        expect({
          type,
          transient: opt.transient,
          watch:     opt.watch,
          pageSize:  opt.pagination.pageSize,
          fields:    opt.pagination.filters.map((filter: any) => filter.fields.map((field: any) => `${ field.field } exists=${ field.exists }`)),
        }).toStrictEqual({
          type:      NODE,
          transient: true,
          watch:     false,
          pageSize:  1,
          fields:    [[`metadata.labels[${ NODE_ROLES.ETCD }] exists=true`, `metadata.labels[${ NODE_ROLES.WORKER }] exists=true`]],
        });
      });

      it.each([
        ['a node has one of the labels', [{ id: 'node-1' }], ['name', 'controlPlane', 'etcd', 'worker', 'pods', 'age']],
        ['no node has either label', [], ['name', 'controlPlane', 'pods', 'age']],
      ])('should show the columns that apply when %s', async(_, page, expected) => {
        const wrapper: any = createWrapper({
          canPaginate: true, headers: ROLE_HEADERS, page
        });

        await wrapper.vm.$options.fetch.call(wrapper.vm);

        expect(names(wrapper.vm.paginationHeaders)).toStrictEqual(expected);
      });

      it('should keep the columns when the request fails', async() => {
        const wrapper: any = createWrapper({ canPaginate: true, headers: ROLE_HEADERS });

        wrapper.vm.$store.dispatch.mockImplementation(() => Promise.reject(new Error('nope')));

        await expect(wrapper.vm.$options.fetch.call(wrapper.vm)).rejects.toThrow('nope');
        expect(names(wrapper.vm.paginationHeaders)).toStrictEqual(['name', 'controlPlane', 'etcd', 'worker', 'pods', 'age']);
      });
    });

    describe('not paginated', () => {
      const nodeWith = (labels: Record<string, string>) => ({ labels, status: { nodeInfo: { operatingSystem: 'linux' } } });

      it.each([
        ['a node has an etcd label', [nodeWith({ [NODE_ROLES.CONTROL_PLANE]: 'true', [NODE_ROLES.ETCD]: 'true' })], true],
        ['a node has a worker label', [nodeWith({ [NODE_ROLES.WORKER]: 'true' })], true],
        ['no node has either label', [nodeWith({ [NODE_ROLES.CONTROL_PLANE]: '' }), nodeWith({})], false],
        ['there are no nodes yet', [], true],
      ])('given %s should show them: %p', (_, nodes, shown) => {
        const wrapper: any = createWrapper({ headers: ROLE_HEADERS, nodes });
        const expected = shown ? ['name', 'controlPlane', 'etcd', 'worker', 'pods', 'age'] : ['name', 'controlPlane', 'pods', 'age'];

        expect(names(wrapper.vm.headers)).toStrictEqual(expected);
      });

      it('should not ask the api, all the nodes are in hand', async() => {
        const wrapper: any = createWrapper({ headers: ROLE_HEADERS });

        await wrapper.vm.$options.fetch.call(wrapper.vm);

        expect(wrapper.vm.$store.dispatch).not.toHaveBeenCalledWith('cluster/findPage', expect.anything());
      });
    });

    it('should hold the list back until it knows which columns to show', () => {
      const wrapper = createWrapper({ canPaginate: true, pending: true });

      expect(wrapper.findComponent({ name: 'PaginatedResourceTable' }).exists()).toStrictEqual(false);
    });
  });
});
