import { ActionLocation, IExtension, TableRowAction } from '@shell/core/types';
import { addResourceAction } from '../resource-action';
import { apiPagePath } from '../utils/view-in-api';

jest.doMock('@rancher/auto-import', () => ({ importTypes: jest.fn() }), { virtual: true });

function addedAction() {
  const addAction = jest.fn();

  addResourceAction({ addAction } as any as IExtension);

  return { addAction, action: addAction.mock.calls[0][2] as TableRowAction };
}

describe('extension: internal-api-ui resource action', () => {
  it('should add one table action for every route', () => {
    const { addAction, action } = addedAction();

    expect(addAction).toHaveBeenCalledTimes(1);
    expect(addAction).toHaveBeenCalledWith(ActionLocation.TABLE, {}, action);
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

  it.each([
    ['the cluster store', { storeName: 'cluster' }, true],
    ['an extension store flagged as a cluster store', { storeName: 'my-store', isClusterStore: true }, true],
    ['the management store', { storeName: 'management' }, false],
  ])('should push the API page of the resource for %s', (_, $getters, isClusterStore) => {
    const { action } = addedAction();
    const push = jest.fn();
    const resource = {
      links:         { self: '/v1/pods/ns/x' },
      $getters,
      $rootGetters:  { clusterId: 'c-1' },
      currentRouter: () => ({ push }),
    };

    action.invoke({} as any, [resource], {} as any);

    expect(push).toHaveBeenCalledWith(apiPagePath('/v1/pods/ns/x', isClusterStore, 'c-1'));
  });

  it('should be added by the extension\'s index', async() => {
    const plugin = await import('../index');
    const extension = {
      addRoutes: jest.fn(), enableServerSidePagination: jest.fn(), addAction: jest.fn(), metadata: {}
    } as any as IExtension;

    plugin.default(extension);

    expect(extension.addAction).toHaveBeenCalledWith(ActionLocation.TABLE, {}, expect.objectContaining({ labelKey: 'internalApiUi.resourceAction' }));
  });
});
