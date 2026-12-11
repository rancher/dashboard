import GitRepoDetail from '@shell/detail/fleet.cattle.io.gitrepo.vue';
import { FLEET } from '@shell/config/types';

jest.mock('@shell/components/ForceDirectedTreeChart', () => ({}));

describe('view: fleet.cattle.io.gitrepo', () => {
  describe('fetch', () => {
    it('should load the BundleNamespaceMappings that targetClusters resolves mapped workspaces from', async() => {
      const dispatch = jest.fn().mockResolvedValue([]);
      const $store = { getters: { 'management/schemaFor': () => ({}) }, dispatch };

      await (GitRepoDetail as any).fetch.call({ $store });

      expect(dispatch).toHaveBeenCalledWith('management/findAll', { type: FLEET.BUNDLE_NAMESPACE_MAPPING, opt: undefined });
    });
  });
});
