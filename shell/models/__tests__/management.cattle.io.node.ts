import MgmtNode from '@shell/models/management.cattle.io.node';
import Resource from '@shell/plugins/dashboard-store/resource-class.js';
import { MANAGEMENT_NODE } from '@shell/config/labels-annotations';
import { sortBy } from '@shell/utils/sort';

jest.mock('@shell/config/version', () => ({ getVersionData: () => ({ Version: 'v2.13.0' }) }));

const extensionBlock = [
  { divider: true },
  {
    action: 'viewInApi', id: 'view-in-api', enabled: true
  },
  { id: 'extension-action', enabled: true },
];

describe('class MgmtNode', () => {
  const foo = 'foo';
  const bar = 'bar';
  const t = jest.fn(() => bar);
  const ctx = { rootGetters: { 'i18n/t': t } };

  const resetMocks = () => {
    // Clear all mock function calls:
    jest.clearAllMocks();
  };

  it('should not return addresses if they are not present in the resource status, the internalNodeStatus, or the rkeNode key in status', () => {
    const mgmtNode = new MgmtNode({ status: {} });

    expect(mgmtNode.addresses).toStrictEqual([]);
    resetMocks();
  });

  describe('should return addresses', () => {
    const addresses = [foo];

    it('if they are present directly on the resource status', () => {
      const mgmtNode = new MgmtNode({ status: { addresses } });

      expect(mgmtNode.addresses).toStrictEqual(addresses);
    });
    it('if they are not present directly on the resource status but are on "status.internalNodeStatus"', () => {
      const mgmtNode = new MgmtNode({ status: { internalNodeStatus: { addresses } } });

      expect(mgmtNode.addresses).toStrictEqual(addresses);
    });
  });

  describe('should return an internalIp', () => {
    const addresses = [{ type: 'InternalIP', address: foo }];
    const internalAddress = foo;

    it('if addresses includes an object with an appropriate type and address', () => {
      const mgmtNode = new MgmtNode({ status: { addresses } });

      expect(mgmtNode.internalIp).toStrictEqual(foo);
    });
    it('if internalNodeStatus.addresses includes an object with an appropriate type and address', () => {
      const mgmtNode = new MgmtNode({ status: { internalNodeStatus: { addresses } } });

      expect(mgmtNode.internalIp).toStrictEqual(foo);
    });
    it('if addresses and internalNodeStatus.addresses do not provide an internal ip and the status includes an rkeNode key with an appropriate type and address', () => {
      const mgmtNode = new MgmtNode({ status: { rkeNode: { internalAddress } } });

      expect(mgmtNode.internalIp).toStrictEqual(internalAddress);
    });
  });

  describe('should return an externalIp', () => {
    const addresses = [{ type: 'ExternalIP', address: foo }];
    const address = foo;

    it('if addresses includes an object with an appropriate type and address', () => {
      const mgmtNode = new MgmtNode({ status: { addresses } });

      expect(mgmtNode.externalIp).toStrictEqual(foo);
    });
    it('if internalNodeStatus.addresses includes an object with an appropriate type and address', () => {
      const mgmtNode = new MgmtNode({ status: { internalNodeStatus: { addresses } } });

      expect(mgmtNode.externalIp).toStrictEqual(foo);
    });
    it('if addresses and internalNodeStatus.addresses do not provide an external ip and the status includes an rkeNode key with an appropriate type and address', () => {
      const mgmtNode = new MgmtNode({ status: { rkeNode: { address } } });

      expect(mgmtNode.externalIp).toStrictEqual(address);
    });
  });

  it.each([
    [['203.0.113.1', '203.0.113.2'], ['fd00::1', '10.0.0.1']],
    [['2001:db8::1', '203.0.113.1'], ['10.0.0.1']],
  ])('should return an external and an internal IP of the same family, given external %p and internal %p', (externalIps, internalIps) => {
    const addresses = [
      ...internalIps.map((address) => ({ type: 'InternalIP', address })),
      ...externalIps.map((address) => ({ type: 'ExternalIP', address })),
    ];
    const mgmtNode = new MgmtNode({ status: { internalNodeStatus: { addresses } } });

    expect([mgmtNode.externalIp, mgmtNode.internalIp]).toStrictEqual(['203.0.113.1', '10.0.0.1']);
  });

  describe('should return an appropriate message', () => {
    it('if there is no internalIp to display', () => {
      const mgmtNode = new MgmtNode({ status: {} }, ctx);

      expect(mgmtNode.internalIp).toStrictEqual(bar);
      expect(t).toHaveBeenCalledTimes(1);
      expect(t).toHaveBeenCalledWith('generic.none');
      resetMocks();
    });
    it('if there is no externalIp to display', () => {
      const mgmtNode = new MgmtNode({ status: {} }, ctx);

      expect(mgmtNode.externalIp).toStrictEqual(bar);
      expect(t).toHaveBeenCalledTimes(1);
      expect(t).toHaveBeenCalledWith('generic.none');
      resetMocks();
    });
  });

  describe('pool', () => {
    it('should return undefined if nodePoolName is not set', () => {
      const mgmtNode = new MgmtNode({ spec: {} });

      expect(mgmtNode.pool).toBeUndefined();
    });

    it('should return the node pool when nodePoolName is set', () => {
      const nodePool = { id: 'fleet-local/np1' };
      const mgmtNodeCtx = {
        rootGetters: {
          'i18n/t':          t,
          'management/byId': jest.fn(() => nodePool)
        }
      };
      const mgmtNode = new MgmtNode({ spec: { nodePoolName: 'fleet-local:np1' } }, mgmtNodeCtx);

      expect(mgmtNode.pool).toStrictEqual(nodePool);
      expect(mgmtNodeCtx.rootGetters['management/byId']).toHaveBeenCalledWith('management.cattle.io.nodepool', 'fleet-local/np1');
    });
  });

  describe('canScaleDown', () => {
    const mgmtClusterId = 'test';
    const nodeId = 'test/id';
    const specs = {
      worker: {
        worker: true, etcd: false, controlPlane: false
      },
      etcd: {
        worker: false, etcd: true, controlPlane: false
      },
      controlPlane: {
        worker: false, etcd: false, controlPlane: true
      },
      etcdAndControlPlane: {
        worker: false, etcd: true, controlPlane: true
      },
      all: {
        worker: true, etcd: true, controlPlane: true
      }
    };

    const workerNode = {
      id:             '01',
      isWorker:       true,
      isControlPlane: false,
      isEtcd:         false
    };
    const etcdNode = {
      id:             '02',
      isWorker:       false,
      isControlPlane: false,
      isEtcd:         true
    };
    const controlPlaneNode = {
      id:             '03',
      isWorker:       false,
      isControlPlane: true,
      isEtcd:         false
    };
    const etcdAndControlPlaneNode = {
      id:             '03',
      isWorker:       false,
      isControlPlane: true,
      isEtcd:         true
    };
    const allNode = {
      id:             '04',
      isWorker:       true,
      isControlPlane: true,
      isEtcd:         true
    };

    const baseCtx = {
      rootGetters: {
        'rancher/byId': () => ({ actions: { scaledown: 'scaledown' } }),
        'i18n/t':       t
      }
    };

    it.each([
      [{ spec: specs.worker, nodes: [workerNode] }, true],
      [{ spec: specs.etcd, nodes: [etcdNode, etcdNode, controlPlaneNode] }, true],
      [{ spec: specs.etcdAndControlPlane, nodes: [etcdAndControlPlaneNode, etcdAndControlPlaneNode] }, true],
      [{ spec: specs.etcdAndControlPlane, nodes: [etcdAndControlPlaneNode] }, false],
      [{ spec: specs.all, nodes: [allNode] }, false],
      [{ spec: specs.all, nodes: [allNode, allNode] }, true],
    ])('should return canScaleDown properly', (data, expected) => {
      const { spec, nodes } = data;
      const mgmtNode = new MgmtNode({
        spec,
        id: nodeId
      }, {
        ...baseCtx,
        rootGetters: {
          ...baseCtx.rootGetters,
          'management/byId': () => ({
            id:          mgmtClusterId,
            provCluster: { nodes }
          })
        }
      });

      expect(mgmtNode.canScaleDown).toStrictEqual(expected);
    });
  });

  describe('kubeNodeNameSort', () => {
    const mgmtNodeOn = (nodeName: string) => new MgmtNode({ metadata: { labels: { [MANAGEMENT_NODE.NODE_NAME]: nodeName } } });

    it('should order node names naturally', () => {
      const mgmtNodes = ['worker-10', 'worker-2', 'worker-1'].map(mgmtNodeOn);
      const nodeNames = sortBy(mgmtNodes, 'kubeNodeNameSort').map((mgmtNode: MgmtNode) => mgmtNode.kubeNodeName);

      expect(nodeNames).toStrictEqual(['worker-1', 'worker-2', 'worker-10']);
    });

    it('should be empty for a node that has no node name yet', () => {
      const mgmtNode = new MgmtNode({ metadata: { labels: {} } });

      expect(mgmtNode.kubeNodeNameSort).toStrictEqual('');
    });
  });

  describe('_availableActions (RKE1)', () => {
    const createNode = () => new MgmtNode({
      id:    'c-abc/m-def',
      links: { view: '/v1/view', remove: '/v1/remove' },
    }, {
      getters:     { schemaFor: () => ({ linkFor: jest.fn() }) },
      dispatch:    jest.fn(),
      rootState:   {},
      rootGetters: {
        'i18n/t':                 (key: string) => key,
        'type-map/hasCustomEdit': () => false,
        'type-map/optionsFor':    () => ({
          isEditable: false, isRemovable: true, isCreatable: false
        }),
        'rancher/byId': () => undefined,
        'prefs/get':    () => false,
      },
    });

    const withExtensions = (actions: any[]) => {
      jest.spyOn(Resource.prototype, 'extensionTableActions', 'get').mockReturnValue(actions);

      return createNode();
    };

    afterEach(() => jest.restoreAllMocks());

    it('keeps only the actions an RKE1 node allows, with no View in API of its own', () => {
      const actions = withExtensions([])._availableActions.filter((a: any) => !a.divider);

      expect(actions.map((a: any) => a.action)).toStrictEqual(['showConfiguration', 'goToViewYaml', 'download']);
    });

    it('drops a View in API entry, and an extension\'s action, which are not in its allow-list', () => {
      const actions = withExtensions(extensionBlock)._availableActions;

      expect(actions.some((a: any) => a.action === 'viewInApi' || a.id === 'extension-action')).toStrictEqual(false);
    });

    it('leaves no divider at the end of the list shown, though the extensions\' divider has nothing after it', () => {
      const actions = withExtensions(extensionBlock).availableActions;

      expect(actions.length).toBeGreaterThan(0);
      expect(actions[actions.length - 1].divider).toBeUndefined();
    });

    it('keeps the extensions\' divider in the list it builds, with none of their actions after it', () => {
      const actions = withExtensions(extensionBlock)._availableActions;

      expect(actions[actions.length - 1]).toStrictEqual({ divider: true });
    });
  });
});
