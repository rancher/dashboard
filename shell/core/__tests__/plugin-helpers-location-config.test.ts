import { getApplicableExtensionEnhancements } from '@shell/core/plugin-helpers';
import { Plugin } from '@shell/core/plugin';
import { CardLocation, ExtensionPoint, TabLocation } from '@shell/core/types';
import { _DETAIL } from '@shell/config/query-params';

const baseRoute: any = {
  params: { resource: 'pod' },
  query:  {},
  hash:   '',
  name:   'c-cluster-product-resource-id',
  meta:   {},
};

describe('fx: checkExtensionRouteBinding, invalid locationConfig', () => {
  it.each([
    ['undefined', undefined],
    ['null', null],
    ['boolean', false],
    ['number', 42],
    ['string', 'pod'],
    ['array', []],
  ])('should skip a registration whose locationConfig is %s without throwing', (_label, locationConfig) => {
    const pluginCtx: any = { $extension: { getUIConfig: () => [{ name: 'bad', locationConfig }] } };

    expect(
      getApplicableExtensionEnhancements(pluginCtx, ExtensionPoint.CARD, CardLocation.CLUSTER_DASHBOARD_CARD, baseRoute)
    ).toStrictEqual([]);
  });

  it('should skip null or undefined entries returned by getUIConfig without throwing', () => {
    const validCard = { name: 'good', locationConfig: {} };
    const pluginCtx: any = { $extension: { getUIConfig: () => [null, undefined, validCard] } };

    expect(
      getApplicableExtensionEnhancements(pluginCtx, ExtensionPoint.CARD, CardLocation.CLUSTER_DASHBOARD_CARD, baseRoute)
    ).toStrictEqual([validCard]);
  });

  it('should skip bad registrations while keeping valid registrations in the same location', () => {
    const validCard = { name: 'good', locationConfig: {} };
    const matchedResourceCard = { name: 'pods-only', locationConfig: { resource: 'pod' } };
    const pluginCtx: any = {
      $extension: {
        getUIConfig: () => [
          { name: 'missing', locationConfig: undefined },
          validCard,
          { name: 'null-config', locationConfig: null },
          matchedResourceCard,
        ]
      }
    };

    const result = getApplicableExtensionEnhancements(
      pluginCtx, ExtensionPoint.CARD, CardLocation.CLUSTER_DASHBOARD_CARD, baseRoute
    );

    expect(result).toStrictEqual([validCard, matchedResourceCard]);
  });

  it('should skip an extension card registered via Plugin.addCard with undefined locationConfig', () => {
    const plugin = new Plugin('probe-ext');
    const component = () => Promise.resolve({ template: '<div />' });

    plugin.addCard(CardLocation.CLUSTER_DASHBOARD_CARD, undefined as any, { label: 'Bad', component });
    plugin.addCard(CardLocation.CLUSTER_DASHBOARD_CARD, {}, { label: 'Good', component });

    const pluginCtx: any = { $extension: { getUIConfig: (type: string, area: string) => plugin.uiConfig[type]?.[area] || [] } };
    const result = getApplicableExtensionEnhancements<any>(
      pluginCtx, ExtensionPoint.CARD, CardLocation.CLUSTER_DASHBOARD_CARD, baseRoute
    );

    expect(result.map((c) => c.label)).toStrictEqual(['Good']);
  });
});

describe('Plugin.addTab with invalid locationConfig', () => {
  const component = () => Promise.resolve({ template: '<div />' });

  it('should not throw or mutate arrays when addTab is called for RESOURCE_DETAIL with null, undefined, or array when', () => {
    const plugin = new Plugin('probe-ext');
    const arr: any = [];

    expect(() => plugin.addTab(TabLocation.RESOURCE_DETAIL, null as any, { name: 'null-tab', component })).not.toThrow();
    expect(() => plugin.addTab(TabLocation.RESOURCE_DETAIL, undefined as any, { name: 'undef-tab', component })).not.toThrow();
    expect(() => plugin.addTab(TabLocation.RESOURCE_DETAIL, arr, { name: 'arr-tab', component })).not.toThrow();
    expect(arr.mode).toBeUndefined();

    const pluginCtx: any = { $extension: { getUIConfig: (type: string, area: string) => plugin.uiConfig[type]?.[area] || [] } };

    expect(
      getApplicableExtensionEnhancements(pluginCtx, ExtensionPoint.TAB, TabLocation.RESOURCE_DETAIL as any, baseRoute)
    ).toStrictEqual([]);
  });

  it('should still default mode to [_DETAIL] for a valid RESOURCE_DETAIL object locationConfig without mode', () => {
    const plugin = new Plugin('probe-ext');
    const when: any = { resource: 'pod' };

    plugin.addTab(TabLocation.RESOURCE_DETAIL, when, { name: 'valid-tab', component });

    expect(when.mode).toStrictEqual([_DETAIL]);
  });
});
