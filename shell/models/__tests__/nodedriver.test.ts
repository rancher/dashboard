import NodeDriver from '@shell/models/nodedriver';

const ctx = { rootGetters: { 'i18n/t': (key: string) => key } };

const extensionBlock = [{ divider: true }, { id: 'view-in-api', enabled: true }];

const driverWith = (extensionTableActions: any[] = []) => {
  const driver: any = new NodeDriver({
    id:      'driver',
    links:   { update: 'u' },
    actions: { activate: 'a', deactivate: 'd' },
    state:   'active',
  }, ctx);

  Object.defineProperty(driver, 'extensionTableActions', { value: extensionTableActions });

  return driver;
};

describe('class NodeDriver', () => {
  describe('_availableActions', () => {
    it('has no View in API entry of its own', () => {
      const actions = driverWith()._availableActions;

      expect(actions.some((a: any) => a.action === 'viewInApi')).toStrictEqual(false);
    });

    it('keeps its own actions and their order', () => {
      const actions = driverWith()._availableActions;

      expect(actions.map((a: any) => a.action || 'divider')).toStrictEqual([
        'activate', 'deactivate', 'divider', 'goToEdit', 'promptRemove',
      ]);
    });

    it('ends with the extensions\' actions', () => {
      const actions = driverWith(extensionBlock)._availableActions;

      expect(actions.slice(-extensionBlock.length)).toStrictEqual(extensionBlock);
      expect(actions).toHaveLength(5 + extensionBlock.length);
    });
  });
});
