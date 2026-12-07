import Project from '@shell/models/management.cattle.io.project';
import { MANAGEMENT } from '@shell/config/types';
import { HARVESTER_NAME as HARVESTER } from '@shell/config/features';
import { NAME as EXPLORER } from '@shell/config/product/explorer';

describe('class Project', () => {
  const createProject = (currentProduct: { name: string, inStore: string }, currentClusterId: string) => {
    const ctx = {
      getters:     { schemaFor: () => ({ attributes: { namespaced: true } }) },
      rootGetters: {
        currentProduct,
        productId: currentProduct.name,
        clusterId: currentClusterId,
      },
      rootState: { $extension: { getPlugins: () => ({}) } },
    };

    return new Project({
      id:       'local/p-abcde',
      type:     MANAGEMENT.PROJECT,
      metadata: { name: 'p-abcde', namespace: 'local' },
      spec:     { clusterName: 'local' },
    }, ctx);
  };

  describe('detailLocation', () => {
    it.each([
      ['auth', 'c-m-other'],
      ['settings', 'c-m-other'],
      [EXPLORER, 'local'],
    ])('should link to the project in its own cluster in the explorer when the current product is %p and the current cluster is %p', (product, currentClusterId) => {
      const project = createProject({ name: product, inStore: 'management' }, currentClusterId);

      expect(project.detailLocation).toStrictEqual({
        name:   'c-cluster-product-resource-namespace-id',
        params: {
          cluster:   'local',
          product:   EXPLORER,
          resource:  MANAGEMENT.PROJECT,
          namespace: 'local',
          id:        'p-abcde',
        }
      });
    });

    it('should keep the harvester route and the current cluster when the current product is harvester', () => {
      const project = createProject({ name: HARVESTER, inStore: HARVESTER }, 'c-m-harvester');

      expect(project.detailLocation).toStrictEqual({
        name:   `${ HARVESTER }-c-cluster-resource-namespace-id`,
        params: {
          product:   HARVESTER,
          cluster:   'c-m-harvester',
          resource:  MANAGEMENT.PROJECT,
          namespace: 'local',
          id:        'p-abcde',
        }
      });
    });
  });

  describe('normanNewProject resource quota cleanup', () => {
    const createProjectWithQuotas = (spec: Record<string, any>) => {
      const setResourceQuotas = jest.fn();
      const normanProject = {
        setAnnotations: jest.fn(),
        setLabels:      jest.fn(),
        setResourceQuotas,
      };
      const ctx = {
        getters:     { schemaFor: () => ({ attributes: { namespaced: true } }) },
        rootGetters: {
          currentCluster:     { id: 'local' },
          'auth/principalId': 'local://user',
        },
        dispatch: jest.fn().mockResolvedValue(normanProject),
      };

      const project = new Project({
        type:     MANAGEMENT.PROJECT,
        metadata: { annotations: {}, labels: {} },
        spec:     { displayName: 'test-proj', ...spec },
      }, ctx);

      return { project, setResourceQuotas };
    };

    it('should strip empty extended quota limits and remove empty extended objects while preserving valid and zero limits', async() => {
      const { project, setResourceQuotas } = createProjectWithQuotas({
        resourceQuota: {
          limit: {
            configMaps: '10',
            pods:       '',
            secrets:    0,
            extended:   {
              'count/deployments.apps': '5',
              'count/jobs.batch':       '',
              'count/cronjobs.batch':   null,
              'count/zero':             '0',
            },
          },
          usedLimit: { extended: { 'count/deployments.apps': '' } },
        },
        namespaceDefaultResourceQuota: { limit: { extended: { 'count/deployments.apps': '   ' } } },
      });

      await project.normanNewProject;

      expect(setResourceQuotas).toHaveBeenCalledWith(expect.objectContaining({
        resourceQuota: {
          limit: {
            configMaps: '10',
            secrets:    0,
            extended:   {
              'count/deployments.apps': '5',
              'count/zero':             '0',
            },
          },
          usedLimit: null,
        },
        namespaceDefaultResourceQuota: null,
      }));
    });
  });
});
