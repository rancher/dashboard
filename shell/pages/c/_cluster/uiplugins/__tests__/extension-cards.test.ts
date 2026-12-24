/**
 * The card view-model: what each extension card shows. Pure functions, so these call them
 * directly rather than through a mounted page.
 *
 * Moved here from `index.test.ts` when the view-model left `index.vue`; the assertions are
 * unchanged.
 */

// `shell/config/uiplugins` captures the extensions API version at module scope and webpack
// only defines it in a real build, so it is set before the modules that read it are loaded.
process.env.UI_EXTENSIONS_API_VERSION = '217.0.0';

describe('extension cards', () => {
  /* eslint-disable @typescript-eslint/no-var-requires */
  const {
    getPluginActions, getSubHeaderItems, getFooterItems, getStatuses
  } = require('../extension-cards');
  const { CATALOG: CATALOG_ANNOTATIONS } = require('@shell/config/labels-annotations');
  /* eslint-enable @typescript-eslint/no-var-requires */

  const t = (key: string, args?: object) => {
    if (args) {
      return `${ key } with ${ JSON.stringify(args) }`;
    }

    return key;
  };


  describe('getPluginActions', () => {
    it('should return install action for a non-installed plugin with installable versions', () => {
      const plugin = {
        installed:           false,
        installableVersions: [{ version: '1.0.0' }],
        builtin:             false,
        upgrade:             null,
      };
      const actions = getPluginActions(plugin, t);

      expect(actions).toHaveLength(1);
      expect(actions[0].action).toBe('install');
    });

    it('should return uninstall action for an installed, non-builtin plugin', () => {
      const plugin = {
        installed:           true,
        installableVersions: [],
        builtin:             false,
        upgrade:             null,
      };
      const actions = getPluginActions(plugin, t);

      expect(actions.find((action: any) => action.action === 'uninstall')).toBeDefined();
    });

    it('should not return uninstall action for a builtin plugin', () => {
      const plugin = {
        installed:           true,
        installableVersions: [],
        builtin:             true,
        upgrade:             null,
      };
      const actions = getPluginActions(plugin, t);

      expect(actions.some((action: any) => action.action === 'uninstall')).toBe(false);
    });

    it('should return upgrade action for an installed plugin with an upgrade', () => {
      const plugin = {
        installed:           true,
        installableVersions: [],
        builtin:             false,
        upgrade:             '1.1.0',
      };
      const actions = getPluginActions(plugin, t);

      expect(actions.some((action: any) => action.action === 'upgrade')).toBe(true);
    });

    it('should return downgrade action for an installed plugin with older installable versions', () => {
      const plugin = {
        installed:           true,
        installableVersions: [{ version: '1.0.0' }, { version: '0.9.0' }],
        builtin:             false,
        upgrade:             null,
        installedVersion:    '1.0.0',
      };
      const actions = getPluginActions(plugin, t);

      expect(actions.some((action: any) => action.action === 'downgrade')).toBe(true);
    });

    it('should return all applicable actions (upgrade, downgrade, uninstall)', () => {
      const plugin = {
        installed:           true,
        installableVersions: [{ version: '1.1.0' }, { version: '1.0.0' }, { version: '0.9.0' }],
        builtin:             false,
        upgrade:             '1.1.0',
        installedVersion:    '1.0.0',
      };
      const actions = getPluginActions(plugin, t);

      expect(actions.map((action: any) => action.action)).toContain('uninstall');
      expect(actions.map((action: any) => action.action)).toContain('upgrade');
      expect(actions.map((action: any) => action.action)).toContain('downgrade');
    });

    it('should not offer a downgrade from a chart whose app version is higher than its chart versions', () => {
      const plugin = {
        installed:           true,
        builtin:             false,
        installedVersion:    '0.4.10',
        installableVersions: [{ version: '0.4.11' }, { version: '0.4.10' }],
      };
      const actions = getPluginActions(plugin, t);

      expect(actions.some((action: any) => action.action === 'downgrade')).toBe(false);
    });

    it('should offer a downgrade to a lower chart version', () => {
      const plugin = {
        installed:           true,
        builtin:             false,
        installedVersion:    '0.4.11',
        installableVersions: [{ version: '0.4.11' }, { version: '0.4.10' }],
      };
      const actions = getPluginActions(plugin, t);

      expect(actions.some((action: any) => action.action === 'downgrade')).toBe(true);
    });
  });

  describe('getSubHeaderItems', () => {
    it('should return version info', () => {
      const plugin = { displayVersionLabel: 'v1.0.0' };
      const items = getSubHeaderItems(plugin, t);

      expect(items[0].label).toBe('v1.0.0');
    });

    it('should show installing status', () => {
      const plugin = { displayVersionLabel: 'v1.0.0', installing: 'install' };
      const items = getSubHeaderItems(plugin, t);

      expect(items.find((item: any) => item.label === 'plugins.labels.installing')).toBeDefined();
    });

    it('should show uninstalling status', () => {
      const plugin = { displayVersionLabel: 'v1.0.0', installing: 'uninstall' };
      const items = getSubHeaderItems(plugin, t);

      expect(items.find((item: any) => item.label === 'plugins.labels.uninstalling')).toBeDefined();
    });

    it('should show upgrading status', () => {
      const plugin = { displayVersionLabel: 'v1.0.0', installing: 'upgrade' };
      const items = getSubHeaderItems(plugin, t);

      expect(items.find((item: any) => item.label === 'plugins.labels.upgrading')).toBeDefined();
    });

    it('should show downgrading status', () => {
      const plugin = { displayVersionLabel: 'v1.0.0', installing: 'downgrade' };
      const items = getSubHeaderItems(plugin, t);

      expect(items.find((item: any) => item.label === 'plugins.labels.downgrading')).toBeDefined();
    });

    it('should include date info', () => {
      const plugin = { created: '2023-01-01T00:00:00Z' };
      const items = getSubHeaderItems(plugin, t);

      expect(items.find((item: any) => item.icon === 'icon-refresh-alt')).toBeDefined();
    });
  });

  describe('getFooterItems', () => {
    it('should return "developer" label for isDeveloper plugins', () => {
      const plugin = { isDeveloper: true };
      const items = getFooterItems(plugin, t);

      expect(items[0].labels).toContain('plugins.labels.isDeveloper');
    });

    it('should return "builtin" label for builtin plugins', () => {
      const plugin = { builtin: true };
      const items = getFooterItems(plugin, t);

      expect(items[0].labels).toContain('plugins.labels.builtin');
    });

    it('should return "third-party" label for non-certified, non-builtin plugins', () => {
      const plugin = { builtin: false, certified: false };
      const items = getFooterItems(plugin, t);

      expect(items[0].labels).toContain('plugins.labels.third-party');
    });

    it('should not return "third-party" for certified plugins', () => {
      const plugin = { builtin: false, certified: true };
      const items = getFooterItems(plugin, t);

      expect(items).toHaveLength(0);
    });

    it('should return "experimental" label for experimental plugins', () => {
      const plugin = { builtin: false, experimental: true };
      const items = getFooterItems(plugin, t);

      expect(items[0].labels).toContain('plugins.labels.experimental');
    });

    it('should return no items if no labels apply', () => {
      const plugin = {
        builtin: false, certified: true, experimental: false
      };
      const items = getFooterItems(plugin, t);

      expect(items).toHaveLength(0);
    });

    it('should display repository name for non-installed plugins with chart info', () => {
      const plugin = {
        installed: false,
        chart:     { repoNameDisplay: 'rancher-charts' },
        certified: true
      };
      const items = getFooterItems(plugin, t);

      expect(items).toHaveLength(1);
      expect(items[0].icon).toBe('repository-alt');
      expect(items[0].labels).toStrictEqual(['rancher-charts']);
    });

    it('should display repository name for installed plugins when chart info is present (original repo exists)', () => {
      const plugin = {
        installed: true,
        chart:     { repoNameDisplay: 'rancher-charts' },
        certified: true
      };
      const items = getFooterItems(plugin, t);

      expect(items).toHaveLength(1);
      expect(items[0].icon).toBe('repository-alt');
      expect(items[0].labels).toStrictEqual(['rancher-charts']);
    });

    it('should display original repository name for installed plugins when original repo was removed', () => {
      const plugin = {
        installed:               true,
        originalRepoNameDisplay: 'removed-repo',
        certified:               true
      };
      const items = getFooterItems(plugin, t);

      expect(items).toHaveLength(1);
      expect(items[0].icon).toBe('repository-alt');
      expect(items[0].labels).toStrictEqual(['removed-repo']);
    });

    it('should prefer chart.repoNameDisplay over originalRepoNameDisplay when both are present', () => {
      const plugin = {
        installed:               true,
        chart:                   { repoNameDisplay: 'current-repo' },
        originalRepoNameDisplay: 'original-repo',
        certified:               true
      };
      const items = getFooterItems(plugin, t);

      expect(items).toHaveLength(1);
      expect(items[0].labels).toStrictEqual(['current-repo']);
    });

    it('should NOT display repository name when neither chart nor originalRepoNameDisplay are present', () => {
      const plugin = {
        installed: true,
        certified: true
      };
      const items = getFooterItems(plugin, t);

      expect(items).toHaveLength(0);
    });
  });

  describe('getStatuses', () => {
    it('should return "installed" status with version for installed, non-builtin plugins', () => {
      const plugin = {
        installed:           true,
        builtin:             false,
        installing:          false,
        installedVersion:    '1.2.3',
        displayVersionLabel: '1.2.3',
      };
      const statuses = getStatuses(plugin, t);

      expect(statuses[0].tooltip.text).toBe('generic.installed (1.2.3)');
    });

    it('should name both versions in the installed tooltip when the app version differs', () => {
      const plugin = {
        installed:           true,
        builtin:             false,
        installing:          false,
        installedVersion:    '0.4.10',
        displayVersionLabel: '4.1.0 (0.4.10)',
      };
      const statuses = getStatuses(plugin, t);

      expect(statuses[0].tooltip.text).toBe('generic.installed (4.1.0 (0.4.10))');
    });

    it('should return "upgradeable" status naming the latest version for plugins with an upgrade', () => {
      const plugin = { upgrade: '1.1.0' };
      const statuses = getStatuses(plugin, t);

      expect(statuses[0].tooltip.text).toBe('plugins.upgradeableTo with {"version":"1.1.0"}');
    });

    it('should return "deprecated" status for deprecated plugins', () => {
      const plugin = { chart: { versions: [{ annotations: { [CATALOG_ANNOTATIONS.DEPRECATED]: 'true' } }] } };
      const statuses = getStatuses(plugin, t);

      expect(statuses[0].tooltip.text).toBe('generic.deprecated');
      expect(statuses[0].color).toBe('error');
    });

    it('should return error status for installedError', () => {
      const plugin = { installedError: 'An error occurred' };
      const statuses = getStatuses(plugin, t);

      expect(statuses[0].icon).toBe('icon-alert-alt');
      expect(statuses[0].color).toBe('error');
      expect(statuses[0].tooltip.text).toBe('An error occurred');
    });

    it('should return warning status for incompatibilityMessage', () => {
      const plugin = { incompatibilityMessage: 'Incompatible version' };
      const statuses = getStatuses(plugin, t);

      expect(statuses[0].icon).toBe('icon-alert-alt');
      expect(statuses[0].color).toBe('error');
      expect(statuses[0].tooltip.text).toBe('Incompatible version');
    });

    it('should return error status for helmError', () => {
      const plugin = { helmError: true };
      const statuses = getStatuses(plugin, t);

      expect(statuses[0].icon).toBe('icon-alert-alt');
      expect(statuses[0].color).toBe('error');
      expect(statuses[0].tooltip.text).toBe('plugins.helmError');
    });

    it('should combine deprecated and error messages in a single tooltip', () => {
      const plugin = { chart: { versions: [{ annotations: { [CATALOG_ANNOTATIONS.DEPRECATED]: 'true' } }] }, helmError: true };
      const statuses = getStatuses(plugin, t);
      const errorStatus = statuses.find((status: any) => status.color === 'error');

      expect(errorStatus.tooltip.text).toBe('generic.deprecated<br/>plugins.helmError');
    });
  });
});
