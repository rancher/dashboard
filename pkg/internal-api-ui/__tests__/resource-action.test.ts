import { ActionLocation, IExtension, TableRowAction, TABLE_ROW_ACTION_ID } from '@shell/core/types';
import { addResourceAction } from '../resource-action';
import { apiPagePath } from '../utils/view-in-api';
import ApiSlideIn from '../components/ApiSlideIn.vue';

jest.doMock('@rancher/auto-import', () => ({ importTypes: jest.fn() }), { virtual: true });

function createStore() {
  return { $shell: { slideIn: { open: jest.fn() } } };
}

function addedAction(store: any = createStore()) {
  const addAction = jest.fn();

  addResourceAction({ addAction } as any as IExtension, store);

  return { addAction, action: addAction.mock.calls[0][2] as TableRowAction };
}

describe('extension: internal-api-ui resource action', () => {
  it('should add one table action for every route', () => {
    const { addAction, action } = addedAction();

    expect(addAction).toHaveBeenCalledTimes(1);
    expect(addAction).toHaveBeenCalledWith(ActionLocation.TABLE, {}, action);
  });

  it('should have the view in API id', () => {
    const { action } = addedAction();

    expect(action.id).toStrictEqual(TABLE_ROW_ACTION_ID.VIEW_IN_API);
    expect(action.id).toStrictEqual('view-in-api');
  });

  it('should be labelled from its translation key', () => {
    expect(addedAction().action.labelKey).toStrictEqual('internalApiUi.resourceAction');
  });

  it('should have the code icon', () => {
    expect(addedAction().action.icon).toStrictEqual('icon-code');
  });

  it.each([
    [true, true],
    [false, false],
    [undefined, false],
  ])('should be enabled as the resource\'s canViewInApi %s: %s', (canViewInApi, expected) => {
    const { action } = addedAction();
    const enabled = action.enabled as (resource: any) => boolean;

    expect(enabled({ canViewInApi })).toStrictEqual(expected);
  });

  describe('invoke', () => {
    const cases: [string, any, boolean][] = [
      ['the cluster store', { storeName: 'cluster' }, true],
      ['an extension store flagged as a cluster store', { storeName: 'my-store', isClusterStore: true }, true],
      ['the management store', { storeName: 'management' }, false],
    ];

    it.each(cases)('should open the API slide-in for the resource for %s', (_, $getters, isClusterStore) => {
      const store = createStore();
      const { action } = addedAction(store);
      const resource = {
        links:        { self: '/v1/pods/ns/x' },
        $getters,
        $rootGetters: { clusterId: 'c-1' },
      };

      action.invoke({} as any, [resource], {} as any);

      expect(store.$shell.slideIn.open).toHaveBeenCalledTimes(1);
      expect(store.$shell.slideIn.open).toHaveBeenCalledWith(ApiSlideIn, {
        width:  'wide',
        height: 'full',
        props:  { url: apiPagePath('/v1/pods/ns/x', isClusterStore, 'c-1').query.api },
      });
    });

    it('should not use the resource\'s router or open a window', () => {
      const store = createStore();
      const { action } = addedAction(store);
      const currentRouter = jest.fn();
      const open = jest.spyOn(window, 'open').mockImplementation(() => null);
      const resource = {
        links:        { self: '/v1/pods/ns/x' },
        $getters:     { storeName: 'management' },
        $rootGetters: { clusterId: 'c-1' },
        currentRouter,
      };

      action.invoke({} as any, [resource], {} as any);

      expect(currentRouter).not.toHaveBeenCalled();
      expect(open).not.toHaveBeenCalled();

      open.mockRestore();
    });
  });

  it('should be added by the extension\'s index', async() => {
    const plugin = await import('../index');
    const extension = {
      addRoutes: jest.fn(), enableServerSidePagination: jest.fn(), addAction: jest.fn(), metadata: {}
    } as any as IExtension;

    plugin.default(extension, { store: {} });

    expect(extension.addAction).toHaveBeenCalledWith(ActionLocation.TABLE, {}, expect.objectContaining({ labelKey: 'internalApiUi.resourceAction' }));
  });
});
