import { createRouter, createMemoryHistory, RouteRecordRaw } from 'vue-router';
import { IExtension } from '@shell/core/types';
import { getProductFromRoute } from '@shell/utils/router';
import { GLOBAL_PATH, GLOBAL_ROUTE_NAME } from '../routing';

jest.doMock('@rancher/auto-import', () => ({ importTypes: jest.fn() }), { virtual: true });

const STUB = { template: '<div />' };

/**
 * The subset of shell/config/router/routes.js that the extension's own route competes with.
 * Kept as literal copies of the real paths and names - if those change upstream, this test
 * should be updated alongside them.
 */
const CORE_ROUTES: RouteRecordRaw[] = [
  {
    path: '/c/:cluster/:product/projectsnamespaces', name: 'c-cluster-product-projectsnamespaces', component: STUB
  },
  {
    path: '/c/:cluster/:product/:resource', name: 'c-cluster-product-resource', component: STUB
  },
  {
    path: '/c/:cluster/:product/:resource/create', name: 'c-cluster-product-resource-create', component: STUB
  },
  {
    path: '/c/:cluster/:product/:resource/:id', name: 'c-cluster-product-resource-id', component: STUB
  },
  {
    path: '/c/:cluster/:product/:resource/:namespace/:id', name: 'c-cluster-product-resource-namespace-id', component: STUB
  },
];

/**
 * The routes the extension registers, as its real index gives them to `addRoutes`
 */
async function extensionRoutes(): Promise<RouteRecordRaw[]> {
  const extension = await import('../index');
  const addRoutes = jest.fn();

  extension.default({
    addRoutes, enableServerSidePagination: jest.fn(), addAction: jest.fn(), metadata: {}
  } as any as IExtension);

  return addRoutes.mock.calls[0][0].map(({ route }: any) => ({ ...route, component: STUB }));
}

async function buildRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes:  [{
      path:      '/',
      name:      'default',
      component: STUB,
      children:  [...CORE_ROUTES, ...await extensionRoutes()],
    }],
  });
}

describe('extension: internal-api-ui routes', () => {
  it.each([
    [GLOBAL_PATH],
    [`${ GLOBAL_PATH }?api=/v3/clusters`],
  ])('should resolve %s to the global route, not the core resource route', async(path) => {
    const router = await buildRouter();
    const resolved = router.resolve(path);

    expect(resolved.name).toStrictEqual(GLOBAL_ROUTE_NAME);
    expect(resolved.name).not.toStrictEqual('c-cluster-product-resource');
  });

  it('should have a global path of /c/_/internal-api-global', () => {
    expect(GLOBAL_PATH).toStrictEqual('/c/_/internal-api-global');
  });

  it.each([
    ['/c/local/explorer/pod', 'c-cluster-product-resource'],
    ['/c/local/explorer/pod/default/x', 'c-cluster-product-resource-namespace-id'],
  ])('should still resolve %s through the core routes', async(path, name) => {
    const router = await buildRouter();

    expect(router.resolve(path).name).toStrictEqual(name);
  });

  it('should give no product for the global route', async() => {
    const router = await buildRouter();

    expect(getProductFromRoute(router.resolve(GLOBAL_PATH))).toBeUndefined();
  });

  it('should have route names that are unique against the core routes', async() => {
    const names = [...CORE_ROUTES, ...await extensionRoutes()].map((r) => r.name);

    expect(names).toHaveLength(new Set(names).size);
  });

  it.each([
    ['/v3/clusters'],
    ['/v1/configmaps?pagesize=10&filter=a=b&filter=c=d'],
    ['/v1/pods?filter=metadata.name=a&b'],
    ['/v1/pods?filter=a="x y"'],
    ['/v1/pods?filter=metadata.name%22x%22'],
    ['/v1/pods?filter=a+b'],
    ['/v1/pods?filter=a#b'],
    ['/v1/pods?filter=metadata.labels[app.kubernetes.io/name]=x&filter=b in (c,d)'],
    ['/k8s/clusters/c-1/v1/pods?limit=5&exclude=metadata.managedFields'],
  ])('should round trip the api query for %s', async(api) => {
    const router = await buildRouter();

    await router.push({ path: GLOBAL_PATH, query: { api } });

    expect(router.currentRoute.value.name).toStrictEqual(GLOBAL_ROUTE_NAME);
    expect(router.currentRoute.value.query.api).toStrictEqual(api);
  });
});
