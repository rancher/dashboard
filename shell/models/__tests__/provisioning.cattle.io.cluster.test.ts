import ProvCluster from '@shell/models/provisioning.cattle.io.cluster';
import MgmtCluster from '@shell/models/management.cattle.io.cluster';
import { IMPORTED_DAY_2_OPS } from '@shell/config/features';
import { OPERATION_ANNOTATIONS } from '@shell/config/labels-annotations';
import { SETTING } from '@shell/config/settings';
import { MANAGEMENT, OPERATION, LOCAL_CLUSTER, NAMESPACE } from '@shell/config/types';
import { createOperationCR } from '@shell/utils/operation-cr';
import { NAME as EXPLORER } from '@shell/config/product/explorer';
import sideNavService from '@shell/components/nav/TopLevelMenu.helper';

jest.mock('@shell/utils/operation-cr', () => ({ createOperationCR: jest.fn() }));

jest.mock('@shell/components/nav/TopLevelMenu.helper', () => ({
  __esModule: true,
  default:    { helper: { clustersLocal: [] } }
}));

jest.mock('@shell/utils/provider', () => ({
  isHostedProvider: jest.fn().mockImplementation((context, provider) => {
    return ['GKE', 'EKS', 'AKS'].includes(provider);
  }),
  isCAPIProvider: jest.fn().mockImplementation((context, provider) => {
    return ['capa', 'capv'].includes(provider.toLowerCase());
  })
}));

jest.mock('@shell/utils/clipboard', () => {
  return { copyTextToClipboard: jest.fn(() => Promise.resolve({})) };
});

