import { nextTick } from 'vue';
import { shallowMount } from '@vue/test-utils';
import Workload from '@shell/detail/workload/index.vue';
import ResourceTable from '@shell/components/ResourceTable.vue';
import {
  AGE, NAME, NAMESPACE, STATE, HTTP_ROUTE_HOSTNAMES, HTTP_ROUTE_GATEWAYS
} from '@shell/config/table-headers';
import { POD, PVC, WORKLOAD_TYPES } from '@shell/config/types';

jest.mock('@shell/utils/grafana', () => ({ allDashboardsExist: jest.fn().mockResolvedValue(false) }));

describe('workload detail page', () => {
  it('should not have findMatchingIngresses method (logic moved to workload model)', () => {
    expect((Workload.methods as { findMatchingIngresses?: unknown } | undefined)?.findMatchingIngresses).toBeUndefined();
  });

  describe('httpRouteHeaders', () => {
    const configuredHeaders = [STATE, NAME, NAMESPACE, HTTP_ROUTE_HOSTNAMES, HTTP_ROUTE_GATEWAYS, AGE];

    const stub = (overrides: any = {}) => ({
      $store:                      { getters: { 'type-map/headersFor': () => [...configuredHeaders] } },
      httpRouteSchema:             {},
      gatewaySchema:               {},
      httpRoutesAreAllInNamespace: true,
      relatedServices:             [],
      ...overrides,
    });

    const headers = (overrides?: any) => (Workload as any).computed.httpRouteHeaders.call(stub(overrides));

    it('should place the endpoints column immediately before age', () => {
      const names = headers().map((h: any) => h.name);

      expect(names.slice(-2)).toStrictEqual(['httpRouteEndpoints', 'age']);
    });

    it('should not show the endpoints column without the gateway schema', () => {
      const names = headers({ gatewaySchema: null }).map((h: any) => h.name);

      expect(names).not.toContain('httpRouteEndpoints');
      expect(names).toStrictEqual([STATE.name, NAME.name, HTTP_ROUTE_HOSTNAMES.name, HTTP_ROUTE_GATEWAYS.name, AGE.name]);
    });

    it('should drop the namespace column when every route is in the workload namespace', () => {
      expect(headers().map((h: any) => h.name)).not.toContain(NAMESPACE.name);
    });

    it('should keep the namespace column when a route is in another namespace', () => {
      expect(headers({ httpRoutesAreAllInNamespace: false }).map((h: any) => h.name)).toContain(NAMESPACE.name);
    });

    it('should resolve the endpoints value from the route, narrowed to the services of this workload', () => {
      const relatedServices = [{ id: 'gwdemo/demo-app' }];
      const endpoints = [{ link: 'http://demo.example.com/shop', linkDisplay: 'http://demo.example.com/shop' }];
      const endpointsForServices = jest.fn().mockReturnValue(endpoints);

      const col = headers({ relatedServices }).find((h: any) => h.name === 'httpRouteEndpoints');

      expect(col.value({ endpointsForServices })).toStrictEqual(endpoints);
      expect(endpointsForServices).toHaveBeenCalledWith(relatedServices);
    });
  });

  describe('podHeaders', () => {
    const UNSORTABLE = {
      name: 'unsortable', labelKey: 'tableHeaders.unsortable', value: 'unsortable'
    };

    const stub = (paginationEnabled: jest.Mock) => ({
      $store: {
        getters: {
          'type-map/headersFor':       () => [STATE, NAME, NAMESPACE, AGE, UNSORTABLE],
          'cluster/paginationEnabled': paginationEnabled,
        }
      },
      podSchema: {},
    });

    const headers = (paginationEnabled: jest.Mock) => (Workload as any).computed.podHeaders.call(stub(paginationEnabled));

    it('should sort the name column by metadata.name when pagination is enabled for pods', () => {
      const name = headers(jest.fn().mockReturnValue(true)).find((h: any) => h.name === NAME.name);

      expect(name.sort).toStrictEqual(['metadata.name']);
    });

    it('should keep the name column sorted by nameSort when pagination is disabled', () => {
      const name = headers(jest.fn().mockReturnValue(false)).find((h: any) => h.name === NAME.name);

      expect(name.sort).toStrictEqual(['nameSort']);
    });

    it.each([
      [STATE.name, ['stateSort', 'metadata.name']],
      [AGE.name, ['creationTimestamp:desc', 'metadata.name']],
    ])('should break %s column ties by metadata.name when pagination is enabled for pods', (column, expected) => {
      const header = headers(jest.fn().mockReturnValue(true)).find((h: any) => h.name === column);

      expect(header.sort).toStrictEqual(expected);
    });

    it.each([
      [STATE.name, ['stateSort', 'nameSort']],
      [AGE.name, 'creationTimestamp:desc'],
    ])('should keep the %s column sort unchanged when pagination is disabled', (column, expected) => {
      const header = headers(jest.fn().mockReturnValue(false)).find((h: any) => h.name === column);

      expect(header.sort).toStrictEqual(expected);
    });

    it('should leave an unsortable column without a sort when pagination is enabled for pods', () => {
      const header = headers(jest.fn().mockReturnValue(true)).find((h: any) => h.name === UNSORTABLE.name);

      expect(header).toStrictEqual(UNSORTABLE);
    });

    it.each([true, false])('should drop the namespace column when pagination enabled is %s', (enabled) => {
      expect(headers(jest.fn().mockReturnValue(enabled)).map((h: any) => h.name)).not.toContain(NAMESPACE.name);
    });

    it('should not mutate the shared headers', () => {
      headers(jest.fn().mockReturnValue(true));

      expect([NAME.sort, STATE.sort, AGE.sort]).toStrictEqual([['nameSort'], ['stateSort', 'nameSort'], 'creationTimestamp:desc']);
    });

    it('should ask whether pagination is enabled for the pod type', () => {
      const paginationEnabled = jest.fn().mockReturnValue(true);

      headers(paginationEnabled);

      expect(paginationEnabled).toHaveBeenCalledWith({ id: POD });
    });
  });

  describe('storage tab', () => {
    const claim = { id: 'default/web-data', metadata: { name: 'web-data', namespace: 'default' } };

    const TabStub = {
      props:    ['name'],
      template: `<div :data-testid="'tab-' + name"><slot /></div>`,
    };

    const mountWorkload = async({ pvcSchema = {}, claims = [] as any[] }: { pvcSchema?: object | null, claims?: any[] } = {}) => {
      const value = {
        type:                        WORKLOAD_TYPES.DEPLOYMENT,
        metadata:                    { name: 'web', namespace: 'default' },
        spec:                        { template: { spec: { containers: [{ name: 'web' }] } } },
        pods:                        [],
        relatedServices:             [],
        matchingIngresses:           [],
        fetchSummaries:              jest.fn().mockResolvedValue(undefined),
        fetchPersistentVolumeClaims: jest.fn().mockResolvedValue(claims),
      };

      const $store = {
        getters: {
          'cluster/schemaFor':   (type: string) => (type === PVC ? pvcSchema : undefined),
          'type-map/headersFor': () => [STATE, NAME, NAMESPACE, AGE],
          currentStore:          () => 'cluster',
          currentCluster:        { id: 'local' },
        },
        dispatch: jest.fn().mockResolvedValue(undefined),
      };

      const wrapper = shallowMount(Workload, {
        props:  { value },
        global: {
          mocks: { $store, $fetchState: { pending: false } },
          stubs: { ResourceTabs: { template: '<div><slot /></div>' }, Tab: TabStub },
        },
      });

      await (Workload as any).fetch.call(wrapper.vm);
      await nextTick();

      return { wrapper, value };
    };

    it('should list the mounted claims in a resource table', async() => {
      const { wrapper } = await mountWorkload({ claims: [claim] });
      const tables = wrapper.find('[data-testid="tab-storage"]').findAllComponents(ResourceTable);

      expect(tables).toHaveLength(1);
      expect(tables[0].props('rows')).toStrictEqual([claim]);
    });

    it('should not show the empty caption when the workload mounts a claim', async() => {
      const { wrapper } = await mountWorkload({ claims: [claim] });

      expect(wrapper.find('[data-testid="tab-storage"]').text()).not.toContain('%workload.detail.cannotFindStorage%');
    });

    it('should show the empty caption when the workload mounts no claims', async() => {
      const { wrapper } = await mountWorkload({ claims: [] });

      expect(wrapper.find('[data-testid="tab-storage"]').text()).toContain('%workload.detail.cannotFindStorage%');
    });

    it('should not render a resource table when the workload mounts no claims', async() => {
      const { wrapper } = await mountWorkload({ claims: [] });

      expect(wrapper.find('[data-testid="tab-storage"]').findAllComponents(ResourceTable)).toHaveLength(0);
    });

    it('should hide the storage tab without the PVC schema', async() => {
      const { wrapper } = await mountWorkload({ pvcSchema: null, claims: [claim] });

      expect(wrapper.find('[data-testid="tab-storage"]').exists()).toBe(false);
    });

    it('should not fetch claims without the PVC schema', async() => {
      const { value } = await mountWorkload({ pvcSchema: null, claims: [claim] });

      expect(value.fetchPersistentVolumeClaims).not.toHaveBeenCalled();
    });

    it('should fetch claims when the PVC schema is available', async() => {
      const { value } = await mountWorkload({ claims: [claim] });

      expect(value.fetchPersistentVolumeClaims).toHaveBeenCalledWith();
    });
  });
});
