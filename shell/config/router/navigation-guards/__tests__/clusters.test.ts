import { loadClusters } from '@shell/config/router/navigation-guards/clusters';
import { getProductFromRoute } from '@shell/utils/router';
import { NAME as FLEET_NAME } from '@shell/config/product/fleet';

jest.mock('@shell/utils/router', () => ({
  routeRequiresAuthentication: () => true,
  getClusterFromRoute:         () => '_',
  getPackageFromRoute:         () => undefined,
  getProductFromRoute:         jest.fn(),
}));
jest.mock('@shell/utils/product', () => ({ setProduct: jest.fn() }));
jest.mock('@shell/utils/resource', () => ({ validateResource: jest.fn() }));

const TO = {
  name: 'to', fullPath: '/to', params: { cluster: '_' }
};
const FROM = { name: 'from', fullPath: '/from' };

const makeStore = () => ({
  dispatch:   jest.fn(() => Promise.resolve()),
  getters:    { savedWorkspaces: ['team-a', 'fleet-default'] },
  $extension: { getPlugins: () => ({}) },
});

const navigate = async(from: string, to: string) => {
  (getProductFromRoute as jest.Mock).mockImplementation((route) => (route === TO ? to : from));

  const store = makeStore();
  const next = jest.fn();

  await loadClusters(TO, FROM, next, { store });

  return { store, next };
};

describe('navigation-guards/clusters', () => {
  it('should restore the saved workspaces when entering Continuous Delivery', async() => {
    const { store, next } = await navigate('explorer', FLEET_NAME);

    expect(store.dispatch).toHaveBeenCalledWith('restoreWorkspace', { value: ['team-a', 'fleet-default'] });
    expect(next).toHaveBeenCalledWith();
  });

  it('should not restore the workspaces when moving within Continuous Delivery', async() => {
    const { store } = await navigate(FLEET_NAME, FLEET_NAME);

    expect(store.dispatch).not.toHaveBeenCalledWith('restoreWorkspace', expect.anything());
  });
});
