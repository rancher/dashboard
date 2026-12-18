import ListGitRepo from '@shell/list/fleet.cattle.io.gitrepo.vue';
import { FLEET } from '@shell/config/types';

describe('list: fleet.cattle.io.gitrepo', () => {
  describe('fetch', () => {
    it('should load the BundleNamespaceMappings that targetClusters resolves mapped workspaces from', async() => {
      const dispatch = jest.fn().mockResolvedValue([]);
      const $store = { getters: { 'management/schemaFor': () => ({}) }, dispatch };

      await (ListGitRepo as any).fetch.call({
        $store, $fetchType: jest.fn(), resource: FLEET.GIT_REPO
      });

      expect(dispatch).toHaveBeenCalledWith('management/findAll', { type: FLEET.BUNDLE_NAMESPACE_MAPPING, opt: undefined });
    });
  });
});
