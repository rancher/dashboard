import MgmtNodePool from '@shell/models/management.cattle.io.nodepool';
import Resource from '@shell/plugins/dashboard-store/resource-class.js';

jest.mock('@shell/config/version', () => ({ getVersionData: () => ({ Version: 'v2.13.0' }) }));

const extensionBlock = [
  { divider: true },
  {
    action: 'viewInApi', id: 'view-in-api', enabled: true
  },
  { id: 'extension-action', enabled: true },
];

describe('class MgmtNodePool', () => {
  describe('canScaleDownPool', () => {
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

    const baseCtx = { rootGetters: { 'rancher/byId': () => ({ actions: { scaledown: 'scaledown' } }) } };

    it.each([
      [{ spec: specs.worker, nodes: [workerNode] }, true],
      [{ spec: specs.etcd, nodes: [etcdNode, etcdNode, controlPlaneNode] }, true],
      [{ spec: specs.etcdAndControlPlane, nodes: [etcdAndControlPlaneNode, etcdAndControlPlaneNode] }, true],
      [{ spec: specs.etcdAndControlPlane, nodes: [etcdAndControlPlaneNode] }, false],
      [{ spec: specs.all, nodes: [allNode] }, false],
      [{ spec: specs.all, nodes: [allNode, allNode] }, true],
    ])('should return canScaleDownPool properly', (data, expected) => {
      const { spec, nodes } = data;
      const mgmtNode = new MgmtNodePool({
        spec,
        metadata: {},
        id:       nodeId
      }, {
        ...baseCtx,
        getters: {
          byId: () => ({
            id: mgmtClusterId,
            nodes
          })
        }
      });

      expect(mgmtNode.canScaleDownPool()).toStrictEqual(expected);
    });
  });

  describe('_availableActions (RKE1)', () => {
    const createPool = () => new MgmtNodePool({
      id:       'c-abc/np-def',
      metadata: {},
      links:    { view: '/v1/view', remove: '/v1/remove' },
    }, {
      getters:     { schemaFor: () => ({ linkFor: jest.fn(), collectionMethods: [] }) },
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

      return createPool();
    };

    afterEach(() => jest.restoreAllMocks());

    it('keeps only the actions an RKE1 node pool allows, with no View in API of its own', () => {
      const actions = withExtensions([])._availableActions.filter((a: any) => !a.divider);

      expect(actions.map((a: any) => a.action)).toStrictEqual(['goToViewYaml', 'download']);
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
