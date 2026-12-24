/**
 * Building the extension list: turning catalog charts, loaded extensions, UIPlugin CRs and
 * Helm releases into one card each.
 *
 * Moved here from `index.test.ts` when this logic left `index.vue`. The assertions are
 * unchanged; only the call sites moved from a mounted page to the module, with the state
 * the page used to hold passed in as a context.
 */

// `shell/config/uiplugins` captures the extensions API version at module scope and webpack
// only defines it in a real build, so it is set before the modules that read it are loaded.
process.env.UI_EXTENSIONS_API_VERSION = '217.0.0';

describe('extension list', () => {
  /* eslint-disable @typescript-eslint/no-var-requires */
  const {
    certificationFlags, incompatibilityMessage, chartItem, loadedPluginItem, wirePluginCR, mergeErrors
  } = require('../extension-list');
  const { UI_PLUGIN_NAMESPACE, UI_PLUGIN_CHART_ANNOTATIONS, EXTENSIONS_INCOMPATIBILITY_TYPES } = require('@shell/config/uiplugins');
  const { CATALOG: CATALOG_ANNOTATIONS } = require('@shell/config/labels-annotations');
  /* eslint-enable @typescript-eslint/no-var-requires */

  const t = (key: string, args?: object) => {
    if (args) {
      return `${ key } with ${ JSON.stringify(args) }`;
    }

    return key;
  };

  /**
   * The state list building reads. Defaults match what the page holds on a freshly mounted,
   * empty Extensions screen.
   */
  const makeCtx = (overrides: Record<string, any> = {}) => ({
    charts:            [],
    loadedPlugins:     [],
    pluginCRs:         [],
    apps:              [],
    installing:        {},
    helmErrors:        {},
    loadErrors:        {},
    installedFromRepo: {},
    rancherVersion:    null,
    kubeVersion:       null,
    bundleMembership:  {},
    seenBundleMembers: {},
    t,
    repoDisplayName:   (repoName: string) => repoName,
    ...overrides,
  });

  /**
   * `chartItem` adds the version and certification members with `Object.assign`, so they are
   * absent from the return type TypeScript infers. Describe the ones these assertions read.
   */
  const assignedFieldsOf = (item: object): {
    displayVersion?: string;
    displayVersionLabel?: string;
    installing?: string;
    primeOnly?: boolean;
    experimental?: boolean;
    certified?: boolean;
  } => item as any;


  describe('extractCertificationFlags', () => {
    it('should extract all flags as true when annotations match', () => {
      const annotations = {
        [CATALOG_ANNOTATIONS.PRIME_ONLY]:   'true',
        [CATALOG_ANNOTATIONS.EXPERIMENTAL]: 'true',
        [CATALOG_ANNOTATIONS.CERTIFIED]:    CATALOG_ANNOTATIONS._RANCHER,
      };
      const result = certificationFlags(annotations);

      expect(result).toStrictEqual({
        primeOnly:    true,
        experimental: true,
        certified:    true,
      });
    });

    it('should return all flags as false when annotations are empty', () => {
      const result = certificationFlags({});

      expect(result).toStrictEqual({
        primeOnly:    false,
        experimental: false,
        certified:    false,
      });
    });

    it('should return all flags as false when annotations are undefined', () => {
      const result = certificationFlags(undefined);

      expect(result).toStrictEqual({
        primeOnly:    false,
        experimental: false,
        certified:    false,
      });
    });

    it('should not treat non-"true" values as truthy for primeOnly and experimental', () => {
      const annotations = {
        [CATALOG_ANNOTATIONS.PRIME_ONLY]:   'false',
        [CATALOG_ANNOTATIONS.EXPERIMENTAL]: '1',
        [CATALOG_ANNOTATIONS.CERTIFIED]:    'community',
      };
      const result = certificationFlags(annotations);

      expect(result).toStrictEqual({
        primeOnly:    false,
        experimental: false,
        certified:    false,
      });
    });

    it('should handle partial annotations', () => {
      const annotations = { [CATALOG_ANNOTATIONS.PRIME_ONLY]: 'true' };
      const result = certificationFlags(annotations);

      expect(result).toStrictEqual({
        primeOnly:    true,
        experimental: false,
        certified:    false,
      });
    });
  });

  describe('buildIncompatibilityMessage', () => {
    it('should build a message for HOST incompatibility type', () => {
      const versionData = {
        version:                    '2.0.0',
        versionIncompatibilityData: {
          type:           EXTENSIONS_INCOMPATIBILITY_TYPES.HOST,
          cardMessageKey: 'plugins.incompatible.host',
          required:       'rancher-prime',
          mainHost:       'rancher-manager',
        }
      };
      const result = incompatibilityMessage(versionData, t);

      expect(result).toBe(`plugins.incompatible.host with ${ JSON.stringify({
        version:  '2.0.0',
        required: 'rancher-prime',
        mainHost: 'rancher-manager',
      }) }`);
    });

    it('should build a message for non-HOST incompatibility type without mainHost', () => {
      const versionData = {
        version:                    '2.0.0',
        versionIncompatibilityData: {
          type:           EXTENSIONS_INCOMPATIBILITY_TYPES.KUBE,
          cardMessageKey: 'plugins.incompatible.kube',
          required:       '1.25.0',
        }
      };
      const result = incompatibilityMessage(versionData, t);

      expect(result).toBe(`plugins.incompatible.kube with ${ JSON.stringify({
        version:  '2.0.0',
        required: '1.25.0',
      }) }`);
    });

    it('should handle missing required field', () => {
      const versionData = {
        version:                    '2.0.0',
        versionIncompatibilityData: {
          type:           EXTENSIONS_INCOMPATIBILITY_TYPES.UI,
          cardMessageKey: 'plugins.incompatible.ui',
        }
      };
      const result = incompatibilityMessage(versionData, t);

      expect(result).toBe(`plugins.incompatible.ui with ${ JSON.stringify({
        version:  '2.0.0',
        required: undefined,
      }) }`);
    });
  });

  describe('mapChartToPluginItem', () => {
    const createChartCtx = () => makeCtx({ rancherVersion: '2.9.0', kubeVersion: '1.28.0' });

    it('should map a chart with compatible versions correctly', () => {
      const w = createChartCtx();

      const chart = {
        chartName:        'my-extension',
        chartNameDisplay: 'My Extension',
        chartDescription: 'A test extension',
        id:               'repo/my-extension',
        icon:             'chart-icon.svg',
        versions:         [{
          version:     '1.0.0',
          appVersion:  '1.0.0',
          created:     '2024-01-01',
          annotations: {
            [CATALOG_ANNOTATIONS.EXPERIMENTAL]: 'true',
            [CATALOG_ANNOTATIONS.CERTIFIED]:    CATALOG_ANNOTATIONS._RANCHER,
          }
        }]
      };

      const result = chartItem(chart, w);

      expect(result.name).toBe('my-extension');
      expect(result.label).toBe('My Extension');
      expect(result.description).toBe('A test extension');
      expect(result.id).toBe('repo/my-extension');
      expect(result.installed).toBe(false);
      expect(result.builtin).toBe(false);
      expect(result.chart).toBe(chart);
      expect(result.versions).toHaveLength(1);
      expect(assignedFieldsOf(result).displayVersion).toBe('1.0.0');
      expect(assignedFieldsOf(result).displayVersionLabel).toBe('1.0.0');
    });

    it('should use chart annotation DISPLAY_NAME as label when present', () => {
      const w = createChartCtx();

      const chart = {
        chartName:        'my-extension',
        chartNameDisplay: 'My Extension',
        chartDescription: 'desc',
        id:               'repo/my-extension',
        versions:         [{
          version:     '1.0.0',
          annotations: { [UI_PLUGIN_CHART_ANNOTATIONS.DISPLAY_NAME]: 'Custom Display Name' }
        }],
      };

      const result = chartItem(chart, w);

      expect(result.label).toBe('Custom Display Name');
    });

    it('should set installing status when plugin is being installed', () => {
      const w = createChartCtx();

      w.installing = { 'repo/my-extension': 'install' };

      const chart = {
        chartName:        'my-extension',
        chartNameDisplay: 'My Extension',
        chartDescription: 'desc',
        id:               'repo/my-extension',
        versions:         [{ version: '1.0.0', annotations: {} }]
      };

      const result = chartItem(chart, w);

      expect(assignedFieldsOf(result).installing).toBe('install');
    });

    it('should extract certification flags from compatible version', () => {
      const w = createChartCtx();

      const chart = {
        chartName:        'certified-extension',
        chartNameDisplay: 'Certified Extension',
        chartDescription: 'desc',
        id:               'repo/certified',
        versions:         [{
          version:     '1.0.0',
          annotations: {
            [CATALOG_ANNOTATIONS.PRIME_ONLY]:   'true',
            [CATALOG_ANNOTATIONS.EXPERIMENTAL]: 'false',
            [CATALOG_ANNOTATIONS.CERTIFIED]:    CATALOG_ANNOTATIONS._RANCHER,
          }
        }]
      };

      const result = chartItem(chart, w);

      expect(assignedFieldsOf(result).primeOnly).toBe(true);
      expect(assignedFieldsOf(result).experimental).toBe(false);
      expect(assignedFieldsOf(result).certified).toBe(true);
    });
  });

  describe('buildLoadedPluginItem', () => {
    it('should build an item for a non-builtin loaded plugin', () => {
      const plugin = {
        name:     'my-plugin',
        id:       'my-plugin-id',
        builtin:  false,
        metadata: {
          version:     '1.2.3',
          description: 'Plugin description',
          icon:        'plugin-icon.svg',
          rancher:     { annotations: {} },
        }
      };

      const result = loadedPluginItem(plugin);

      expect(result).toStrictEqual({
        name:                'my-plugin',
        label:               'my-plugin',
        description:         'Plugin description',
        icon:                'plugin-icon.svg',
        id:                  'my-plugin-id',
        versions:            [],
        displayVersion:      '1.2.3',
        displayVersionLabel: '1.2.3',
        installed:           true,
        installedVersion:    '1.2.3',
        builtin:             false,
        primeOnly:           false,
        experimental:        false,
        certified:           false,
      });
    });

    it('should use DISPLAY_NAME annotation as label when available', () => {
      const plugin = {
        name:     'my-plugin',
        id:       'my-plugin-id',
        builtin:  false,
        metadata: {
          version: '1.0.0',
          rancher: { annotations: { [UI_PLUGIN_CHART_ANNOTATIONS.DISPLAY_NAME]: 'Pretty Name' } }
        }
      };

      const result = loadedPluginItem(plugin);

      expect(result?.label).toBe('Pretty Name');
    });

    it('should return null for hidden builtin plugins', () => {
      const plugin = {
        name:     'hidden-builtin',
        id:       'hidden-id',
        builtin:  true,
        metadata: {
          version: '1.0.0',
          rancher: { [UI_PLUGIN_CHART_ANNOTATIONS.HIDDEN_BUILTIN]: true, annotations: {} }
        }
      };

      const result = loadedPluginItem(plugin);

      expect(result).toBeNull();
    });

    it('should NOT return null for visible builtin plugins', () => {
      const plugin = {
        name:     'visible-builtin',
        id:       'visible-id',
        builtin:  true,
        metadata: {
          version: '1.0.0',
          rancher: { annotations: {} }
        }
      };

      const result = loadedPluginItem(plugin);

      expect(result).not.toBeNull();
      expect(result?.builtin).toBe(true);
    });

    it('should default displayVersionLabel to "-" when version is missing', () => {
      const plugin = {
        name:     'no-version',
        id:       'no-version-id',
        builtin:  false,
        metadata: { rancher: { annotations: {} } }
      };

      const result = loadedPluginItem(plugin);

      expect(result?.displayVersionLabel).toBe('-');
    });

    it('should extract certification flags from rancher annotations', () => {
      const plugin = {
        name:     'certified-plugin',
        id:       'cert-id',
        builtin:  false,
        metadata: {
          version: '1.0.0',
          rancher: {
            annotations: {
              [CATALOG_ANNOTATIONS.PRIME_ONLY]:   'true',
              [CATALOG_ANNOTATIONS.EXPERIMENTAL]: 'true',
              [CATALOG_ANNOTATIONS.CERTIFIED]:    CATALOG_ANNOTATIONS._RANCHER,
            }
          }
        }
      };

      const result = loadedPluginItem(plugin);

      expect(result?.primeOnly).toBe(true);
      expect(result?.experimental).toBe(true);
      expect(result?.certified).toBe(true);
    });

    it('should handle metadata.rancher being a non-object', () => {
      const plugin = {
        name:     'legacy-plugin',
        id:       'legacy-id',
        builtin:  false,
        metadata: {
          version: '1.0.0',
          rancher: 'not-an-object'
        }
      };

      const result = loadedPluginItem(plugin);

      expect(result?.label).toBe('legacy-plugin');
      expect(result?.primeOnly).toBe(false);
    });
  });
  describe('wirePluginCRToChart', () => {
    let wireCtx: any;


    beforeEach(() => {
      wireCtx = makeCtx();
    });

    it('should wire CR to matching chart when found by repo name', () => {
      const apps = [{
        metadata: {
          name:      'my-plugin',
          namespace: UI_PLUGIN_NAMESPACE,
          labels:    { [CATALOG_ANNOTATIONS.CLUSTER_REPO_NAME]: 'rancher-charts' }
        },
        spec: { chart: { metadata: { annotations: {} } } }
      }];

      wireCtx = makeCtx({ apps });

      const all: any[] = [{
        name:                'my-plugin',
        chart:               { repoName: 'rancher-charts' },
        installableVersions: [],
      }];

      const pluginCR = { name: 'my-plugin', version: '1.0.0' };

      wirePluginCR(pluginCR, all, wireCtx);

      expect(all).toHaveLength(1);
      expect(all[0].installed).toBe(true);
      expect(all[0].uiplugin).toBe(pluginCR);
      expect(all[0].installedVersion).toBe('1.0.0');
    });

    it('should set upgrade when a newer installable version exists', () => {
      const apps = [{
        metadata: {
          name:      'my-plugin',
          namespace: UI_PLUGIN_NAMESPACE,
          labels:    { [CATALOG_ANNOTATIONS.CLUSTER_REPO_NAME]: 'rancher-charts' }
        },
        spec: { chart: { metadata: { annotations: {} } } }
      }];

      wireCtx = makeCtx({ apps });

      const all: any[] = [{
        name:                'my-plugin',
        chart:               { repoName: 'rancher-charts' },
        installableVersions: [{
          version: '2.0.0', appVersion: '2.0.0', annotations: {}
        }],
      }];

      const pluginCR = { name: 'my-plugin', version: '1.0.0' };

      wirePluginCR(pluginCR, all, wireCtx);

      expect(all[0].upgrade).toBe('2.0.0');
    });

    it('should NOT set upgrade when installed version matches latest', () => {
      const apps = [{
        metadata: {
          name:      'my-plugin',
          namespace: UI_PLUGIN_NAMESPACE,
          labels:    { [CATALOG_ANNOTATIONS.CLUSTER_REPO_NAME]: 'rancher-charts' }
        },
        spec: { chart: { metadata: { annotations: {} } } }
      }];

      wireCtx = makeCtx({ apps });

      const all: any[] = [{
        name:                'my-plugin',
        chart:               { repoName: 'rancher-charts' },
        installableVersions: [{ version: '1.0.0', annotations: {} }],
      }];

      const pluginCR = { name: 'my-plugin', version: '1.0.0' };

      wirePluginCR(pluginCR, all, wireCtx);

      expect(all[0].upgrade).toBeUndefined();
    });

    describe('version shown on the card', () => {
      const apps = [{
        metadata: {
          name:      'my-plugin',
          namespace: UI_PLUGIN_NAMESPACE,
          labels:    { [CATALOG_ANNOTATIONS.CLUSTER_REPO_NAME]: 'rancher-charts' }
        },
        spec: { chart: { metadata: { annotations: {} } } }
      }];

      const chartWithVersions = (versions: any[]) => ({
        name:                'my-plugin',
        chart:               { repoName: 'rancher-charts' },
        displayVersion:      versions[0].version,
        displayVersionLabel: versions[0].version,
        versions,
        installableVersions: versions,
      });

      beforeEach(() => {
        wireCtx = makeCtx({ apps });
      });

      it('should show the installed version rather than the latest available one', () => {
        const all: any[] = [chartWithVersions([
          {
            version: '2.0.0', appVersion: '2.0.0', annotations: {}
          },
          {
            version: '1.0.0', appVersion: '1.0.0', annotations: {}
          },
        ])];

        wirePluginCR({ name: 'my-plugin', version: '1.0.0' }, all, wireCtx);

        expect(all[0].displayVersion).toBe('1.0.0');
        expect(all[0].displayVersionLabel).toBe('1.0.0');
        expect(all[0].upgrade).toBe('2.0.0');
      });

      it('should show the installed chart version alongside its app version when they differ', () => {
        const all: any[] = [chartWithVersions([
          {
            version: '0.4.11', appVersion: '4.1.1', annotations: {}
          },
          {
            version: '0.4.10', appVersion: '4.1.0', annotations: {}
          },
        ])];

        wirePluginCR({ name: 'my-plugin', version: '4.1.0' }, all, wireCtx);

        expect(all[0].displayVersion).toBe('0.4.10');
        expect(all[0].displayVersionLabel).toBe('4.1.0 (0.4.10)');
      });

      it('should show the installed version even when it is no longer compatible', () => {
        const all: any[] = [{
          name:                'my-plugin',
          chart:               { repoName: 'rancher-charts' },
          displayVersion:      '2.0.0',
          displayVersionLabel: '2.0.0',
          versions:            [
            {
              version: '2.0.0', appVersion: '2.0.0', annotations: {}, isVersionCompatible: true
            },
            {
              version: '1.0.0', appVersion: '1.0.0', annotations: {}, isVersionCompatible: false
            },
          ],
          installableVersions: [{
            version: '2.0.0', appVersion: '2.0.0', annotations: {}
          }],
        }];

        wirePluginCR({ name: 'my-plugin', version: '1.0.0' }, all, wireCtx);

        expect(all[0].displayVersion).toBe('1.0.0');
        expect(all[0].displayVersionLabel).toBe('1.0.0');
      });

      it('should fall back to the plugin CR version when the chart has no matching version', () => {
        const all: any[] = [chartWithVersions([{
          version: '2.0.0', appVersion: '2.0.0', annotations: {}
        }])];

        wirePluginCR({ name: 'my-plugin', version: '1.0.0' }, all, wireCtx);

        expect(all[0].displayVersion).toBe('1.0.0');
        expect(all[0].displayVersionLabel).toBe('1.0.0');
      });

      it('should take the installed chart version from the installed app', () => {
        const appsWithChartVersion = [{
          metadata: {
            name:      'my-plugin',
            namespace: UI_PLUGIN_NAMESPACE,
            labels:    { [CATALOG_ANNOTATIONS.CLUSTER_REPO_NAME]: 'rancher-charts' }
          },
          spec: { chart: { metadata: { annotations: {}, version: '0.4.10' } } }
        }];
        const all: any[] = [chartWithVersions([
          {
            version: '0.4.11', appVersion: '4.1.1', annotations: {}
          },
          {
            version: '0.4.10', appVersion: '4.1.0', annotations: {}
          },
        ])];

        // the CR version is the app version, which is not what the versions list is keyed on
        wirePluginCR({ name: 'my-plugin', version: '4.1.0' }, all, makeCtx({ apps: appsWithChartVersion }));

        expect(all[0].installedVersion).toBe('0.4.10');
      });

      it('should fall back to matching on app version when the app reports no chart version', () => {
        const all: any[] = [chartWithVersions([
          {
            version: '0.4.11', appVersion: '4.1.1', annotations: {}
          },
          {
            version: '0.4.10', appVersion: '4.1.0', annotations: {}
          },
        ])];

        wirePluginCR({ name: 'my-plugin', version: '4.1.0' }, all, wireCtx);

        expect(all[0].installedVersion).toBe('0.4.10');
      });

      it('should fall back to the raw installed version when the repo index no longer lists it', () => {
        const all: any[] = [chartWithVersions([{
          version: '2.0.0', appVersion: '2.0.0', annotations: {}
        }])];

        wirePluginCR({ name: 'my-plugin', version: '1.0.0' }, all, wireCtx);

        expect(all[0].installedVersion).toBe('1.0.0');
      });

      it('should show the last updated date and icon of the installed version', () => {
        const all: any[] = [{
          ...chartWithVersions([
            {
              version: '2.0.0', appVersion: '2.0.0', annotations: {}, created: '2026-05-01T00:00:00Z', icon: 'new-icon.svg'
            },
            {
              version: '1.0.0', appVersion: '1.0.0', annotations: {}, created: '2025-01-01T00:00:00Z', icon: 'old-icon.svg'
            },
          ]),
          created: '2026-05-01T00:00:00Z',
          icon:    'new-icon.svg',
        }];

        wirePluginCR({ name: 'my-plugin', version: '1.0.0' }, all, wireCtx);

        expect(all[0].created).toBe('2025-01-01T00:00:00Z');
        expect(all[0].icon).toBe('old-icon.svg');
      });

      it('should keep the existing icon when the installed version has none of its own', () => {
        const all: any[] = [{
          ...chartWithVersions([
            {
              version: '2.0.0', appVersion: '2.0.0', annotations: {}, icon: 'chart-icon.svg'
            },
            {
              version: '1.0.0', appVersion: '1.0.0', annotations: {}
            },
          ]),
          icon: 'chart-icon.svg',
        }];

        wirePluginCR({ name: 'my-plugin', version: '1.0.0' }, all, wireCtx);

        expect(all[0].icon).toBe('chart-icon.svg');
      });
    });

    describe('upgrade available', () => {
      const apps = [{
        metadata: {
          name:      'my-plugin',
          namespace: UI_PLUGIN_NAMESPACE,
          labels:    { [CATALOG_ANNOTATIONS.CLUSTER_REPO_NAME]: 'rancher-charts' }
        },
        spec: { chart: { metadata: { annotations: {} } } }
      }];

      const chartWith = (versions: any[], installableVersions: any[]) => ({
        name:  'my-plugin',
        chart: { repoName: 'rancher-charts' },
        versions,
        installableVersions,
      });

      beforeEach(() => {
        wireCtx = makeCtx({ apps });
      });

      it('should not offer an upgrade to a version older than the one installed', () => {
        // 2.0.0 is installed but has become incompatible, so only 1.0.0 is still installable
        const all: any[] = [chartWith(
          [
            {
              version: '2.0.0', appVersion: '2.0.0', annotations: {}, isVersionCompatible: false
            },
            {
              version: '1.0.0', appVersion: '1.0.0', annotations: {}, isVersionCompatible: true
            },
          ],
          [{
            version: '1.0.0', appVersion: '1.0.0', annotations: {}
          }]
        )];

        wirePluginCR({ name: 'my-plugin', version: '2.0.0' }, all, wireCtx);

        expect(all[0].upgrade).toBeUndefined();
      });

      it('should compare chart versions rather than app versions', () => {
        const all: any[] = [chartWith(
          [
            {
              version: '0.4.11', appVersion: '4.1.1', annotations: {}
            },
            {
              version: '0.4.10', appVersion: '4.1.0', annotations: {}
            },
          ],
          [{
            version: '0.4.11', appVersion: '4.1.1', annotations: {}
          }]
        )];

        wirePluginCR({ name: 'my-plugin', version: '4.1.0' }, all, wireCtx);

        expect(all[0].upgrade).toBe('4.1.1 (0.4.11)');
      });

      it('should compare app versions when the installed version is missing from the repo index', () => {
        const all: any[] = [chartWith(
          [{
            version: '2.0.0', appVersion: '2.0.0', annotations: {}
          }],
          [{
            version: '2.0.0', appVersion: '2.0.0', annotations: {}
          }]
        )];

        wirePluginCR({ name: 'my-plugin', version: '1.0.0' }, all, wireCtx);

        expect(all[0].upgrade).toBe('2.0.0');
      });

      it('should not offer an upgrade when the installed version is the latest installable one', () => {
        const all: any[] = [chartWith(
          [{
            version: '2.0.0', appVersion: '2.0.0', annotations: {}
          }],
          [{
            version: '2.0.0', appVersion: '2.0.0', annotations: {}
          }]
        )];

        wirePluginCR({ name: 'my-plugin', version: '2.0.0' }, all, wireCtx);

        expect(all[0].upgrade).toBeUndefined();
      });
    });

    it('should push new item when no matching chart is found', () => {
      const apps = [{
        metadata: {
          name:      'orphan-plugin',
          namespace: UI_PLUGIN_NAMESPACE,
          labels:    { [CATALOG_ANNOTATIONS.CLUSTER_REPO_NAME]: 'removed-repo' }
        },
        spec: {
          chart: {
            metadata: {
              name:        'Orphan Plugin',
              description: 'Plugin from removed repo',
              icon:        'orphan-icon.svg',
              annotations: { [UI_PLUGIN_CHART_ANNOTATIONS.DISPLAY_NAME]: 'Orphan Display Name' }
            }
          }
        }
      }];

      wireCtx = makeCtx({ apps });

      const all: any[] = [];
      const pluginCR = {
        name:        'orphan-plugin',
        version:     '1.0.0',
        description: 'fallback desc',
        isDeveloper: false,
      };

      wirePluginCR(pluginCR, all, wireCtx);

      expect(all).toHaveLength(1);
      expect(all[0].name).toBe('orphan-plugin');
      expect(all[0].label).toBe('Orphan Display Name');
      expect(all[0].description).toBe('Plugin from removed repo');
      expect(all[0].icon).toBe('orphan-icon.svg');
      expect(all[0].installed).toBe(true);
      expect(all[0].uiplugin).toBe(pluginCR);
      expect(all[0].originalRepoNameDisplay).toBe('removed-repo');
    });

    it('should push new item with fallback values when app has no chart metadata', () => {
      wireCtx = makeCtx({ apps: [] });

      const all: any[] = [];
      const pluginCR = {
        name:        'no-app-plugin',
        version:     '1.0.0',
        description: 'CR description',
        isDeveloper: true,
      };

      wirePluginCR(pluginCR, all, wireCtx);

      expect(all).toHaveLength(1);
      expect(all[0].label).toBe('no-app-plugin');
      expect(all[0].description).toBe('CR description');
      expect(all[0].isDeveloper).toBe(true);
      expect(all[0].originalRepoNameDisplay).toBeNull();
    });

    it('should not match chart from a different repo', () => {
      const apps = [{
        metadata: {
          name:      'my-plugin',
          namespace: UI_PLUGIN_NAMESPACE,
          labels:    { [CATALOG_ANNOTATIONS.CLUSTER_REPO_NAME]: 'repo-a' }
        },
        spec: { chart: { metadata: { annotations: {} } } }
      }];

      wireCtx = makeCtx({ apps });

      const all: any[] = [{
        name:                'my-plugin',
        chart:               { repoName: 'repo-b' },
        installableVersions: [],
      }];

      const pluginCR = { name: 'my-plugin', version: '1.0.0' };

      wirePluginCR(pluginCR, all, wireCtx);

      expect(all).toHaveLength(2);
      expect(all[0].installed).toBeUndefined();
      expect(all[1].installed).toBe(true);
      expect(all[1].uiplugin).toBe(pluginCR);
    });

    it('should use install-time repo fallback when originalRepoName is undefined', () => {
      const apps = [{
        metadata: {
          name:      'my-plugin',
          namespace: UI_PLUGIN_NAMESPACE,
          labels:    {}
        },
        spec: { chart: { metadata: { annotations: {} } } }
      }];

      wireCtx = makeCtx({ apps });
      wireCtx.installedFromRepo = { 'my-plugin': 'rancher-charts' };

      const all: any[] = [{
        name:                'my-plugin',
        chart:               { repoName: 'rancher-charts' },
        installableVersions: [],
      }];

      const pluginCR = { name: 'my-plugin', version: '1.0.0' };

      wirePluginCR(pluginCR, all, wireCtx);

      expect(all).toHaveLength(1);
      expect(all[0].installed).toBe(true);
      expect(all[0].uiplugin).toBe(pluginCR);
      expect(all[0].installedVersion).toBe('1.0.0');
    });

    it('should preserve certification flags when using install-time repo fallback', () => {
      const apps = [{
        metadata: {
          name:      'my-plugin',
          namespace: UI_PLUGIN_NAMESPACE,
          labels:    {}
        },
        spec: { chart: { metadata: { annotations: {} } } }
      }];

      wireCtx = makeCtx({ apps });
      wireCtx.installedFromRepo = { 'my-plugin': 'rancher-charts' };

      const all: any[] = [{
        name:                'my-plugin',
        chart:               { repoName: 'rancher-charts' },
        certified:           true,
        primeOnly:           false,
        experimental:        false,
        installableVersions: [],
      }];

      const pluginCR = { name: 'my-plugin', version: '1.0.0' };

      wirePluginCR(pluginCR, all, wireCtx);

      expect(all).toHaveLength(1);
      expect(all[0].installed).toBe(true);
      expect(all[0].certified).toBe(true);
    });

    it('should not cross-match to wrong repo when using install-time repo fallback with multiple repos', () => {
      const apps = [{
        metadata: {
          name:      'my-plugin',
          namespace: UI_PLUGIN_NAMESPACE,
          labels:    {}
        },
        spec: { chart: { metadata: { annotations: {} } } }
      }];

      wireCtx = makeCtx({ apps });
      wireCtx.installedFromRepo = { 'my-plugin': 'repo-a' };

      const all: any[] = [
        {
          name:                'my-plugin',
          chart:               { repoName: 'repo-a' },
          installableVersions: [],
        },
        {
          name:                'my-plugin',
          chart:               { repoName: 'repo-b' },
          installableVersions: [],
        }
      ];

      const pluginCR = { name: 'my-plugin', version: '1.0.0' };

      wirePluginCR(pluginCR, all, wireCtx);

      expect(all).toHaveLength(2);
      expect(all[0].installed).toBe(true);
      expect(all[0].uiplugin).toBe(pluginCR);
      expect(all[1].installed).toBeUndefined();
    });

    it('should keep the version a bundle card already had when its release records no chart version', () => {
      wireCtx = makeCtx({ bundleMembership: { 'member-a': 'my-bundle' } });

      const all: any[] = [{
        name:                'my-bundle',
        versions:            [],
        installedVersion:    '1.0.0',
        installableVersions: [{
          version: '2.0.0', appVersion: '2.0.0', annotations: {}
        }],
      }];

      wirePluginCR({ name: 'member-a', version: '0.5.0' }, all, wireCtx);

      expect({ installedVersion: all[0].installedVersion, upgrade: all[0].upgrade }).toStrictEqual({ installedVersion: '1.0.0', upgrade: '2.0.0' });
    });
  });

  describe('mergePluginErrors', () => {
    it('should set installedError for string UI errors', () => {
      const ctx = makeCtx({ loadErrors: { 'my-plugin': 'plugins.error.load' } });
      const all = [{ name: 'my-plugin', id: 'repo/my-plugin' }];

      mergeErrors(all, ctx);

      expect(all[0]).toHaveProperty('installedError', 'plugins.error.load');
    });

    it('should translate string UI errors without escaping html', () => {
      const tMock = jest.fn(t);
      const ctx = makeCtx({ loadErrors: { 'my-plugin': 'plugins.error.developerPkg' }, t: tMock });
      const all = [{ name: 'my-plugin', id: 'repo/my-plugin' }];

      mergeErrors(all, ctx);

      // The third argument is the point: the message is rendered raw so its markup survives.
      // The middle one is immaterial - the translator spreads it, so no args and none are the same.
      expect(tMock).toHaveBeenCalledWith('plugins.error.developerPkg', undefined, true);
    });

    it('should set empty installedError for non-string UI errors', () => {
      const ctx = makeCtx({ loadErrors: { 'my-plugin': true } });
      const all = [{ name: 'my-plugin', id: 'repo/my-plugin' }];

      mergeErrors(all, ctx);

      expect(all[0]).toHaveProperty('installedError', '');
    });

    it('should set helmError from component errors', () => {
      const ctx = makeCtx({ helmErrors: { 'repo/my-plugin': 'helm failed' } });
      const all = [{ name: 'my-plugin', id: 'repo/my-plugin' }];

      mergeErrors(all, ctx);

      expect(all[0]).toHaveProperty('helmError', true);
    });

    it('should not modify plugins that have no matching errors', () => {
      const ctx = makeCtx({ loadErrors: { 'other-plugin': 'some error' }, helmErrors: { 'other-id': 'error' } });
      const all = [{ name: 'my-plugin', id: 'repo/my-plugin' }];

      mergeErrors(all, ctx);

      expect(all[0]).not.toHaveProperty('installedError');
      expect(all[0]).not.toHaveProperty('helmError');
    });

    it('should handle both UI errors and helm errors for different plugins', () => {
      const ctx = makeCtx({ loadErrors: { 'plugin-a': 'plugins.error.load' }, helmErrors: { 'repo/plugin-b': 'helm failure' } });
      const all = [
        { name: 'plugin-a', id: 'repo/plugin-a' },
        { name: 'plugin-b', id: 'repo/plugin-b' },
      ];

      mergeErrors(all, ctx);

      expect(all[0]).toHaveProperty('installedError', 'plugins.error.load');
      expect(all[0]).not.toHaveProperty('helmError');
      expect(all[1]).not.toHaveProperty('installedError');
      expect(all[1]).toHaveProperty('helmError', true);
    });
  });
});
