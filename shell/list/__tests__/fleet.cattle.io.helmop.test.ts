import ListHelmOp from '@shell/list/fleet.cattle.io.helmop.vue';
import { FLEET } from '@shell/config/types';

describe('list: fleet.cattle.io.helmop', () => {
  describe('fetch', () => {
    it('should load the BundleNamespaceMappings that targetClusters resolves mapped workspaces from', async() => {
      const dispatch = jest.fn().mockResolvedValue([]);
      const $store = { getters: { 'management/schemaFor': () => ({}) }, dispatch };

      await (ListHelmOp as any).fetch.call({
        $store, $fetchType: jest.fn(), resource: FLEET.HELM_OP
      });

      expect(dispatch).toHaveBeenCalledWith('management/findAll', { type: FLEET.BUNDLE_NAMESPACE_MAPPING, opt: undefined });
    });
  });
});
