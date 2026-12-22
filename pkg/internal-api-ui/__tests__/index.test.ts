import { ActionLocation, IExtension } from '@shell/core/types';
import { PAGINATION_CONFIG, PAGINATION_CONTEXT } from '../config/pagination';
import { GLOBAL_PATH, GLOBAL_ROUTE_NAME } from '../routing';
import { MANAGEMENT } from '@shell/config/types';

jest.doMock('@rancher/auto-import', () => ({ importTypes: jest.fn() }), { virtual: true });

function createMockExtension() {
  return {
    extendProduct:              jest.fn(),
    addProduct:                 jest.fn(),
    addRoutes:                  jest.fn(),
    addAction:                  jest.fn(),
    enableServerSidePagination: jest.fn(),
    register:                   jest.fn(),
    metadata:                   {},
  } as any as IExtension;
}

function createMockStore() {
  return { $shell: { slideIn: { open: jest.fn() } } };
}

async function registerExtension(store = createMockStore()) {
  const plugin = await import('../index');
  const mock = createMockExtension();

  plugin.default(mock, { store });

  return mock;
}

describe('extension: internal-api-ui', () => {
  describe('routes', () => {
    const routesOf = async() => {
      const mock = await registerExtension();

      expect(mock.addRoutes).toHaveBeenCalledTimes(1);

      return (mock.addRoutes as jest.Mock).mock.calls[0][0];
    };

    it('should add the one global route', async() => {
      const routes = await routesOf();

      expect(routes).toHaveLength(1);
      expect(routes[0].route.name).toStrictEqual(GLOBAL_ROUTE_NAME);
      expect(GLOBAL_ROUTE_NAME).toStrictEqual('internal-api-ui-global');
      expect(GLOBAL_PATH).toStrictEqual('/internal-api-global');
      expect(routes[0].route.path).toStrictEqual(GLOBAL_PATH);
    });

    it('should add it under the plain parent', async() => {
      expect((await routesOf())[0].parent).toStrictEqual('plain');
    });

    it('should give it the blank cluster in its meta', async() => {
      expect((await routesOf())[0].route.meta.cluster).toStrictEqual('_');
    });

    it('should give it no product', async() => {
      expect((await routesOf())[0].route.meta.product).toBeUndefined();
    });
  });

  it('should not extend a product', async() => {
    const mock = await registerExtension();

    expect(mock.extendProduct).not.toHaveBeenCalled();
  });

  it('should use package.json as the metadata', async() => {
    const mock = await registerExtension();

    expect(mock.metadata).toStrictEqual(require('../package.json'));
  });

  it('should pass the internal store to the resource action, which opens the slide-in through it', async() => {
    const store = createMockStore();
    const mock = await registerExtension(store);
    const call = (mock.addAction as jest.Mock).mock.calls.find(([location]) => location === ActionLocation.TABLE);
    const resource = {
      links:        { self: '/v1/pods/ns/x' },
      $getters:     { storeName: 'management' },
      $rootGetters: { clusterId: 'c-1' },
    };

    call[2].invoke({}, [resource]);

    expect(store.$shell.slideIn.open).toHaveBeenCalledTimes(1);
  });

  it('should enable server side pagination once with its config', async() => {
    const mock = await registerExtension();

    expect(mock.enableServerSidePagination).toHaveBeenCalledTimes(1);
    expect(mock.enableServerSidePagination).toHaveBeenCalledWith(PAGINATION_CONFIG);
  });

  it('should page management clusters', () => {
    expect(PAGINATION_CONFIG.management?.resources?.enableSome?.enabled).toStrictEqual([{ resource: MANAGEMENT.CLUSTER, context: expect.anything() }]);
  });

  it('should page them in its own context', () => {
    expect(PAGINATION_CONTEXT).toStrictEqual('internal-api-ui');
    expect(PAGINATION_CONFIG.management?.resources?.enableSome?.enabled).toStrictEqual([{ resource: expect.anything(), context: ['internal-api-ui'] }]);
  });
});
