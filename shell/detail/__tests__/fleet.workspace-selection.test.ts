import DetailGitRepo from '@shell/detail/fleet.cattle.io.gitrepo.vue';
import DetailHelmOp from '@shell/detail/fleet.cattle.io.helmop.vue';
import DetailFleetCluster from '@shell/detail/fleet.cattle.io.cluster.vue';

jest.mock('@shell/components/ForceDirectedTreeChart', () => ({ __esModule: true, default: {} }));

describe.each([
  ['fleet.cattle.io.gitrepo', DetailGitRepo],
  ['fleet.cattle.io.helmop', DetailHelmOp],
  ['fleet.cattle.io.cluster', DetailFleetCluster],
])('view: %s', (_, Detail) => {
  const open = (selectedWorkspaces: string[]) => {
    const store = { getters: { selectedWorkspaces }, commit: jest.fn() };

    (Detail as any).created.call({ $store: store, value: { namespace: 'team-a' } });

    return store;
  };

  it('should switch the header to the workspace of the resource when the selection does not show it', () => {
    const store = open(['fleet-default']);

    expect(store.commit).toHaveBeenCalledWith('updateWorkspace', { value: ['team-a'], getters: store.getters });
  });

  it('should leave a selection that already shows the workspace of the resource alone', () => {
    const store = open(['fleet-default', 'team-a']);

    expect(store.commit).not.toHaveBeenCalled();
  });
});
