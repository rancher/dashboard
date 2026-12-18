import FleetApplications from '@shell/components/fleet/FleetApplications.vue';
import {
  STATE,
  FLEET_APPLICATION_CLUSTERS_READY,
  FLEET_APPLICATION_RESOURCES_SUMMARY,
  FLEET_REPO_CLUSTER_SUMMARY,
} from '@shell/config/table-headers';

const { headers } = FleetApplications.computed!;

const CLUSTER_ID = 'fleet-default/c-abc12';

describe('component: FleetApplications', () => {
  describe('headers', () => {
    it('should show the resources of every cluster outside a cluster page', () => {
      const names = headers.call({ isClusterView: false }).map((h) => h.name);

      expect(names).toContain(FLEET_APPLICATION_RESOURCES_SUMMARY.name);
      expect(names).not.toContain(FLEET_REPO_CLUSTER_SUMMARY.name);
    });

    it('should show the resources of this cluster only on a cluster page', () => {
      const result = headers.call({ isClusterView: true, clusterId: CLUSTER_ID });
      const names = result.map((h) => h.name);

      expect(names).not.toContain(FLEET_APPLICATION_RESOURCES_SUMMARY.name);

      const summary = result.find((h) => h.name === FLEET_REPO_CLUSTER_SUMMARY.name);

      expect(summary && 'formatterOpts' in summary && summary.formatterOpts).toStrictEqual({ clusterId: CLUSTER_ID });
    });

    it('should keep the App Bundle state and its clusters ready on a cluster page', () => {
      const names = headers.call({ isClusterView: true, clusterId: CLUSTER_ID }).map((h) => h.name);

      expect(names).toContain(STATE.name);
      expect(names).toContain(FLEET_APPLICATION_CLUSTERS_READY.name);
    });
  });
});
