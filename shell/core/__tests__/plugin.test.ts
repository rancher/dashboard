import { Plugin } from '@shell/core/plugin';
import { ActionLocation, ExtensionPoint } from '@shell/core/types';

describe('plugin.addAction', () => {
  const action = { labelKey: 'some.key', invoke: jest.fn() };

  it('stores a header menu action under the header-menu-action key with its location config', () => {
    const plugin = new Plugin('test-extension');
    const when = { path: [{ urlPath: '/c/_/internal-api-global' }] };

    plugin.addAction(ActionLocation.HEADER_MENU, when, action);

    expect(plugin.uiConfig[ExtensionPoint.ACTION]['header-menu-action']).toStrictEqual([{ ...action, locationConfig: when }]);
  });

  it('turns a string location into a resource location config', () => {
    const plugin = new Plugin('test-extension');

    plugin.addAction(ActionLocation.HEADER_MENU, 'pod', action);

    expect(plugin.uiConfig[ExtensionPoint.ACTION]['header-menu-action'][0].locationConfig).toStrictEqual({ resource: 'pod' });
  });

  it('keeps header menu actions apart from header actions', () => {
    const plugin = new Plugin('test-extension');

    plugin.addAction(ActionLocation.HEADER_MENU, {}, action);
    plugin.addAction(ActionLocation.HEADER, {}, action);

    expect(plugin.uiConfig[ExtensionPoint.ACTION]['header-menu-action']).toHaveLength(1);
    expect(plugin.uiConfig[ExtensionPoint.ACTION]['header-action']).toHaveLength(1);
  });
});
