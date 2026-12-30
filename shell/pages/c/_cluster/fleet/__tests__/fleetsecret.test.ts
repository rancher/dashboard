import { shallowMount } from '@vue/test-utils';
import FleetSecretsPage from '@shell/pages/c/_cluster/fleet/fleetsecret.vue';

describe('page: Fleet secret', () => {
  const mountPage = (workspace: string) => {
    const $store = { getters: { workspace }, commit: jest.fn() };

    shallowMount(FleetSecretsPage, {
      global: {
        mocks: { $store, $route: { params: { namespace: 'fleet-local', id: 'my-secret' } } },
        stubs: { ResourceDetail: true },
      },
    });

    return $store;
  };

  it('should move the header to the workspace of the secret', () => {
    const $store = mountPage('fleet-default');

    expect($store.commit).toHaveBeenCalledWith('updateWorkspace', { value: 'fleet-local', getters: $store.getters });
  });

  it('should leave the header alone when it already shows the secret\'s workspace', () => {
    const $store = mountPage('fleet-local');

    expect($store.commit).not.toHaveBeenCalled();
  });
});
