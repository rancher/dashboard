import NodeDriver from '@shell/models/nodedriver';

const ctx = { rootGetters: { 'i18n/t': (key: string) => key } };

const driverWith = (canViewInApi: boolean) => {
  const driver: any = new NodeDriver({
    id:      'driver',
    links:   { update: 'u' },
    actions: { activate: 'a', deactivate: 'd' },
    state:   'active',
  }, ctx);

  Object.defineProperty(driver, 'canViewInApi', { value: canViewInApi });

  return driver;
};

describe('class NodeDriver', () => {
  describe('_availableActions', () => {
    it.each([true, false])('enables viewInApi exactly when canViewInApi is %p', (canViewInApi) => {
      const action = driverWith(canViewInApi)._availableActions.find((a: any) => a.action === 'viewInApi');

      expect(action.enabled).toStrictEqual(canViewInApi);
      expect(action.label).toStrictEqual('action.viewInApi');
      expect(action.icon).toStrictEqual('icon icon-external-link');
    });

    it('keeps the other actions and their order', () => {
      const actions = driverWith(true)._availableActions;

      expect(actions.map((a: any) => a.action || 'divider')).toStrictEqual([
        'activate', 'deactivate', 'divider', 'viewInApi', 'divider', 'goToEdit', 'promptRemove',
      ]);
    });
  });
});
