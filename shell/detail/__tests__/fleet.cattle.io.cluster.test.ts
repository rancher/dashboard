import { shallowMount } from '@vue/test-utils';
import FleetDetailCluster from '@shell/detail/fleet.cattle.io.cluster.vue';
import FleetApplications from '@shell/components/fleet/FleetApplications.vue';

const { resourceCounts } = FleetDetailCluster.computed!;

const CLUSTER_ID = 'fleet-default/c-abc12';

const emptyCounts = {
  ready: 0, desiredReady: 0, waitApplied: 0, modified: 0, orphaned: 0, missing: 0, unknown: 0, notReady: 0
};

const app = (perCluster: Record<string, Record<string, number>>) => ({ statusResourceCountsForCluster: (clusterId: string) => perCluster[clusterId] || {} });

describe('view: fleet.cattle.io.cluster', () => {
  describe('resourceCounts', () => {
    it('should leave out resources that no App Bundle deployed, such as the Fleet agent', () => {
      const result = resourceCounts.call({
        clusterId: CLUSTER_ID,
        value:     {
          status: {
            resourceCounts: {
              ...emptyCounts, ready: 8, desiredReady: 9, notReady: 1
            }
          }
        },
        rows: [app({ [CLUSTER_ID]: { ready: 2, desiredReady: 3 } })],
      });

      expect(result).toStrictEqual({
        ...emptyCounts, ready: 2, desiredReady: 3
      });
    });

    it('should add up the counts of every App Bundle on this cluster only', () => {
      const result = resourceCounts.call({
        clusterId: CLUSTER_ID,
        value:     { status: { resourceCounts: emptyCounts } },
        rows:      [
          app({ [CLUSTER_ID]: { ready: 2, desiredReady: 2 }, 'fleet-default/c-other': { ready: 5, desiredReady: 5 } }),
          app({
            [CLUSTER_ID]: {
              ready: 1, desiredReady: 3, notReady: 1, waitApplied: 1
            }
          }),
        ],
      });

      expect(result).toStrictEqual({
        ...emptyCounts, ready: 3, desiredReady: 5, notReady: 1, waitApplied: 1
      });
    });

    it('should keep every state at 0 when no App Bundle targets the cluster', () => {
      const result = resourceCounts.call({
        clusterId: CLUSTER_ID,
        value:     {
          status: {
            resourceCounts: {
              ...emptyCounts, ready: 6, desiredReady: 6
            }
          }
        },
        rows: [],
      });

      expect(result).toStrictEqual(emptyCounts);
    });

    it('should not fail on a cluster without a status yet', () => {
      const result = resourceCounts.call({
        clusterId: CLUSTER_ID,
        value:     {},
        rows:      [app({ [CLUSTER_ID]: { ready: 1, desiredReady: 1 } })],
      });

      expect(result).toStrictEqual({ ready: 1, desiredReady: 1 });
    });
  });

  it('should list every app bundle that targets the cluster, whatever workspaces are selected', () => {
    const clusterId = 'team-a/c-1';
    const gitRepo = {
      id: 'team-a/repo', targetClusters: [{ id: clusterId }], ...app({})
    };
    const otherGitRepo = {
      id: 'team-a/other', targetClusters: [{ id: 'team-a/c-2' }], ...app({})
    };
    const wrapper = shallowMount(FleetDetailCluster, {
      props: {
        value: {
          id: clusterId, namespace: 'team-a', metadata: { labels: {} }, status: { resourceCounts: {} }
        }
      },
      data:   (() => ({ gitRepos: [gitRepo, otherGitRepo] })) as any,
      global: {
        mocks: {
          $store: {
            getters: { selectedWorkspaces: [], 'i18n/t': (key: string) => key },
            commit:  jest.fn(),
          },
          $fetchState: { pending: false },
        },
        stubs: {
          ResourceTabs: { template: '<div><slot /></div>' },
          Tab:          { template: '<div><slot /></div>' },
        },
      },
    });
    const applications = wrapper.findComponent(FleetApplications);

    expect(applications.props('rows')).toStrictEqual([gitRepo]);
    expect(applications.attributes('ignore-filter')).toBe('true');
  });
});