describe('class ProvCluster', () => {
  type PrivateHostedCluster = {
    clusterName: string,
    provisioner: string,
    spec: Record<string, unknown>,
    mgmt: MgmtCluster,
  };

  const gkeClusterWithPrivateEndpoint: PrivateHostedCluster = {
    clusterName: 'test',
    provisioner: 'GKE',
    spec:        { },
    mgmt:        new MgmtCluster({ spec: { gkeConfig: { privateClusterConfig: { enablePrivateEndpoint: true } } } }),
  };

  const eksClusterWithPrivateEndpoint: PrivateHostedCluster = {
    clusterName: 'test',
    provisioner: 'EKS',
    spec:        { },
    mgmt:        new MgmtCluster({ spec: { eksConfig: { privateAccess: true } } }),
  };

  const aksClusterWithPrivateEndpoint: PrivateHostedCluster = {
    clusterName: 'test',
    provisioner: 'AKS',
    spec:        { },
    mgmt:        new MgmtCluster({ spec: { aksConfig: { privateCluster: true } } }),
  };

  // Related to https://github.com/rancher/dashboard/issues/9402
  describe('isHostedKubernetesProvider + isPrivateHostedProvider', () => {
    const testCases: [PrivateHostedCluster, boolean][] = [
      [gkeClusterWithPrivateEndpoint, true],
      [eksClusterWithPrivateEndpoint, true],
      [aksClusterWithPrivateEndpoint, true],
    ];
    const resetMocks = () => {
      // Clear all mock function calls:
      jest.clearAllMocks();
    };

    it.each(testCases)('should return the isHostedKubernetesProvider and isPrivateHostedProvider values properly based on the props data', (clusterData, expected) => {
      const cluster = new ProvCluster({ spec: clusterData.spec });

      jest.spyOn(clusterData.mgmt, 'provCluster', 'get').mockReturnValue(
        clusterData
      );

      jest.spyOn(cluster, 'mgmt', 'get').mockReturnValue(
        clusterData.mgmt
      );
      jest.spyOn(clusterData.mgmt, 'provisioner', 'get').mockReturnValue(
        clusterData.provisioner
      );

      expect(cluster.isRke2).toBe(false);
      expect(cluster.isHostedKubernetesProvider).toBe(expected);
      expect(cluster.isPrivateHostedProvider).toBe(expected);
      resetMocks();
    });
  });

  describe('isImported', () => {
    const testCases = [
      {
        description: 'should return false for a local cluster',
        clusterData: { isLocal: true },
        expected:    false
      },
      {
        description: 'should return true for an imported k3s cluster',
        clusterData: {
          isLocal: false,
          mgmt:    { status: { provider: 'k3s', driver: 'k3s' } }
        },
        expected: true
      },
      {
        description: 'should return true for an imported k3s cluster in waiting state',
        clusterData: {
          isLocal: false,
          mgmt:    { status: { provider: undefined, driver: 'k3s' } }
        },
        expected: true
      },
      {
        description: 'should return true for an imported rke2 cluster in waiting state',
        clusterData: {
          isLocal: false,
          mgmt:    { status: { provider: undefined, driver: 'rke2' } }
        },
        expected: true
      },
      {
        description: 'should return false for a provisioned k3s cluster',
        clusterData: {
          isLocal: false,
          mgmt:    { status: { provider: 'k3s', driver: 'imported' } }
        },
        expected: false
      },
      {
        description: 'should return true for an imported rke2 cluster',
        clusterData: {
          isLocal: false,
          mgmt:    { status: { provider: 'rke2', driver: 'rke2' } }
        },
        expected: true
      },
      {
        description: 'should return false for a provisioned rke2 cluster',
        clusterData: {
          isLocal: false,
          mgmt:    { status: { provider: 'rke2', driver: 'imported' } }
        },
        expected: false
      },
      {
        description: 'should return true for an imported hosted cluster',
        clusterData: {
          isLocal:                    false,
          isHostedKubernetesProvider: true,
          providerConfig:             { imported: true },
          mgmt:                       { status: { provider: '', driver: 'EKS' } }
        },
        expected: true
      },
      {
        description: 'should return false for a provisioned hosted cluster',
        clusterData: {
          isLocal:                    false,
          isHostedKubernetesProvider: true,
          providerConfig:             { imported: false },
          mgmt:                       { status: { provider: '', driver: 'EKS' } }
        },
        expected: false
      },
      {
        description: 'should return true for a generic imported cluster',
        clusterData: {
          isLocal:     false,
          provisioner: 'imported'
        },
        expected: true
      },
      {
        description: 'should return false for a generic provisioned cluster',
        clusterData: {
          isLocal:     false,
          provisioner: 'rke2'
        },
        expected: false
      }
    ];
    const resetMocks = () => {
      // Clear all mock function calls:
      jest.clearAllMocks();
    };

    it.each(testCases)('$description', ({ clusterData, expected }) => {
      const mgmtCluster = new MgmtCluster(clusterData.mgmt || {});
      const cluster = new ProvCluster({});

      // Mock getters
      jest.spyOn(cluster, 'mgmt', 'get').mockReturnValue(
        mgmtCluster
      );
      jest.spyOn(mgmtCluster, 'provCluster', 'get').mockReturnValue(
        cluster
      );
      if (clusterData.isLocal !== undefined) {
        jest.spyOn(mgmtCluster, 'isLocal', 'get').mockReturnValue(clusterData.isLocal);
      }
      if (clusterData.isHostedKubernetesProvider !== undefined) {
        jest.spyOn(mgmtCluster, 'isHostedKubernetesProvider', 'get').mockReturnValue(clusterData.isHostedKubernetesProvider);
      }
      if (clusterData.providerConfig !== undefined) {
        jest.spyOn(cluster, 'providerConfig', 'get').mockReturnValue(clusterData.providerConfig);
      }
      if (clusterData.provisioner !== undefined) {
        jest.spyOn(mgmtCluster, 'provisioner', 'get').mockReturnValue(clusterData.provisioner);
      }

      expect(cluster.isImported).toBe(expected);
      resetMocks();
    });
  });

  describe('hasError', () => {
    type ClusterCondition = {
      error: boolean,
      lastUpdateTime: string,
      status: string,
      message?: string,
      transitioning: boolean,
      type: string,
    };

    const conditionsWithoutError = [
      {
        error:          false,
        lastUpdateTime: '2022-10-17T23:09:15Z',
        status:         'True',
        transitioning:  false,
        type:           'Ready'
      },
    ];

    const conditionsWithoutReady = [
      {
        error:          true,
        lastUpdateTime: '2022-10-17T23:09:15Z',
        status:         'False',
        message:        'some-error-message',
        transitioning:  false,
        type:           'Pending'
      },
    ];

    const noConditions:[] = [];

    const conditionsWithReadyLatest = [
      {
        error:          true,
        lastUpdateTime: '2022-10-17T23:09:15Z',
        status:         'False',
        message:        'some-error-message',
        transitioning:  false,
        type:           'Pending'
      },
      {
        error:          false,
        lastUpdateTime: '2023-10-17T23:09:15Z',
        status:         'True',
        transitioning:  false,
        type:           'Ready'
      }
    ];

    const conditionsWithErrorLatest = [
      {
        error:          false,
        lastUpdateTime: '2022-10-17T23:09:15Z',
        status:         'True',
        transitioning:  false,
        type:           'Ready'
      },
      {
        error:          true,
        lastUpdateTime: '2023-10-17T23:09:15Z',
        status:         'False',
        message:        'some-error-message',
        transitioning:  false,
        type:           'Pending'
      }
    ];

    const conditionsWithProblemInLastUpdateTimeProp = [
      {
        error:          true,
        lastUpdateTime: '',
        status:         'False',
        message:        'some-error-message',
        transitioning:  false,
        type:           'Pending'
      },
      {
        error:          false,
        lastUpdateTime: '2023-10-17T23:09:15Z',
        status:         'True',
        transitioning:  false,
        type:           'Ready'
      }
    ];

    const testCases: [string, ClusterCondition[], boolean][] = [
      ['conditionsWithoutError', conditionsWithoutError, false],
      ['conditionsWithoutReady', conditionsWithoutReady, true],
      ['noConditions', noConditions, false],
      ['conditionsWithReadyLatest', conditionsWithReadyLatest, false],
      ['conditionsWithErrorLatest', conditionsWithErrorLatest, true],
      ['conditionsWithProblemInLastUpdateTimeProp', conditionsWithProblemInLastUpdateTimeProp, false],
    ];

    const resetMocks = () => {
      // Clear all mock function calls
      jest.clearAllMocks();
    };

    it.each(testCases)('should return the hasError value properly based on the "status.conditions" props data for testcase %p', (testName, conditions, expected) => {
      const ctx = { rootGetters: { 'management/byId': jest.fn() } };
      const mgmtCluster = new MgmtCluster({ status: { conditions } }, ctx);
      const cluster = new ProvCluster({}, ctx);

      jest.spyOn(cluster, 'mgmt', 'get').mockReturnValue(mgmtCluster);

      expect(cluster.hasError).toBe(expected);
      resetMocks();
    }
    );
  });

  describe('isK3s', () => {
    it.each([
      ['a k3s management cluster', { status: { provider: 'k3s' } }, 'v1.35.0+rke2r1', true],
      ['an rke2 management cluster', { status: { provider: 'rke2' } }, 'v1.35.0+k3s1', false],
    ])('should use the management cluster when there is one (%s)', (_, mgmtData, kubernetesVersion, expected) => {
      const cluster = new ProvCluster({ spec: { kubernetesVersion, rkeConfig: {} } });

      jest.spyOn(cluster, 'mgmt', 'get').mockReturnValue(new MgmtCluster(mgmtData));

      expect(cluster.isK3s).toBe(expected);
    });

    it.each([
      ['v1.35.0+k3s1', true],
      ['v1.35.0+rke2r1', false],
      [undefined, false],
    ])('without a management cluster (e.g. when creating), should use kubernetes version %p', (kubernetesVersion, expected) => {
      const cluster = new ProvCluster({ spec: { kubernetesVersion, rkeConfig: {} } });

      jest.spyOn(cluster, 'mgmt', 'get').mockReturnValue(null);

      expect(cluster.isK3s).toBe(expected);
    });
  });

  describe('supportsWindows', () => {
    const testCases = [
      {
        description: 'should return false for k3s',
        clusterData: { isK3s: true },
        expected:    false
      },
      {
        description: 'should return false for imported k3s',
        clusterData: { isImportedK3s: true },
        expected:    false
      },
      {
        description: 'should return windowsPreferedCluster for rke1',
        clusterData: { isRke1: true, mgmt: { spec: { windowsPreferedCluster: true } } },
        expected:    true
      },
      {
        description: 'should return false for rke1 if windowsPreferedCluster is false/missing',
        clusterData: { isRke1: true, mgmt: { spec: { windowsPreferedCluster: false } } },
        expected:    false
      },
      {
        description: 'should return false if not rke2 (and not rke1 or k3s)',
        clusterData: { isRke2: false },
        expected:    false
      },
      {
        description: 'should return false if kubernetesVersion is missing',
        clusterData: { isRke2: true, kubernetesVersion: undefined },
        expected:    false
      },
      {
        description: 'should return false if kubernetesVersion is less than v1.21.0',
        clusterData: { isRke2: true, kubernetesVersion: 'v1.20.9' },
        expected:    false
      },
      {
        description: 'should return false if cni is not calico or flannel',
        clusterData: {
          isRke2: true, kubernetesVersion: 'v1.34.0', spec: { rkeConfig: { machineGlobalConfig: { cni: 'cilium' } } }
        },
        expected: false
      },
      {
        description: 'should return true if cni is calico',
        clusterData: {
          isRke2: true, kubernetesVersion: 'v1.34.0', spec: { rkeConfig: { machineGlobalConfig: { cni: 'calico' } } }
        },
        expected: true
      },
      {
        description: 'should return false if cni is flannel and kubernetesVersion is less than v1.29.2 (e.g. v1.29.1)',
        clusterData: {
          isRke2: true, kubernetesVersion: 'v1.29.1', spec: { rkeConfig: { machineGlobalConfig: { cni: 'flannel' } } }
        },
        expected: false
      },
      {
        description: 'should return true if cni is flannel and kubernetesVersion is exactly v1.29.2',
        clusterData: {
          isRke2: true, kubernetesVersion: 'v1.29.2', spec: { rkeConfig: { machineGlobalConfig: { cni: 'flannel' } } }
        },
        expected: true
      },
      {
        description: 'should return true if cni is flannel and kubernetesVersion is >= v1.29.2 (e.g. v1.35.0)',
        clusterData: {
          isRke2: true, kubernetesVersion: 'v1.35.0', spec: { rkeConfig: { machineGlobalConfig: { cni: 'flannel' } } }
        },
        expected: true
      },
      {
        description: 'should return true if cni is empty/undefined',
        clusterData: {
          isRke2: true, kubernetesVersion: 'v1.34.0', spec: { rkeConfig: { machineGlobalConfig: {} } }
        },
        expected: true
      },
    ];

    it.each(testCases)('$description', ({ clusterData, expected }) => {
      const cluster = new ProvCluster({ spec: clusterData.spec });

      jest.spyOn(cluster, 'mgmt', 'get').mockReturnValue(clusterData.mgmt);
      jest.spyOn(cluster, 'isK3s', 'get').mockReturnValue(clusterData.isK3s || false);
      jest.spyOn(cluster, 'isImportedK3s', 'get').mockReturnValue(clusterData.isImportedK3s || false);
      jest.spyOn(cluster, 'isRke1', 'get').mockReturnValue(clusterData.isRke1 || false);
      jest.spyOn(cluster, 'isRke2', 'get').mockReturnValue(clusterData.isRke2 || false);
      jest.spyOn(cluster, 'kubernetesVersion', 'get').mockReturnValue(clusterData.kubernetesVersion);

      expect(cluster.supportsWindows).toBe(expected);
      jest.clearAllMocks();
    });
  });

  describe('isCapiWithoutExtension', () => {
    const testCases = [
      {
        description:    'should return undefined when mgmt is undefined',
        isCapiHybrid:   undefined,
        isCAPIProvider: undefined,
        expected:       undefined,
      },
      {
        description:    'should return false when not a CAPI cluster',
        isCapiHybrid:   false,
        isCAPIProvider: false,
        expected:       false,
      },
      {
        description:    'should return false when CAPI cluster and a registered CAPI provider extension exists',
        isCapiHybrid:   true,
        isCAPIProvider: true,
        expected:       false,
      },
      {
        description:    'should return true when CAPI cluster but no registered CAPI provider extension',
        isCapiHybrid:   true,
        isCAPIProvider: false,
        expected:       true,
      },
    ];

    it.each(testCases)('$description', ({ isCapiHybrid, isCAPIProvider, expected }) => {
      const cluster = new ProvCluster({});

      if (isCapiHybrid === undefined) {
        jest.spyOn(cluster, 'mgmt', 'get').mockReturnValue(undefined);
      } else {
        const mgmtCluster = new MgmtCluster({});

        jest.spyOn(mgmtCluster, 'isCapiHybrid', 'get').mockReturnValue(isCapiHybrid);
        jest.spyOn(mgmtCluster, 'isCAPIProvider', 'get').mockReturnValue(isCAPIProvider);
        jest.spyOn(cluster, 'mgmt', 'get').mockReturnValue(mgmtCluster);
      }

      expect(cluster.isCapiWithoutExtension).toStrictEqual(expected);
      jest.clearAllMocks();
    });
  });
  describe('day 2 operations', () => {
    const createContext = ({
      byId = jest.fn(),
      all = jest.fn(() => []),
      schemaFor = jest.fn(() => ({})),
    } = {}) => {
      return {
        getters:     { schemaFor },
        rootGetters: {
          'management/byId': byId,
          'management/all':  all,
        }
      };
    };

    it('should return true when the day 2 operations feature is enabled', () => {
      const byId = jest.fn().mockImplementation((type, id) => {
        if (type === MANAGEMENT.FEATURE && id === IMPORTED_DAY_2_OPS) {
          return { enabled: true };
        }

        return undefined;
      });
      const cluster = new ProvCluster({}, createContext({ byId }));

      expect(cluster.isDayTwoOpsFeatureEnabled).toBe(true);
    });

    it('should return true for imported RKE2 day 2 operations when the annotation is enabled', () => {
      const byId = jest.fn().mockImplementation((type, id) => {
        if (type === MANAGEMENT.FEATURE && id === IMPORTED_DAY_2_OPS) {
          return { enabled: true };
        }

        return undefined;
      });
      const cluster = new ProvCluster({}, createContext({ byId }));

      jest.spyOn(cluster, 'mgmt', 'get').mockReturnValue({ metadata: { annotations: { [OPERATION_ANNOTATIONS.ENABLED]: 'true' } } });
      jest.spyOn(cluster, 'isImportedRke2K3s', 'get').mockReturnValue(true);

      expect(cluster.isImportedWithDayTwoOps).toBe(true);
    });

    it('should return true for imported RKE2 day 2 operations when the global setting is enabled', () => {
      const byId = jest.fn().mockImplementation((type, id) => {
        if (type === MANAGEMENT.FEATURE && id === IMPORTED_DAY_2_OPS) {
          return { enabled: true };
        }

        if (type === MANAGEMENT.SETTING && id === SETTING.IMPORTED_CLUSTER_DAY2_OPS_DEFAULT) {
          return { value: 'true' };
        }

        return undefined;
      });
      const cluster = new ProvCluster({}, createContext({ byId }));

      jest.spyOn(cluster, 'mgmt', 'get').mockReturnValue({ metadata: { annotations: {} } });
      jest.spyOn(cluster, 'isImportedRke2K3s', 'get').mockReturnValue(true);

      expect(cluster.isImportedWithDayTwoOps).toBe(true);
    });

    it('should return false for imported RKE2 day 2 operations when the feature is disabled', () => {
      const byId = jest.fn().mockImplementation((type, id) => {
        if (type === MANAGEMENT.SETTING && id === SETTING.IMPORTED_CLUSTER_DAY2_OPS_DEFAULT) {
          return { value: 'true' };
        }

        return undefined;
      });
      const cluster = new ProvCluster({}, createContext({ byId }));

      jest.spyOn(cluster, 'mgmt', 'get').mockReturnValue({ metadata: { annotations: { [OPERATION_ANNOTATIONS.ENABLED]: 'true' } } });
      jest.spyOn(cluster, 'isImportedRke2K3s', 'get').mockReturnValue(true);

      expect(cluster.isImportedWithDayTwoOps).toBeFalsy();
    });

    it('should return false for imported RKE2 day 2 operations when operation schema is missing', () => {
      const byId = jest.fn().mockImplementation((type, id) => {
        if (type === MANAGEMENT.FEATURE && id === IMPORTED_DAY_2_OPS) {
          return { enabled: true };
        }

        if (type === MANAGEMENT.SETTING && id === SETTING.IMPORTED_CLUSTER_DAY2_OPS_DEFAULT) {
          return { value: 'true' };
        }

        return undefined;
      });
      const schemaFor = jest.fn().mockReturnValue(undefined);
      const cluster = new ProvCluster({}, createContext({ byId, schemaFor }));

      jest.spyOn(cluster, 'mgmt', 'get').mockReturnValue({ metadata: { annotations: { [OPERATION_ANNOTATIONS.ENABLED]: 'true' } } });
      jest.spyOn(cluster, 'isImportedRke2K3s', 'get').mockReturnValue(true);

      expect(cluster.isImportedWithDayTwoOps).toBeFalsy();
    });

    it('should filter etcd snapshots by management cluster fields for imported day 2 operations clusters', () => {
      const snapshots = [
        {
          metadata: { namespace: 'c-m-1' },
          spec:     { clusterName: 'imported-cluster' }
        },
        {
          metadata: { namespace: 'c-m-1' },
          spec:     { clusterName: 'other-cluster' }
        },
        {
          metadata: { namespace: 'c-m-2' },
          spec:     { clusterName: 'imported-cluster' }
        }
      ];
      const all = jest.fn().mockReturnValue(snapshots);
      const cluster = new ProvCluster({}, createContext({ all }));

      jest.spyOn(cluster, 'isImportedWithDayTwoOps', 'get').mockReturnValue(true);
      jest.spyOn(cluster, 'mgmt', 'get').mockReturnValue({ id: 'c-m-1', metadata: { name: 'imported-cluster' } });

      expect(cluster.etcdSnapshots).toStrictEqual([snapshots[0]]);
    });

    it('should create an operation CR when taking a snapshot on an imported RKE2 or K3s cluster', () => {
      const cluster = new ProvCluster({}, createContext());

      (createOperationCR as jest.Mock).mockResolvedValue(undefined);

      jest.spyOn(cluster, 'isRke1', 'get').mockReturnValue(false);
      jest.spyOn(cluster, 'isImportedWithDayTwoOps', 'get').mockReturnValue(true);
      jest.spyOn(cluster, 'mgmt', 'get').mockReturnValue({ id: 'c-m-1', metadata: { name: 'imported-cluster' } });

      cluster.takeSnapshot();

      expect(createOperationCR).toHaveBeenCalledTimes(1);
      expect((createOperationCR as jest.Mock).mock.calls[0][1]).toBe(OPERATION.ETCD_SNAPSHOT);
      expect((createOperationCR as jest.Mock).mock.calls[0][2]).toStrictEqual({
        clusterRef: {
          apiVersion: 'management.cattle.io/v3',
          kind:       'Cluster',
          name:       'c-m-1',
        }
      });
      expect((createOperationCR as jest.Mock).mock.calls[0][3]).toBe('c-m-1');
      expect((createOperationCR as jest.Mock).mock.calls[0][4]).toBe('imported-cluster');
    });
  });

  describe('namespaceLocation', () => {
    // `local` lives only in the dedicated `clustersLocal` slice — excluded from the
    // pinned/recent/others groups — so that slice is the single source of truth for local access.
    const setLocalClusterAccess = (hasLocal: boolean) => {
      sideNavService.helper.clustersLocal.length = 0;

      if (hasLocal) {
        sideNavService.helper.clustersLocal.push({ id: LOCAL_CLUSTER } as any);
      }
    };

    it('should route to the local cluster explorer when local is accessible', () => {
      setLocalClusterAccess(true);
      const cluster = new ProvCluster({ metadata: { namespace: 'fleet-default' } });

      expect(cluster.namespaceLocation).toStrictEqual({
        name:   'c-cluster-product-resource-id',
        params: {
          cluster:  LOCAL_CLUSTER,
          product:  EXPLORER,
          resource: NAMESPACE,
          id:       'fleet-default',
        },
      });
    });

    it('should return null when the user has no access to the local cluster', () => {
      setLocalClusterAccess(false);
      const cluster = new ProvCluster({ metadata: { namespace: 'fleet-default' } });

      expect(cluster.namespaceLocation).toBeNull();
    });
  });

  describe('pin / unpin', () => {
    const dispatch = jest.fn();

    const provCluster = (mgmt: any) => {
      mgmt = {
        links: {}, hasAction: () => false, t: (key: string) => key, clusterPinActions: MgmtCluster.prototype.clusterPinActions, ...mgmt
      };

      const cluster = new ProvCluster({}, {
        getters:     { schemaFor: jest.fn(() => ({})) },
        rootGetters: { 'i18n/t': (key: string) => key },
        dispatch,
      });

      jest.spyOn(cluster, 'mgmt', 'get').mockReturnValue(mgmt);

      return cluster;
    };

    beforeEach(() => dispatch.mockClear());

    const actionsOf = (cluster: any) => {
      jest.spyOn(Object.getPrototypeOf(Object.getPrototypeOf(cluster)), '_availableActions', 'get').mockReturnValue([]);
      jest.spyOn(cluster, 'customProvisionerHelper', 'get').mockReturnValue(undefined);

      return cluster._availableActions;
    };

    const pinAction = (cluster: any, action: string) => actionsOf(cluster).find((a: any) => a.action === action);

    it.each([
      'pinCluster',
      'unpinCluster',
    ])('%s delegates to the management cluster', (action) => {
      const mgmt = { [action]: jest.fn() };

      (provCluster(mgmt) as any)[action]();

      expect(mgmt[action]).toHaveBeenCalledTimes(1);
    });

    it.each([
      'pinClusterBulk',
      'unpinClusterBulk',
    ])('%s hands the whole selection to the management cluster, for one write', (action) => {
      const mgmt = { [action]: jest.fn() };
      const items = [{ id: 'cluster-1' }, { id: 'cluster-2' }];

      (provCluster(mgmt) as any)[action](items);

      expect(mgmt[action]).toHaveBeenCalledWith(items);
    });

    it('offers the pin only while the cluster is unpinned, and the unpin only while it is pinned', () => {
      const unpinned = provCluster({ pinned: false, isLocal: false });
      const pinned = provCluster({ pinned: true, isLocal: false });

      expect(pinAction(unpinned, 'pinCluster').enabled).toBe(true);
      expect(pinAction(unpinned, 'unpinCluster').enabled).toBe(false);
      expect(pinAction(pinned, 'pinCluster').enabled).toBe(false);
      expect(pinAction(pinned, 'unpinCluster').enabled).toBe(true);
    });

    it('offers neither for local', () => {
      const local = provCluster({ pinned: false, isLocal: true });

      expect(pinAction(local, 'pinCluster').enabled).toBe(false);
      expect(pinAction(local, 'unpinCluster').enabled).toBe(false);
    });

    it('leads the bulk actions, pin before unpin', () => {
      const bulk = actionsOf(provCluster({ pinned: false, isLocal: false }))
        .filter((a: any) => a.bulkable)
        .sort((a: any, b: any) => (b.weight || 0) - (a.weight || 0))
        .map((a: any) => a.action);

      expect(bulk.slice(0, 2)).toStrictEqual(['pinCluster', 'unpinCluster']);
    });

    it('keeps the pin on an RKE1 cluster, which cannot take most other actions', () => {
      const cluster = provCluster({ pinned: false, isLocal: false });

      jest.spyOn(cluster, 'isRke1', 'get').mockReturnValue(true);

      expect(pinAction(cluster, 'pinCluster').enabled).toBe(true);
    });
  });

  describe('RKE1 allow-list and the extensions\' actions', () => {
    const viewInApi = {
      action: 'viewInApi', id: 'view-in-api', enabled: true
    };
    const base = (extra: any[]) => [
      { action: 'download', enabled: true },
      viewInApi,
      { divider: true },
      { id: 'extension-action', enabled: true },
      ...extra,
    ];

    const rke1Cluster = (extra: any[] = []) => {
      const cluster = new ProvCluster({}, {
        getters:     { schemaFor: jest.fn(() => ({})) },
        rootGetters: { 'i18n/t': (key: string) => key },
        dispatch:    jest.fn(),
      });

      jest.spyOn(cluster, 'mgmt', 'get').mockReturnValue({
        links: {}, hasAction: () => false, t: (key: string) => key, clusterPinActions: MgmtCluster.prototype.clusterPinActions, pinned: false, isLocal: false
      } as any);
      jest.spyOn(cluster, 'isRke1', 'get').mockReturnValue(true);
      jest.spyOn(cluster, 'customProvisionerHelper', 'get').mockReturnValue(undefined);
      jest.spyOn(Object.getPrototypeOf(Object.getPrototypeOf(cluster)), '_availableActions', 'get').mockReturnValue(base(extra));

      return cluster;
    };

    afterEach(() => jest.restoreAllMocks());

    it('should leave View in API and the extensions\' actions disabled, which are not in its allow-list', () => {
      const actions = rke1Cluster()._availableActions;

      expect(actions.filter((a: any) => a.action === 'viewInApi' || a.id === 'extension-action').map((a: any) => a.enabled)).toStrictEqual([false, false]);
    });

    it('should keep the actions it allows', () => {
      expect(rke1Cluster()._availableActions.find((a: any) => a.action === 'download').enabled).toBe(true);
    });

    it('should leave no divider at the end of the list shown, though the extensions\' divider has nothing after it', () => {
      const actions = rke1Cluster().availableActions;

      expect(actions[actions.length - 1].divider).toBeUndefined();
    });
  });

  describe('copyKubeConfigBulk', () => {
    it('should delegate to mgmt cluster copyKubeConfigBulk method', async() => {
      const mockCopyKubeConfigBulk = jest.fn().mockResolvedValue(undefined);
      const mgmtCluster = new MgmtCluster({});

      mgmtCluster.copyKubeConfigBulk = mockCopyKubeConfigBulk;

      const cluster = new ProvCluster({});

      jest.spyOn(cluster, 'mgmt', 'get').mockReturnValue(mgmtCluster);

      const items = [
        { id: 'cluster-1', mgmt: { id: 'mgmt-cluster-1' } },
        { id: 'cluster-2', mgmt: { id: 'mgmt-cluster-2' } }
      ];

      await cluster.copyKubeConfigBulk(items);

      expect(mockCopyKubeConfigBulk).toHaveBeenCalledWith(items);
    });

    it('should handle when mgmt cluster is undefined', () => {
      const cluster = new ProvCluster({});

      jest.spyOn(cluster, 'mgmt', 'get').mockReturnValue(undefined);

      const items = [{ id: 'cluster-1' }];

      expect(cluster.copyKubeConfigBulk(items)).toBeUndefined();
    });

    it('should pass through all items to mgmt cluster', async() => {
      const mockCopyKubeConfigBulk = jest.fn().mockResolvedValue(undefined);
      const mgmtCluster = new MgmtCluster({});

      mgmtCluster.copyKubeConfigBulk = mockCopyKubeConfigBulk;

      const cluster = new ProvCluster({});

      jest.spyOn(cluster, 'mgmt', 'get').mockReturnValue(mgmtCluster);

      const items = [
        { id: 'rke2-cluster', mgmt: { id: 'c-m-1' } },
        { id: 'k3s-cluster', mgmt: { id: 'c-m-2' } },
        { id: 'eks-cluster', mgmt: { id: 'c-m-3' } }
      ];

      await cluster.copyKubeConfigBulk(items);

      expect(mockCopyKubeConfigBulk).toHaveBeenCalledWith(items);
      expect(mockCopyKubeConfigBulk).toHaveBeenCalledTimes(1);
    });
  });

  describe('rotateEncryptionKey', () => {
    it('should prompt RotateEncryptionKeyDialog for this cluster', () => {
      const ctx = { dispatch: jest.fn() };
      const cluster = new ProvCluster({}, ctx);

      cluster.rotateEncryptionKey();

      expect(ctx.dispatch).toHaveBeenCalledWith('promptModal', {
        componentProps: { cluster },
        component:      'RotateEncryptionKeyDialog',
        ownsModal:      true
      });
    });
  });

  describe('rotateCertificates action', () => {
    const rotateCertificatesAction = ({
      isImportedWithDayTwoOps = true, isRke2 = false, ready = true, canUpdate = true
    } = {}) => {
      const cluster = new ProvCluster({ spec: isRke2 ? { rkeConfig: {} } : {} }, {
        getters:     { schemaFor: jest.fn(() => ({})) },
        rootGetters: { 'i18n/t': (key: string) => key },
        dispatch:    jest.fn(),
      });

      jest.spyOn(cluster, 'mgmt', 'get').mockReturnValue({
        links: {}, isReady: ready, isLocal: false, clusterPinActions: () => []
      });
      jest.spyOn(cluster, 'isImportedWithDayTwoOps', 'get').mockReturnValue(isImportedWithDayTwoOps);
      jest.spyOn(cluster, 'canUpdate', 'get').mockReturnValue(canUpdate);
      jest.spyOn(cluster, 'customProvisionerHelper', 'get').mockReturnValue(undefined);
      jest.spyOn(Object.getPrototypeOf(Object.getPrototypeOf(cluster)), '_availableActions', 'get').mockReturnValue([]);

      return cluster._availableActions.find((a: any) => a.action === 'rotateCertificates');
    };

    it('is enabled for a ready imported cluster with day 2 ops', () => {
      expect(rotateCertificatesAction().enabled).toBe(true);
    });

    it('is enabled for a ready provisioned RKE2 cluster', () => {
      expect(rotateCertificatesAction({ isImportedWithDayTwoOps: false, isRke2: true }).enabled).toBe(true);
    });

    it.each([
      ['day 2 ops are not enabled for the imported cluster', { isImportedWithDayTwoOps: false }],
      ['the cluster is not ready', { ready: false }],
      ['the user cannot update the cluster', { canUpdate: false }],
    ])('is disabled for an imported cluster when %s', (_, opts) => {
      expect(rotateCertificatesAction(opts).enabled).toBe(false);
    });
  });

  describe('rotateCertificates', () => {
    it('should prompt RotateCertificatesDialog for this cluster', () => {
      const ctx = { dispatch: jest.fn() };
      const cluster = new ProvCluster({}, ctx);

      cluster.rotateCertificates();

      expect(ctx.dispatch).toHaveBeenCalledWith('promptModal', {
        componentProps: { cluster },
        component:      'RotateCertificatesDialog',
        ownsModal:      true
      });
    });
  });
});
