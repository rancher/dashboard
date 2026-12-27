import { createMemoryHistory, createRouter } from 'vue-router';
import { extendRouter } from '@shell/plugins/extend-router';

const page = { template: '<div />' };
const nextTask = () => new Promise((resolve) => setTimeout(resolve));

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

  return router as typeof router & {
    applyQuery: (query: Record<string, unknown>) => Promise<unknown> | undefined,
    isLeavingPage: () => boolean
  };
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

describe('extendRouter: isLeavingPage', () => {
  it('should be true until the other page is reached', async() => {
    const router = await routerAt('/charts');

    expect(router.isLeavingPage()).toBe(false);

    const navigation = router.push('/repositories');

    await nextTask();
    expect(router.isLeavingPage()).toBe(true);
    await navigation;
    expect(router.isLeavingPage()).toBe(false);
  });

  it('should be false when only the query or hash changes', async() => {
    const router = await routerAt('/charts');

    router.beforeResolve(() => new Promise<void>((resolve) => setTimeout(resolve, 20)));
    const navigation = router.push('/charts?q=a#tab');

    await nextTask();
    expect(router.isLeavingPage()).toBe(false);
    await navigation;
  });

  it('should be false once leaving was refused or failed', async() => {
    const router = await routerAt('/charts');
    const stopRefusing = router.beforeEach(() => false);

    await router.push('/repositories');
    expect(router.isLeavingPage()).toBe(false);

    stopRefusing();
    router.beforeEach(() => {
      throw new Error('failed');
    });
    await expect(router.push('/repositories')).rejects.toThrow('failed');
    expect(router.isLeavingPage()).toBe(false);
  });

  it('should stay true when a newer navigation replaces the one in progress', async() => {
    const router = await routerAt('/charts');
    const first = router.push('/repositories?a=1');
    const second = router.push('/repositories?a=2');

    await first;
    expect(router.isLeavingPage()).toBe(true);
    await second;
    expect(router.isLeavingPage()).toBe(false);
  });
});
