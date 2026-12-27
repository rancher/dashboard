import { createMemoryHistory, createRouter } from 'vue-router';
import { extendRouter } from '@shell/plugins/extend-router';

const page = { template: '<div />' };

const routerAt = async(path: string) => {
  const router = createRouter({
    history: createMemoryHistory(),
    routes:  [
      { path: '/charts', component: page },
      { path: '/repositories', component: () => new Promise<typeof page>((resolve) => setTimeout(() => resolve(page), 20)) },
    ]
  });

  extendRouter(router);
  await router.push(path);

  return router as typeof router & { applyQuery: (query: Record<string, unknown>) => Promise<unknown> | undefined };
};

describe('extendRouter: applyQuery', () => {
  it.each([
    ['an unset value', '/charts', { q: undefined }],
    ['an empty list', '/charts', { repo: [] }],
    ['the value it has', '/charts?q=a', { q: 'a' }],
  ])('should not cancel a navigation in progress when given %s', async(_, path, query) => {
    const router = await routerAt(path);
    const navigation = router.push('/repositories');

    router.applyQuery(query);
    await navigation;

    expect(router.currentRoute.value.path).toBe('/repositories');
  });

  it.each([
    ['set a value', '/charts?a=1', { q: 'b' }, '/charts?a=1&q=b'],
    ['remove a value', '/charts?a=1&q=b', { q: undefined }, '/charts?a=1'],
    ['set a list', '/charts', { repo: ['x', 'y'] }, '/charts?repo=x&repo=y'],
    ['keep the hash', '/charts#tab', { q: 'b' }, '/charts?q=b#tab'],
  ])('should %s', async(_, path, query, expected) => {
    const router = await routerAt(path);

    await router.applyQuery(query);

    expect(router.currentRoute.value.fullPath).toBe(expected);
  });
});
