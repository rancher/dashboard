import HciCluster from '@pkg/harvester-manager/models/harvesterhci.io.management.cluster';
import ProvCluster from '@shell/models/provisioning.cattle.io.cluster';

jest.mock('@shell/components/nav/TopLevelMenu.helper', () => ({
  __esModule: true,
  default:    { helper: { clustersLocal: [] } }
}));

describe('class HciCluster', () => {
  const viewInApi = {
    action: 'viewInApi', id: 'view-in-api', enabled: true
  };
  const base = () => [
    { action: 'goToViewYaml', enabled: true },
    { action: 'goToEdit', enabled: false },
    { divider: true },
    { action: 'download', enabled: true },
    viewInApi,
    { divider: true },
    { id: 'extension-action', enabled: true },
  ];

  const createCluster = (canManage: boolean) => {
    const cluster = new HciCluster({}, {
      getters:     { schemaFor: jest.fn(() => ({})) },
      rootGetters: {
        'i18n/t':               (key: string) => key,
        'management/schemaFor': () => ({ resourceMethods: canManage ? ['GET', 'PUT'] : ['GET'] }),
      },
      dispatch: jest.fn(),
    });

    jest.spyOn(ProvCluster.prototype, '_availableActions', 'get').mockImplementation(base);
    jest.spyOn(cluster, 'canEdit', 'get').mockReturnValue(true);

    return cluster;
  };

  afterEach(() => jest.restoreAllMocks());

  describe('_availableActions', () => {
    it('should keep only the actions it allows, with no View in API of its own, nor any divider, for a user who cannot manage it', () => {
      expect(createCluster(false)._availableActions).toStrictEqual([
        { action: 'goToViewYaml', enabled: true },
        { action: 'download', enabled: true },
      ]);
    });

    it('should leave the extensions\' actions with the rest for a user who can manage it', () => {
      const actions = createCluster(true)._availableActions;

      expect(actions.map((a: any) => a.action || a.id || 'divider')).toStrictEqual([
        'goToViewYaml', 'goToEdit', 'divider', 'download', 'viewInApi', 'divider', 'extension-action',
      ]);
    });

    it('should let a user who can manage it edit', () => {
      expect(createCluster(true)._availableActions.find((a: any) => a.action === 'goToEdit').enabled).toBe(true);
    });
  });
});
