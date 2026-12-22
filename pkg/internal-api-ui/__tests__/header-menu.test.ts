import { ActionLocation, HeaderMenuAction, IExtension } from '@shell/core/types';
import { addHeaderMenu } from '../header-menu';
import { GLOBAL_PATH } from '../routing';

jest.doMock('@rancher/auto-import', () => ({ importTypes: jest.fn() }), { virtual: true });

function addedAction() {
  const addAction = jest.fn();

  addHeaderMenu({ addAction } as any as IExtension);

  return { addAction, action: addAction.mock.calls[0][2] as HeaderMenuAction };
}

describe('extension: internal-api-ui header menu', () => {
  it('should add only the Explore API entry, to the header menu, for every route', () => {
    const { addAction, action } = addedAction();

    expect(addAction).toHaveBeenCalledTimes(1);
    expect(addAction).toHaveBeenCalledWith(ActionLocation.HEADER_MENU, {}, action);
  });

  it('should be labelled from its translation key', () => {
    expect(addedAction().action.labelKey).toStrictEqual('internalApiUi.headerMenu.global');
  });

  it('should have the code icon', () => {
    expect(addedAction().action.icon).toStrictEqual('icon-code');
  });

  it('should weight below the page entries', () => {
    expect(addedAction().action.weight).toStrictEqual(-10);
  });

  it.each([
    [true, true],
    [false, false],
  ])('should be enabled when the view-in-api preference is %s: %s', (pref, expected) => {
    const { action } = addedAction();
    const enabled = action.enabled as (ctx: any) => boolean;

    expect(enabled({ $store: { getters: { 'prefs/get': () => pref } } })).toStrictEqual(expected);
  });

  it('should push the global page, with no api query', () => {
    const { action } = addedAction();
    const push = jest.fn();

    action.invoke.call({ $router: { push } }, {} as any, [], {} as any);

    expect(push).toHaveBeenCalledWith('/internal-api-global');
  });

  it('should push the path GLOBAL_PATH names', () => {
    expect(GLOBAL_PATH).toStrictEqual('/internal-api-global');
  });

  it('should be added by the extension\'s index', async() => {
    const plugin = await import('../index');
    const extension = {
      addRoutes: jest.fn(), enableServerSidePagination: jest.fn(), addAction: jest.fn(), metadata: {}
    } as any as IExtension;

    plugin.default(extension, { store: {} });

    expect(extension.addAction).toHaveBeenCalledWith(ActionLocation.HEADER_MENU, {}, expect.objectContaining({ labelKey: 'internalApiUi.headerMenu.global' }));
  });
});
