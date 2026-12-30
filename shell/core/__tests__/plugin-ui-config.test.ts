import { Plugin } from '@shell/core/plugin';
import { ExtensionPoint, TabLocation } from '@shell/core/types';

describe('Plugin uiConfig extension provenance', () => {
  it('records the package name without version on uiConfig entries when provided', () => {
    const plugin = new Plugin('vulnerability-scanner-0.9.2', 'vulnerability-scanner');

    plugin.addTab(TabLocation.RESOURCE_DETAIL_PAGE, { resource: ['apps.deployment'] }, {
      name:      'vulnerabilities',
      label:     'Vulnerabilities',
      component: () => Promise.resolve({}),
    });

    const entries = plugin.uiConfig[ExtensionPoint.TAB][TabLocation.RESOURCE_DETAIL_PAGE];

    expect(entries).toHaveLength(1);
    expect(entries[0].extension).toBe('vulnerability-scanner');
  });

  it('defaults packageName and uiConfig extension to id when packageName is omitted', () => {
    const plugin = new Plugin('builtin-ext');

    plugin.addTab(TabLocation.RESOURCE_DETAIL, 'pod', {
      name:      'custom-tab',
      label:     'Custom Tab',
      component: () => Promise.resolve({}),
    });

    const entries = plugin.uiConfig[ExtensionPoint.TAB][TabLocation.RESOURCE_DETAIL];

    expect(plugin.packageName).toBe('builtin-ext');
    expect(entries).toHaveLength(1);
    expect(entries[0].extension).toBe('builtin-ext');
  });
});
