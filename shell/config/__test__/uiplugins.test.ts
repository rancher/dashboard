import {
  UI_PLUGIN_ANNOTATION,
  UI_PLUGIN_CHART_ANNOTATIONS,
  EXTENSIONS_INCOMPATIBILITY_TYPES,
  INFERRED_SHELL_VERSION_RANGE,
  SHELL_DECLARATION,
  isUIPlugin,
  uiPluginHasAnnotation,
  parseRancherVersion,
  requiredShellVersion,
  // shouldNotLoadPlugin, this is required per test so that we can reload the module with a
  // different UI_EXTENSIONS_API_VERSION in the environment
  isSupportedChartVersion,
  isChartVersionHigher
} from '@shell/config/uiplugins';

import * as VersionModule from '@shell/config/version';

// The Shell these tests run as. 217 is the first release line of the new scheme, so the range
// inferred for an extension published before the scheme existed applies to it.
const MOCK_API_VERSION = '217.0.0-alpha.0';
const IN_RANGE_SHELL = '>= 217.0.0 < 220.0.0';
const OUT_OF_RANGE_SHELL = '>= 220.0.0 < 223.0.0';

describe('uiPlugins Config methods', () => {
  describe('fx: isUIPlugin', () => {
    const pluginChart = { versions: [{ annotations: { [UI_PLUGIN_ANNOTATION.NAME]: UI_PLUGIN_ANNOTATION.VALUE } }, { annotations: {} }] };

    it('should return true if any version has the UI plugin annotation', () => {
      expect(isUIPlugin(pluginChart)).toBe(true);
    });
    it('should return false if chart is null/undefined', () => {
      expect(isUIPlugin(null)).toBe(false);
    });
  });

  describe('fx: uiPluginHasAnnotation', () => {
    const version1 = { annotations: { [UI_PLUGIN_ANNOTATION.NAME]: UI_PLUGIN_ANNOTATION.VALUE } };
    const chart = { versions: [version1] };

    it('should return true if it finds version with annotation and its corresponding value', () => {
      expect(uiPluginHasAnnotation(chart, UI_PLUGIN_ANNOTATION.NAME, UI_PLUGIN_ANNOTATION.VALUE)).toBe(true);
    });
    it('should return false if chart has no version with a given pair of annotation/value', () => {
      expect(uiPluginHasAnnotation(chart, 'bananas', UI_PLUGIN_ANNOTATION.VALUE)).toBe(false);
    });
  });

  describe('fx: parseRancherVersion', () => {
    it('should handle standard version strings', () => {
      expect(parseRancherVersion('v2.8.1')).toBe('2.8.1');
    });
    it('should apply .999 patch for RC versions', () => {
      expect(parseRancherVersion('v2.8.1-rc1')).toBe('2.8.999');
    });
    it('should apply .999 patch for "head" versions', () => {
      expect(parseRancherVersion('2.8.0-head')).toBe('2.8.999');
    });
  });

  describe('fx: requiredShellVersion', () => {
    const retired = (value: string) => ({ [UI_PLUGIN_CHART_ANNOTATIONS.EXTENSIONS_VERSION]: value });

    it('uses the declared Shell range when the extension has one', () => {
      const annotations = { [UI_PLUGIN_CHART_ANNOTATIONS.SHELL_VERSION]: OUT_OF_RANGE_SHELL };

      expect(requiredShellVersion(annotations)).toStrictEqual({ source: SHELL_DECLARATION.DECLARED, range: OUT_OF_RANGE_SHELL });
    });

    it('prefers the declared Shell range over the retired annotation', () => {
      const annotations = {
        [UI_PLUGIN_CHART_ANNOTATIONS.SHELL_VERSION]:      OUT_OF_RANGE_SHELL,
        [UI_PLUGIN_CHART_ANNOTATIONS.EXTENSIONS_VERSION]: '>= 3.0.0 < 4.0.0'
      };

      expect(requiredShellVersion(annotations)).toStrictEqual({ source: SHELL_DECLARATION.DECLARED, range: OUT_OF_RANGE_SHELL });
    });

    it.each([
      // what the catalogue declares today, and a wider range that still covers 3.x
      ['>= 3.0.0 < 4.0.0'],
      ['>= 1.0.0'],
      ['3.0.14'],
    ])('infers a range from a retired annotation claiming 3.x: %p', (value) => {
      expect(requiredShellVersion(retired(value))).toStrictEqual({ source: SHELL_DECLARATION.INFERRED, range: INFERRED_SHELL_VERSION_RANGE });
    });

    it.each([
      // Vue 2 era, the legacy-v2 line, and a Shell line that never existed. None of these ever
      // ran on a 3.x Shell, so there is nothing to infer from and the range is reported as-is
      ['< 3.0.0'],
      ['>= 2.0.0 < 3.0.0'],
      ['>= 4.0.0'],
    ])('reports a retired annotation that never claimed 3.x: %p', (value) => {
      expect(requiredShellVersion(retired(value))).toStrictEqual({ source: SHELL_DECLARATION.LEGACY, range: value });
    });

    it.each([
      ['not-a-range'],
      ['>= '],
      [''],
    ])('declares nothing for a retired range semver cannot parse: %p', (value) => {
      expect(requiredShellVersion(retired(value))).toStrictEqual({ source: SHELL_DECLARATION.NONE, range: undefined });
    });

    it.each([
      ['no annotations at all', {}],
      ['only unrelated annotations', { [UI_PLUGIN_CHART_ANNOTATIONS.KUBE_VERSION]: '>= 1.0.0' }],
      ['undefined annotations', undefined],
    ])('declares nothing with %s', (_label, annotations) => {
      expect(requiredShellVersion(annotations)).toStrictEqual({ source: SHELL_DECLARATION.NONE, range: undefined });
    });

    it('ignores an empty declared range and falls through', () => {
      const annotations = {
        [UI_PLUGIN_CHART_ANNOTATIONS.SHELL_VERSION]:      '',
        [UI_PLUGIN_CHART_ANNOTATIONS.EXTENSIONS_VERSION]: '>= 3.0.0 < 4.0.0'
      };

      expect(requiredShellVersion(annotations)).toStrictEqual({ source: SHELL_DECLARATION.INFERRED, range: INFERRED_SHELL_VERSION_RANGE });
    });
  });

  const PLUGIN_NAME = 'test-plugin';

  const basePluginResource = {
    name:     PLUGIN_NAME,
    version:  '1.0.0',
    endpoint: '/some/path',
    metadata: { [UI_PLUGIN_CHART_ANNOTATIONS.EXTENSIONS_VERSION]: '>=1.0.0' }
  };
  const compatibleEnv = {
    rancherVersion: '2.7.5',
    kubeVersion:    'v1.25.10',
  };

  describe('fx: shouldNotLoadPlugin', () => {
    beforeEach(() => {
      jest.resetModules();
      process.env.UI_EXTENSIONS_API_VERSION = MOCK_API_VERSION;
    });

    afterEach(() => {
      jest.restoreAllMocks();
    });

    it('should return false when compatible', () => {
      const { shouldNotLoadPlugin } = require('./../uiplugins');

      expect(shouldNotLoadPlugin(basePluginResource, compatibleEnv, [])).toBe(false);
    });

    it('should return false when the extension declares a Shell range that matches', () => {
      const { shouldNotLoadPlugin } = require('./../uiplugins');

      const compatibleShellPlugin = {
        ...basePluginResource,
        metadata: { [UI_PLUGIN_CHART_ANNOTATIONS.SHELL_VERSION]: IN_RANGE_SHELL }
      };

      expect(shouldNotLoadPlugin(compatibleShellPlugin, compatibleEnv, [])).toBe(false);
    });

    it('should return "plugins.error.shellVersion" if the declared Shell range does not match', () => {
      const { shouldNotLoadPlugin } = require('./../uiplugins');

      const incompatibleShellPlugin = {
        ...basePluginResource,
        metadata: { [UI_PLUGIN_CHART_ANNOTATIONS.SHELL_VERSION]: OUT_OF_RANGE_SHELL }
      };

      expect(shouldNotLoadPlugin(incompatibleShellPlugin, compatibleEnv, [])).toBe('plugins.error.shellVersion');
    });

    it('should return "plugins.error.shellVersionMissing" if the extension declares neither annotation', () => {
      const { shouldNotLoadPlugin } = require('./../uiplugins');

      const undeclaredPlugin = { ...basePluginResource, metadata: {} };

      expect(shouldNotLoadPlugin(undeclaredPlugin, compatibleEnv, [])).toBe('plugins.error.shellVersionMissing');
    });

    it('should ignore the value of the retired ui-extensions-version annotation', () => {
      const { shouldNotLoadPlugin } = require('./../uiplugins');

      // This is the regression guard for the retired gate. `>= 3.0.0 < 4.0.0` is what every
      // extension in the catalogue declares, and the running Shell is 217 — so if the old
      // comparison were ever restored this extension would be refused and the test would fail.
      const legacyPlugin = {
        ...basePluginResource,
        metadata: { [UI_PLUGIN_CHART_ANNOTATIONS.EXTENSIONS_VERSION]: '>= 3.0.0 < 4.0.0' }
      };

      expect(shouldNotLoadPlugin(legacyPlugin, compatibleEnv, [])).toBe(false);
    });

    it('should refuse an extension whose retired annotation never claimed a 3.x Shell', () => {
      const { shouldNotLoadPlugin } = require('./../uiplugins');

      // A Vue 2 era chart. Inferring on the annotation's presence alone would mark it
      // installable on 2.17-2.19 and let it fail at runtime. It is refused against the retired
      // annotation rather than as a missing one: the chart is not missing anything, and adding
      // `ui-shell-version` would not make it run.
      const vue2Plugin = {
        ...basePluginResource,
        metadata: { [UI_PLUGIN_CHART_ANNOTATIONS.EXTENSIONS_VERSION]: '< 3.0.0' }
      };

      expect(shouldNotLoadPlugin(vue2Plugin, compatibleEnv, [])).toBe('plugins.error.extensionsApiVersion');
    });

    it('should refuse an extension carrying no annotations as a missing declaration', () => {
      const { shouldNotLoadPlugin } = require('./../uiplugins');

      const barePlugin = { ...basePluginResource, metadata: {} };

      expect(shouldNotLoadPlugin(barePlugin, compatibleEnv, [])).toBe('plugins.error.shellVersionMissing');
    });

    it('should stop loading inferred extensions once the Shell moves past the inferred range', () => {
      process.env.UI_EXTENSIONS_API_VERSION = '220.0.0';
      jest.resetModules();

      const { shouldNotLoadPlugin } = require('./../uiplugins');

      expect(shouldNotLoadPlugin(basePluginResource, compatibleEnv, [])).toBe('plugins.error.shellVersion');
    });

    it('should return "plugins.error.primeOnly" if extension is Prime-only and Rancher is not Prime', () => {
      const { shouldNotLoadPlugin } = require('./../uiplugins');

      jest.spyOn(VersionModule, 'isRancherPrime').mockReturnValue(false);

      const incompatibleApiPlugin = {
        ...basePluginResource,
        metadata: {
          [UI_PLUGIN_CHART_ANNOTATIONS.EXTENSIONS_VERSION]: '>=1.0.0',
          [UI_PLUGIN_CHART_ANNOTATIONS.PRIME_ONLY]:         'true'
        }
      };

      expect(shouldNotLoadPlugin(incompatibleApiPlugin, compatibleEnv, [])).toBe('plugins.error.primeOnly');
    });

    it('should return "plugins.error.host" if HOST application value is incompatible', () => {
      const { shouldNotLoadPlugin } = require('./../uiplugins');

      const incompatibleApiPlugin = {
        ...basePluginResource,
        metadata: {
          [UI_PLUGIN_CHART_ANNOTATIONS.EXTENSIONS_VERSION]: '>=1.0.0',
          [UI_PLUGIN_CHART_ANNOTATIONS.EXTENSIONS_HOST]:    'rancher-dummy-host'
        }
      };

      expect(shouldNotLoadPlugin(incompatibleApiPlugin, compatibleEnv, [])).toBe('plugins.error.host');
    });

    it('should return false if HOST application value is rancher-manager', () => {
      const { shouldNotLoadPlugin } = require('./../uiplugins');

      const hostPlugin = {
        ...basePluginResource,
        metadata: {
          [UI_PLUGIN_CHART_ANNOTATIONS.EXTENSIONS_VERSION]: '>=1.0.0',
          [UI_PLUGIN_CHART_ANNOTATIONS.EXTENSIONS_HOST]:    'rancher-manager'
        }
      };

      expect(shouldNotLoadPlugin(hostPlugin, compatibleEnv, [])).toBe(false);
    });

    it('should return "plugins.error.kubeVersion" if incompatible', () => {
      const { shouldNotLoadPlugin } = require('./../uiplugins');

      const incompatibleApiPlugin = {
        ...basePluginResource,
        metadata: {
          [UI_PLUGIN_CHART_ANNOTATIONS.EXTENSIONS_VERSION]: '>=1.0.0',
          [UI_PLUGIN_CHART_ANNOTATIONS.KUBE_VERSION]:       '>= 2.0.0'
        }
      };

      expect(shouldNotLoadPlugin(incompatibleApiPlugin, compatibleEnv, [])).toBe('plugins.error.kubeVersion');
    });

    it('should return "plugins.error.version" if incompatible', () => {
      const { shouldNotLoadPlugin } = require('./../uiplugins');

      const incompatibleApiPlugin = {
        ...basePluginResource,
        metadata: {
          [UI_PLUGIN_CHART_ANNOTATIONS.EXTENSIONS_VERSION]: '>=1.0.0',
          [UI_PLUGIN_CHART_ANNOTATIONS.RANCHER_VERSION]:    '>= 3.0.0'
        }
      };

      expect(shouldNotLoadPlugin(incompatibleApiPlugin, compatibleEnv, [])).toBe('plugins.error.version');
    });

    it('should return "plugins.error.developerPkg" if a builtin extension with the same name was loaded first', () => {
      const { shouldNotLoadPlugin } = require('./../uiplugins');

      const incompatibleApiPlugin = {
        ...basePluginResource,
        metadata: { [UI_PLUGIN_CHART_ANNOTATIONS.EXTENSIONS_VERSION]: '>=1.0.0' }
      };

      expect(shouldNotLoadPlugin(incompatibleApiPlugin, compatibleEnv, [{ name: PLUGIN_NAME, builtin: true }])).toBe('plugins.error.developerPkg');
    });
  });

  describe('fx: isSupportedChartVersion', () => {
    beforeEach(() => {
      jest.resetModules();
      process.env.UI_EXTENSIONS_API_VERSION = MOCK_API_VERSION;
    });

    afterEach(() => {
      jest.restoreAllMocks();
    });

    const versionData = {
      rancherVersion: 'v2.7.5',
      kubeVersion:    'v1.25.10',
      version:        '1.0.0'
    };

    it('should return "isVersionCompatible" true when compatible', () => {
      const { isSupportedChartVersion } = require('./../uiplugins');

      const annotations = {
        [UI_PLUGIN_CHART_ANNOTATIONS.KUBE_VERSION]:       '>=1.0.0',
        [UI_PLUGIN_CHART_ANNOTATIONS.RANCHER_VERSION]:    '>=2.0.0',
        [UI_PLUGIN_CHART_ANNOTATIONS.EXTENSIONS_VERSION]: '>=2.0.0'
      };
      const data = { ...versionData, version: { annotations } };
      const result = isSupportedChartVersion(data, true);

      expect(result.isVersionCompatible).toBe(true);
      expect(result.versionIncompatibilityData).toStrictEqual({});
    });

    it('should return incompatibility object for kube version mismatch', () => {
      const annotations = { [UI_PLUGIN_CHART_ANNOTATIONS.KUBE_VERSION]: '>=2.0.0' };
      const data = { ...versionData, version: { annotations } };
      const result = isSupportedChartVersion(data, true);

      expect(result.isVersionCompatible).toBe(false);
      expect(result.versionIncompatibilityData.type).toBe(EXTENSIONS_INCOMPATIBILITY_TYPES.KUBE);
      expect(result.versionIncompatibilityData.required).toBe('>=2.0.0');
    });

    it('should return incompatibility object for Rancher version mismatch', () => {
      const annotations = { [UI_PLUGIN_CHART_ANNOTATIONS.RANCHER_VERSION]: '>=3.0.0' };
      const data = { ...versionData, version: { annotations } };
      const result = isSupportedChartVersion(data, true);

      expect(result.isVersionCompatible).toBe(false);
      expect(result.versionIncompatibilityData.type).toBe(EXTENSIONS_INCOMPATIBILITY_TYPES.UI);
      expect(result.versionIncompatibilityData.required).toBe('>=3.0.0');
    });

    it('should return incompatibility object for UI version mismatch', () => {
      const annotations = { [UI_PLUGIN_CHART_ANNOTATIONS.UI_VERSION]: '>=3.0.0' };
      const data = { ...versionData, version: { annotations } };
      const result = isSupportedChartVersion(data, true);

      expect(result.isVersionCompatible).toBe(false);
      expect(result.versionIncompatibilityData.type).toBe(EXTENSIONS_INCOMPATIBILITY_TYPES.UI);
      expect(result.versionIncompatibilityData.required).toBe('>=3.0.0');
    });

    it('should return incompatibility object when the chart declares no Shell range', () => {
      const annotations = {};
      const data = { ...versionData, version: { annotations } };
      const result = isSupportedChartVersion(data, true);

      expect(result.isVersionCompatible).toBe(false);
      expect(result.versionIncompatibilityData.type).toBe(EXTENSIONS_INCOMPATIBILITY_TYPES.SHELL_MISSING);
      expect(result.versionIncompatibilityData.required).toBeUndefined();
    });

    it('should return incompatibility object for Shell version mismatch', () => {
      const { isSupportedChartVersion } = require('./../uiplugins');

      const annotations = { [UI_PLUGIN_CHART_ANNOTATIONS.SHELL_VERSION]: OUT_OF_RANGE_SHELL };
      const data = { ...versionData, version: { annotations } };
      const result = isSupportedChartVersion(data, true);

      expect(result.isVersionCompatible).toBe(false);
      expect(result.versionIncompatibilityData.type).toBe(EXTENSIONS_INCOMPATIBILITY_TYPES.SHELL);
      expect(result.versionIncompatibilityData.required).toBe(OUT_OF_RANGE_SHELL);
    });

    it('should stay compatible for a chart carrying only the retired annotation', () => {
      const { isSupportedChartVersion } = require('./../uiplugins');

      const annotations = { [UI_PLUGIN_CHART_ANNOTATIONS.EXTENSIONS_VERSION]: '>= 3.0.0 < 4.0.0' };
      const data = { ...versionData, version: { annotations } };
      const result = isSupportedChartVersion(data, true);

      expect(result.isVersionCompatible).toBe(true);
      expect(result.versionIncompatibilityData).toStrictEqual({});
    });

    it.each([
      // Reporting these as a missing `ui-shell-version` would send the author to add an
      // annotation that cannot help. The range each declares is what tells them why.
      //
      // `>= 4.0.0` is the one that catches a lazy implementation: semver reads the running 217
      // as satisfying it, so anything that compares the numbers lets it through to the
      // missing-annotation message, and the catalogue stops agreeing with the load path.
      ['< 3.0.0'],
      ['>= 2.0.0 < 3.0.0'],
      ['>= 4.0.0'],
    ])('should name the retired range %p for a chart that never claimed a 3.x Shell', (retired) => {
      const { isSupportedChartVersion } = require('./../uiplugins');

      const annotations = { [UI_PLUGIN_CHART_ANNOTATIONS.EXTENSIONS_VERSION]: retired };
      const data = { ...versionData, version: { annotations } };
      const result = isSupportedChartVersion(data, true);

      expect(result.isVersionCompatible).toBe(false);
      expect(result.versionIncompatibilityData.type).toBe(EXTENSIONS_INCOMPATIBILITY_TYPES.EXTENSIONS_API);
      expect(result.versionIncompatibilityData.required).toBe(retired);
    });

    it.each([
      ['< 3.0.0'],
      ['>= 2.0.0 < 3.0.0'],
      ['>= 4.0.0'],
    ])('should give the catalogue and the load path the same answer for %p', (retired) => {
      const { isSupportedChartVersion, shouldNotLoadPlugin } = require('./../uiplugins');

      const annotations = { [UI_PLUGIN_CHART_ANNOTATIONS.EXTENSIONS_VERSION]: retired };
      const catalogue = isSupportedChartVersion({ ...versionData, version: { annotations } }, true);
      const load = shouldNotLoadPlugin({
        name: 'test-plugin', version: '1.0.0', endpoint: '/some/path', metadata: annotations
      }, { rancherVersion: '2.7.5', kubeVersion: 'v1.25.10' }, []);

      expect(catalogue.versionIncompatibilityData.type).toBe(EXTENSIONS_INCOMPATIBILITY_TYPES.EXTENSIONS_API);
      expect(load).toBe('plugins.error.extensionsApiVersion');
    });

    it('should return incompatibility object for HOST_APP mismatch', () => {
      const { isSupportedChartVersion } = require('./../uiplugins');

      const annotations = { [UI_PLUGIN_CHART_ANNOTATIONS.EXTENSIONS_VERSION]: '>=1.0.0 < 5.0.0', [UI_PLUGIN_CHART_ANNOTATIONS.EXTENSIONS_HOST]: 'rancher-dummy-host' };
      const data = { ...versionData, version: { annotations } };
      const result = isSupportedChartVersion(data, true);

      expect(result.isVersionCompatible).toBe(false);
      expect(result.versionIncompatibilityData.type).toBe(EXTENSIONS_INCOMPATIBILITY_TYPES.HOST);
      expect(result.versionIncompatibilityData.required).toBe('rancher-dummy-host');
    });

    it('should return "isVersionCompatible" true when HOST_APP is rancher-manager', () => {
      const { isSupportedChartVersion } = require('./../uiplugins');

      const annotations = { [UI_PLUGIN_CHART_ANNOTATIONS.EXTENSIONS_VERSION]: '>=1.0.0 < 5.0.0', [UI_PLUGIN_CHART_ANNOTATIONS.EXTENSIONS_HOST]: 'rancher-manager' };
      const data = { ...versionData, version: { annotations } };
      const result = isSupportedChartVersion(data, true);

      expect(result.isVersionCompatible).toBe(true);
      expect(result.versionIncompatibilityData).toStrictEqual({});
    });

    it('should return incompatibility object for Prime only extension running in non-prime env', () => {
      const { isSupportedChartVersion } = require('./../uiplugins');

      jest.spyOn(VersionModule, 'isRancherPrime').mockReturnValue(false);

      const annotations = { [UI_PLUGIN_CHART_ANNOTATIONS.EXTENSIONS_VERSION]: '>=1.0.0 < 5.0.0', [UI_PLUGIN_CHART_ANNOTATIONS.PRIME_ONLY]: 'true' };
      const data = { ...versionData, version: { annotations } };
      const result = isSupportedChartVersion(data, true);

      expect(result.isVersionCompatible).toBe(false);
      expect(result.versionIncompatibilityData.type).toBe(EXTENSIONS_INCOMPATIBILITY_TYPES.PRIME_ONLY);
      expect(result.versionIncompatibilityData.required).toBe(true);
    });
  });

  describe('fx: isChartVersionHigher', () => {
    // Tests now rely on the actual semver.gt implementation
    it('should return true when version A is higher', () => {
      expect(isChartVersionHigher('2.1.0', '2.0.0')).toBe(true);
    });
    it('should return false when version A is lower or equal', () => {
      expect(isChartVersionHigher('2.0.0', '2.1.0')).toBe(false);
      expect(isChartVersionHigher('2.0.0', '2.0.0')).toBe(false);
    });
  });
});
