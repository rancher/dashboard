import { shallowMount } from '@vue/test-utils';
import DetailFleetCluster from '@shell/detail/fleet.cattle.io.cluster.vue';
import FleetApplications from '@shell/components/fleet/FleetApplications.vue';

describe('view: fleet.cattle.io.cluster', () => {
  it('should list every app bundle that targets the cluster, whatever workspaces are selected', () => {
    const clusterId = 'team-a/c-1';
    const gitRepo = { id: 'team-a/repo', targetClusters: [{ id: clusterId }] };
    const otherGitRepo = { id: 'team-a/other', targetClusters: [{ id: 'team-a/c-2' }] };
    const wrapper = shallowMount(DetailFleetCluster, {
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
