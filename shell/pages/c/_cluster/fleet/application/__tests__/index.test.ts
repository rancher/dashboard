import ListApplications from '@shell/pages/c/_cluster/fleet/application/index.vue';
import { FLEET } from '@shell/config/types';

describe('page: fleet application list', () => {
  describe('fetch', () => {
    it('should load the BundleNamespaceMappings that targetClusters resolves mapped workspaces from', async() => {
      const dispatch = jest.fn().mockResolvedValue([]);
      const $store = { getters: { 'management/schemaFor': () => ({}) }, dispatch };

      await (ListApplications as any).fetch.call({ $store });

      expect(dispatch).toHaveBeenCalledWith('management/findAll', { type: FLEET.BUNDLE_NAMESPACE_MAPPING, opt: undefined });
    });
  });
});
