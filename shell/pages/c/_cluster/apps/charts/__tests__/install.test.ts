
import { mount } from '@vue/test-utils';
import jsyaml from 'js-yaml';
import Install from '@shell/pages/c/_cluster/apps/charts/install.vue';
import FailWhale from '@shell/components/FailWhale.vue';
import ChartInfoDrawer from '@shell/pages/c/_cluster/apps/charts/ChartInfoDrawer.vue';
import { CATALOG as CATALOG_ANNOTATIONS } from '@shell/config/labels-annotations';
import { diff } from '@shell/utils/object';
import { mergeOverrides } from '@shell/utils/chart-values';
import { APP_UPGRADE_STATUS } from '@shell/store/catalog';

const defaultStubs = {
  Loading:             true,
  Wizard:              true,
  Banner:              true,
  Checkbox:            true,
  LabeledInput:        true,
  LabeledSelect:       true,
  NameNsDescription:   true,
  Tabbed:              true,
  Questions:           true,
  YamlEditor:          true,
  ResourceCancelModal: true,
  UnitInput:           true,
  TypeDescription:     true,
  LazyImage:           true,
  ChartReadme:         true,
  ButtonGroup:         true,
  PrivateRegistry:     true,
  FailWhale:           true,
};

const defaultGetters = {
  'catalog/inStore':         'cluster',
  'catalog/repo':            () => ({ metadata: { name: 'test-repo' } }),
  'features/get':            () => false,
  defaultNamespace:          'default',
  'i18n/withFallback':       (key: string) => key,
  'type-map/hasCustomChart': () => false,
  'cluster/all':             () => [],
  'cluster/byId':            () => null,
  'cluster/canList':         () => true,
  'management/all':          () => [],
  'prefs/get':               () => {},
  'catalog/charts':          [],
  'wm/byId':                 () => null,
  'i18n/t':                  (key: string) => key,
};

const mountInstall = (options: {
  data?: () => Record<string, any>;
  getters?: Record<string, any>;
  mocks?: Record<string, any>;
  stubs?: Record<string, any>;
} = {}) => {
  const mockStore = {
    dispatch: jest.fn((action) => {
      if (action === 'cluster/create') {
        return Promise.resolve({ metadata: { namespace: '', name: '' } });
      }

      return Promise.resolve();
    }),
    getters: {
      ...defaultGetters,
      ...options.getters
    }
  };

  return mount(Install, {
    global: {
      mocks: {
        $store:      mockStore,
        $route:      { query: {} },
        $fetchState: { pending: false },
        t:           (key: string) => key,
        ...options.mocks
      },
      stubs: { ...defaultStubs, ...options.stubs }
    },
    data: options.data
  });
};

describe('page: Install', () => {
  it('should use version annotations for target namespace and name', async() => {
    const wrapper = mountInstall({
      data: () => ({
        version: {
          annotations: {
            [CATALOG_ANNOTATIONS.NAMESPACE]:    'custom-ns',
            [CATALOG_ANNOTATIONS.RELEASE_NAME]: 'custom-name',
          }
        },
        chart: {
          targetNamespace: 'wrong-ns',
          targetName:      'wrong-name',
          versions:        []
        },
        query:       { versionName: '1.0.0' },
        chartValues: { global: { imagePullSecrets: [] } },
        repo:        { spec: { clientSecret: { name: 'test-secret' } } }
      })
    });

    // Mock methods from mixins
    jest.spyOn((wrapper.vm as any), 'fetchChart').mockImplementation().mockResolvedValue(undefined);
    jest.spyOn((wrapper.vm as any), 'fetchAutoInstallInfo').mockImplementation().mockResolvedValue(undefined);
    jest.spyOn((wrapper.vm as any), 'getClusterRegistry').mockImplementation().mockResolvedValue(undefined);
    jest.spyOn((wrapper.vm as any), 'getGlobalRegistry').mockImplementation().mockResolvedValue(undefined);
    jest.spyOn((wrapper.vm as any), 'loadValuesComponent').mockImplementation().mockResolvedValue(undefined);
    jest.spyOn((wrapper.vm as any), 'updateStepOneReady').mockImplementation();

    // Trigger fetch
    await Install.fetch.call(wrapper.vm);

    expect(wrapper.vm.forceNamespace).toBe('custom-ns');
    expect(wrapper.vm.value.metadata.name).toBe('custom-name');
  });

  describe('when the user cannot list apps', () => {
    it('should show the error instead of the install form', () => {
      const wrapper = mountInstall({ getters: { 'cluster/canList': () => false } });
      const failWhale = wrapper.findComponent(FailWhale);

      expect(failWhale.exists()).toBe(true);
      expect(failWhale.props('error')).toStrictEqual(new Error('catalog.charts.cannotListApps'));
      expect(wrapper.find('.install-steps').exists()).toBe(false);
    });

    it('should not fetch the chart', async() => {
      const wrapper = mountInstall({ getters: { 'cluster/canList': () => false } });
      const fetchChart = jest.spyOn((wrapper.vm as any), 'fetchChart').mockImplementation().mockResolvedValue(undefined);
      const fetchAutoInstallInfo = jest.spyOn((wrapper.vm as any), 'fetchAutoInstallInfo').mockImplementation().mockResolvedValue(undefined);

      await Install.fetch.call(wrapper.vm);

      expect(fetchChart).not.toHaveBeenCalledWith();
      expect(fetchAutoInstallInfo).not.toHaveBeenCalledWith();
    });
  });

  describe('cancel()', () => {
    it('should route to appLocation if chart is not defined and specific query flags are absent', () => {
      const mockReplace = jest.fn();
      const expectedLocation = { name: 'app-location' };

      const wrapper = mountInstall({
        data: () => ({
          existing: false,
          chart:    null,
        }),
        mocks: { $router: { replace: mockReplace } }
      });

      jest.spyOn((wrapper.vm as any), 'appLocation').mockReturnValue(expectedLocation);

      (wrapper.vm as any).cancel();

      expect(mockReplace).toHaveBeenCalledWith(expectedLocation);
    });
  });

  describe('showSelectVersionOrChart', () => {
    const chart = { versions: [] };
    const managedApp = { upgradeAvailable: APP_UPGRADE_STATUS.NOT_APPLICABLE };
    const regularApp = { upgradeAvailable: APP_UPGRADE_STATUS.NO_UPGRADE };

    it.each([
      ['a regular app whose chart is found', regularApp, chart, true],
      ['a regular app whose chart is missing', regularApp, null, true],
      ['a managed app whose chart is found', managedApp, chart, true],
      ['a managed app whose chart is missing', managedApp, null, false],
    ])('should handle %s', (_, existing, chartValue, expected) => {
      const wrapper = mountInstall({ data: () => ({ existing, chart: chartValue }) });

      expect(!!wrapper.vm.showSelectVersionOrChart).toStrictEqual(expected);
    });
  });

  describe('fetch() when the chart is missing', () => {
    it('should disable the next button of the first step', async() => {
      const wrapper = mountInstall({
        data: () => ({
          existing: {
            metadata:         { namespace: 'app-ns', name: 'app-name' },
            spec:             { name: 'app-name' },
            upgradeAvailable: APP_UPGRADE_STATUS.NOT_APPLICABLE
          },
          chart: null,
        })
      });

      jest.spyOn((wrapper.vm as any), 'fetchChart').mockImplementation().mockResolvedValue(undefined);
      jest.spyOn((wrapper.vm as any), 'fetchAutoInstallInfo').mockImplementation().mockResolvedValue(undefined);

      await Install.fetch.call(wrapper.vm);

      expect(wrapper.vm.stepBasic.ready).toStrictEqual(false);
    });
  });

  describe('showRegistryPullSecrets', () => {
    it('should return true when repo has defaultImagePullSecrets', () => {
      const wrapper = mountInstall({ data: () => ({ repo: { spec: { defaultImagePullSecrets: [{ name: 'my-secret' }] } } }) });

      expect(wrapper.vm.showRegistryPullSecrets).toBe(true);
    });

    it('should return false when repo has no defaultImagePullSecrets', () => {
      const wrapper = mountInstall({ data: () => ({ repo: { spec: {} } }) });

      expect(wrapper.vm.showRegistryPullSecrets).toBe(false);
    });

    it('should return false when defaultImagePullSecrets is empty', () => {
      const wrapper = mountInstall({ data: () => ({ repo: { spec: { defaultImagePullSecrets: [] } } }) });

      expect(wrapper.vm.showRegistryPullSecrets).toBe(false);
    });
  });

  describe('repoDefaultPullSecretNames', () => {
    it('should map defaultImagePullSecrets to names', () => {
      const wrapper = mountInstall({
        data: () => ({
          repo: {
            spec: {
              defaultImagePullSecrets: [
                { name: 'secret-a' },
                { name: 'secret-b' }
              ]
            }
          }
        })
      });

      expect(wrapper.vm.repoDefaultPullSecretNames).toStrictEqual(['secret-a', 'secret-b']);
    });

    it('should filter out entries without a name', () => {
      const wrapper = mountInstall({
        data: () => ({
          repo: {
            spec: {
              defaultImagePullSecrets: [
                { name: 'valid' },
                { name: '' },
                {}
              ]
            }
          }
        })
      });

      expect(wrapper.vm.repoDefaultPullSecretNames).toStrictEqual(['valid']);
    });

    it('should return empty array when no defaultImagePullSecrets', () => {
      const wrapper = mountInstall({ data: () => ({ repo: { spec: {} } }) });

      expect(wrapper.vm.repoDefaultPullSecretNames).toStrictEqual([]);
    });
  });

  describe('existingValuesPullSecrets', () => {
    it('should return empty array on fresh install', () => {
      const wrapper = mountInstall({
        data: () => ({
          existing:    false,
          chartValues: { global: { imagePullSecrets: ['secret-1', 'secret-2'] } }
        })
      });

      expect(wrapper.vm.existingValuesPullSecrets).toStrictEqual([]);
    });

    it('should return imagePullSecrets from chart values on upgrade', () => {
      const wrapper = mountInstall({
        data: () => ({
          existing:    { metadata: { name: 'existing-release' } },
          chartValues: { global: { imagePullSecrets: ['secret-1', 'secret-2'] } }
        })
      });

      expect(wrapper.vm.existingValuesPullSecrets).toStrictEqual(['secret-1', 'secret-2']);
    });

    it('should filter out falsy entries', () => {
      const wrapper = mountInstall({
        data: () => ({
          existing:    { metadata: { name: 'existing-release' } },
          chartValues: { global: { imagePullSecrets: ['secret-1', null, '', 'secret-2'] } }
        })
      });

      expect(wrapper.vm.existingValuesPullSecrets).toStrictEqual(['secret-1', 'secret-2']);
    });

    it('should return empty array when imagePullSecrets is not an array', () => {
      const wrapper = mountInstall({
        data: () => ({
          existing:    { metadata: { name: 'existing-release' } },
          chartValues: { global: { imagePullSecrets: 'not-an-array' } }
        })
      });

      expect(wrapper.vm.existingValuesPullSecrets).toStrictEqual([]);
    });

    it('should return empty array when global has no imagePullSecrets', () => {
      const wrapper = mountInstall({
        data: () => ({
          existing:    { metadata: { name: 'existing-release' } },
          chartValues: { global: {} }
        })
      });

      expect(wrapper.vm.existingValuesPullSecrets).toStrictEqual([]);
    });
  });

  describe('addGlobalValuesTo', () => {
    it('should set imagePullSecrets when registryPullSecret is selected', () => {
      const wrapper = mountInstall({
        data: () => ({
          repo:                  { spec: { defaultImagePullSecrets: [{ name: 'default-secret' }] } },
          registryPullSecret:    'my-selected-secret',
          customRegistrySetting: null,
          currentCluster:        null,
          serverUrlSetting:      { value: '' },
        })
      });

      const values = { global: {} };

      wrapper.vm.addGlobalValuesTo(values);

      expect(values.global.imagePullSecrets).toStrictEqual(['my-selected-secret']);
    });

    it('should delete imagePullSecrets when showRegistryPullSecrets is true but no pullSecret selected', () => {
      const wrapper = mountInstall({
        data: () => ({
          repo:                  { spec: { defaultImagePullSecrets: [{ name: 'default-secret' }] } },
          registryPullSecret:    null,
          customRegistrySetting: null,
          currentCluster:        null,
          serverUrlSetting:      { value: '' },
        })
      });

      const values = { global: { imagePullSecrets: ['old-secret'] } };

      wrapper.vm.addGlobalValuesTo(values);

      expect(values.global.imagePullSecrets).toBeUndefined();
    });

    it('should not modify imagePullSecrets when showRegistryPullSecrets is false', () => {
      const wrapper = mountInstall({
        data: () => ({
          repo:                  { spec: {} },
          registryPullSecret:    null,
          customRegistrySetting: null,
          currentCluster:        null,
          serverUrlSetting:      { value: '' },
        })
      });

      const values = { global: { imagePullSecrets: ['existing-secret'] } };

      wrapper.vm.addGlobalValuesTo(values);

      expect(values.global.imagePullSecrets).toStrictEqual(['existing-secret']);
    });
  });

  describe('YAML values editor (overrides only)', () => {
    const versionInfoValues = {
      image: {
        repository: 'my/repo', tag: '1.0.0', pullPolicy: 'IfNotPresent'
      },
      service: {
        port: 80, targetPort: 8086, type: 'ClusterIP'
      },
      persistence: { enabled: true, size: '8Gi' },
    };

    const mountWithYaml = (valuesYaml: string) => mountInstall({
      data: () => ({
        repo:             { spec: {} },
        currentCluster:   null,
        serverUrlSetting: { value: '' },
        versionInfo:      { values: versionInfoValues },
        chartValues:      {},
        valuesYaml,
      })
    });

    it('applyYamlToValues merges the edited overrides onto the chart defaults', () => {
      const wrapper = mountWithYaml('image:\n  pullSecrets:\n    - application-collection\n');

      wrapper.vm.applyYamlToValues();

      expect(wrapper.vm.chartValues).toStrictEqual({
        image: {
          repository: 'my/repo', tag: '1.0.0', pullPolicy: 'IfNotPresent', pullSecrets: ['application-collection']
        },
        service: {
          port: 80, targetPort: 8086, type: 'ClusterIP'
        },
        persistence: { enabled: true, size: '8Gi' },
      });
    });

    it('sends only the overrides with no null values for keys absent from the editor', () => {
      const wrapper = mountWithYaml('image:\n  pullSecrets:\n    - application-collection\n');

      wrapper.vm.applyYamlToValues();

      const sent = diff(versionInfoValues, wrapper.vm.chartValues);

      expect(sent).toStrictEqual({ image: { pullSecrets: ['application-collection'] } });
      // regression guard: removed keys must not be nulled out (the InfluxDB service.port: 0 bug)
      expect(JSON.stringify(sent)).not.toContain('null');
    });

    it('feeds the chart defaults to the overrides editor so it can compute the final values preview', async() => {
      const YamlOverridesEditorStub = { template: '<div/>', props: ['defaults'] };
      const wrapper = mountInstall({
        data: () => ({
          value:            { metadata: { name: '', namespace: '' } },
          chart:            {},
          repo:             { spec: {} },
          currentCluster:   null,
          serverUrlSetting: { value: '' },
          versionInfo:      { values: versionInfoValues },
          chartValues:      {},
          valuesYaml:       'image:\n  pullSecrets:\n    - application-collection\n',
        }),
        stubs: {
          Wizard:              { template: '<div><slot name="helmValues"/></div>' },
          YamlOverridesEditor: YamlOverridesEditorStub,
        },
      });

      wrapper.vm.formYamlOption = 'YAML';
      await wrapper.vm.$nextTick();

      // The preview (defaults merged with overrides) is now computed inside
      // YamlOverridesEditor's smart mode - install.vue just supplies the defaults.
      expect(wrapper.findComponent(YamlOverridesEditorStub).props('defaults')).toStrictEqual(versionInfoValues);
    });

    it('preserves an explicit null the user deliberately sets in their overrides', () => {
      const wrapper = mountWithYaml('service:\n  type: null\n');

      wrapper.vm.applyYamlToValues();

      const sent = diff(versionInfoValues, wrapper.vm.chartValues);

      expect(sent).toStrictEqual({ service: { type: null } });
    });

    it('applyYamlToValues returns an error and keeps the values when the YAML is invalid', () => {
      const wrapper = mountWithYaml('service:\n  port: 9090\n bad: : :\n');

      const { errors } = wrapper.vm.applyYamlToValues();

      expect(errors.map((e: { reason: string }) => e.reason)).toStrictEqual(['bad indentation of a mapping entry']);
      expect(wrapper.vm.chartValues).toStrictEqual({});
    });

    it('switching from the form to Edit YAML fills the overrides with only what the form changed', async() => {
      const wrapper = mountInstall({
        data: () => ({
          repo:             { spec: {} },
          currentCluster:   null,
          serverUrlSetting: { value: '' },
          versionInfo:      { values: versionInfoValues },
          // The form changed service.port and a question added a key the chart doesn't have
          chartValues:      {
            ...versionInfoValues,
            service:         { ...versionInfoValues.service, port: 9090 },
            questionDefault: 'from-question',
          },
          valuesYaml:     '',
          formYamlOption: 'FORM',
        })
      });

      wrapper.vm.formYamlOption = 'YAML';
      await wrapper.vm.$nextTick();

      expect(jsyaml.load(wrapper.vm.valuesYaml)).toStrictEqual({ service: { port: 9090 }, questionDefault: 'from-question' });
    });

    it('Compare Changes toggles the diff view without rewriting the overrides-only editor', async() => {
      const wrapper = mountWithYaml('image:\n  pullSecrets:\n    - application-collection\n');
      const overrides = wrapper.vm.valuesYaml;

      // switching in from the YAML view enables the diff and keeps overrides-only content
      wrapper.vm.formYamlOption = 'DIFF';
      await wrapper.vm.$nextTick();

      expect(wrapper.vm.showDiff).toBe(true);
      expect(wrapper.vm.valuesYaml).toBe(overrides);

      // switching back to the YAML editor disables the diff view
      wrapper.vm.formYamlOption = 'YAML';
      await wrapper.vm.$nextTick();

      expect(wrapper.vm.showDiff).toBe(false);
      expect(wrapper.vm.valuesYaml).toBe(overrides);
    });

    it('Compare Changes diffs the full values document so both the old and new values show (as on master)', async() => {
      // Render the wizard's helmValues slot so the diff editor is in the tree.
      // Stub YamlOverridesEditor to a no-op so switching to DIFF (which pushes the
      // overrides via its ref) doesn't error on the stubbed inner editors.
      const wrapper = mountInstall({
        data: () => ({
          value:            { metadata: { name: '', namespace: '' } },
          chart:            {},
          repo:             { spec: {} },
          currentCluster:   null,
          serverUrlSetting: { value: '' },
          versionInfo:      { values: versionInfoValues },
          chartValues:      {},
          valuesYaml:       '',
        }),
        stubs: {
          Wizard:              { template: '<div><slot name="helmValues"/></div>' },
          YamlOverridesEditor: { template: '<div/>' },
        },
      });

      // fresh install (no saved overrides) that changes an existing default value
      wrapper.setData({ originalYamlValues: '' });
      wrapper.setData({ valuesYaml: 'service:\n  port: 9090\n' });
      wrapper.vm.formYamlOption = 'DIFF';
      await wrapper.vm.$nextTick();

      const diffEditor = wrapper.findComponent({ ref: 'diffEditor' });

      // the diff compares the full original document (chart defaults) against the
      // full merged document, so both old and new values show with context
      expect(diffEditor.props('value')).toBe(mergeOverrides(versionInfoValues, 'service:\n  port: 9090\n'));
      expect(diffEditor.props('initialYamlValues')).toBe(mergeOverrides(versionInfoValues, ''));

      const oldSide = jsyaml.load(diffEditor.props('initialYamlValues')) as any;
      const newSide = jsyaml.load(diffEditor.props('value')) as any;

      expect(oldSide.service.port).toBe(80);
      expect(newSide.service.port).toBe(9090);
      // untouched keys are present on both sides so the diff has context
      expect(oldSide.persistence).toStrictEqual({ enabled: true, size: '8Gi' });
      expect(newSide.persistence).toStrictEqual({ enabled: true, size: '8Gi' });
    });

    it('diffs against the previously-saved overrides when editing an existing release', async() => {
      const wrapper = mountInstall({
        data: () => ({
          value:            { metadata: { name: '', namespace: '' } },
          chart:            {},
          repo:             { spec: {} },
          currentCluster:   null,
          serverUrlSetting: { value: '' },
          versionInfo:      { values: versionInfoValues },
          chartValues:      {},
          valuesYaml:       '',
        }),
        stubs: {
          Wizard:              { template: '<div><slot name="helmValues"/></div>' },
          YamlOverridesEditor: { template: '<div/>' },
        },
      });

      // an existing release already overrides service.port; the user now bumps it
      wrapper.setData({ originalYamlValues: 'service:\n  port: 8080\n' });
      wrapper.setData({ valuesYaml: 'service:\n  port: 9090\n' });
      wrapper.vm.formYamlOption = 'DIFF';
      await wrapper.vm.$nextTick();

      const diffEditor = wrapper.findComponent({ ref: 'diffEditor' });

      // baseline is defaults + saved overrides, not the bare defaults
      expect(diffEditor.props('initialYamlValues')).toBe(mergeOverrides(versionInfoValues, 'service:\n  port: 8080\n'));
      expect((jsyaml.load(diffEditor.props('initialYamlValues')) as any).service.port).toBe(8080);
      expect((jsyaml.load(diffEditor.props('value')) as any).service.port).toBe(9090);
    });

    it('shows the full old+new diff with the raw mid-edit lines kept, as on master', async() => {
      // The document as a whole doesn't parse (the last line is incomplete), but
      // the valid overrides above it still merge (keeping sibling context) and the
      // raw line the user is typing is kept in the document rather than dropped.
      const wrapper = mountInstall({
        data: () => ({
          value:            { metadata: { name: '', namespace: '' } },
          chart:            {},
          repo:             { spec: {} },
          currentCluster:   null,
          serverUrlSetting: { value: '' },
          versionInfo:      { values: versionInfoValues },
          chartValues:      {},
          valuesYaml:       '',
        }),
        stubs: {
          Wizard:              { template: '<div><slot name="helmValues"/></div>' },
          YamlOverridesEditor: { template: '<div/>' },
        },
      });

      // fresh install; a valid `service.port` override with an incomplete last line
      wrapper.setData({ originalYamlValues: '' });
      wrapper.setData({ valuesYaml: 'service:\n  port: 9090\nimagePullSecre' });
      wrapper.vm.formYamlOption = 'DIFF';
      await wrapper.vm.$nextTick();

      const diffEditor = wrapper.findComponent({ ref: 'diffEditor' });
      const newSide = diffEditor.props('value');

      // baseline is the full original document, so old values show with context
      const oldSide = jsyaml.load(diffEditor.props('initialYamlValues')) as any;

      expect(oldSide.service.port).toBe(80);
      expect(oldSide.persistence).toStrictEqual({ enabled: true, size: '8Gi' });

      // the new side merges the valid override (keeping untouched siblings) and
      // keeps the raw mid-edit line the user typed, rather than hiding it
      expect(newSide).toContain('port: 9090');
      expect(newSide).toContain('targetPort: 8086');
      expect(newSide.endsWith('imagePullSecre\n')).toBe(true);
    });

    it('keeps the raw overrides in the full document when nothing parses', async() => {
      // Even when no part of the overrides parses to a mapping, the diff keeps the
      // full defaults for context and shows the raw text - never an empty state.
      const wrapper = mountInstall({
        data: () => ({
          value:            { metadata: { name: '', namespace: '' } },
          chart:            {},
          repo:             { spec: {} },
          currentCluster:   null,
          serverUrlSetting: { value: '' },
          versionInfo:      { values: versionInfoValues },
          chartValues:      {},
          valuesYaml:       '',
        }),
        stubs: {
          Wizard:              { template: '<div><slot name="helmValues"/></div>' },
          YamlOverridesEditor: { template: '<div/>' },
        },
      });

      // fresh install; the overrides are a bare scalar that can never merge
      wrapper.setData({ originalYamlValues: '' });
      wrapper.setData({ valuesYaml: 'broken' });
      wrapper.vm.formYamlOption = 'DIFF';
      await wrapper.vm.$nextTick();

      const diffEditor = wrapper.findComponent({ ref: 'diffEditor' });

      // baseline is the full original document; the new side is that document with
      // the raw line the user typed appended (no empty "no changes" state)
      expect((jsyaml.load(diffEditor.props('initialYamlValues')) as any).service.port).toBe(80);
      expect(diffEditor.props('value')).toContain('port: 80');
      expect(diffEditor.props('value').endsWith('broken\n')).toBe(true);
    });

    it('disables Compare Changes once an override is typed then removed', () => {
      const wrapper = mountWithYaml('');
      const diffOption = () => wrapper.vm.formYamlOptions.find((o: { value: string }) => o.value === 'DIFF');

      // No overrides yet - nothing to compare
      expect(diffOption()?.disabled).toBe(true);

      // Typing an override enables the diff
      wrapper.setData({ valuesYaml: 'e2eTestOverride: hello\n' });
      expect(diffOption()?.disabled).toBe(false);

      // Removing it leaves a residual newline, but there is no real change so it is disabled again
      wrapper.setData({ valuesYaml: '\n' });
      expect(diffOption()?.disabled).toBe(true);
    });

    describe('charts with the Rancher registry values', () => {
      const registryValues = () => ({
        global: {
          systemDefaultRegistry: '',
          cattle:                { systemDefaultRegistry: '', psp: { enabled: false } },
        },
        replicas: 1,
      });

      const mountWithRegistry = (data: Record<string, any> = {}) => mountInstall({
        data: () => ({
          value:            { metadata: { namespace: 'default', name: 'test' } },
          chart:            { chartName: 'test-chart', versions: [] },
          version:          { version: '1.0.0', annotations: {} },
          query:            { versionName: '1.0.0' },
          repo:             { spec: {}, metadata: { name: 'test-repo' } },
          currentCluster:   null,
          serverUrlSetting: { value: '' },
          versionInfo:      { values: registryValues() },
          chartValues:      {},
          ...data,
        })
      });

      const fetchWithRegistry = async(existing: Record<string, any> | null) => {
        const wrapper = mountWithRegistry({ existing });

        jest.spyOn(wrapper.vm as any, 'fetchChart').mockResolvedValue(undefined);
        jest.spyOn(wrapper.vm as any, 'fetchAutoInstallInfo').mockResolvedValue(undefined);
        jest.spyOn(wrapper.vm as any, 'getClusterRegistry').mockResolvedValue(undefined);
        jest.spyOn(wrapper.vm as any, 'getGlobalRegistry').mockResolvedValue(undefined);
        jest.spyOn(wrapper.vm as any, 'loadValuesComponent').mockResolvedValue(undefined);
        jest.spyOn(wrapper.vm as any, 'updateStepOneReady').mockImplementation();

        await Install.fetch.call(wrapper.vm);

        return wrapper;
      };

      it('leaves the registry keys out of the defaults the values editor compares', () => {
        const wrapper = mountWithRegistry();

        expect(wrapper.vm.chartDefaults).toStrictEqual({ global: { cattle: { psp: { enabled: false } } }, replicas: 1 });
      });

      it('keeps the registry keys in the chart\'s own values', () => {
        const wrapper = mountWithRegistry();

        expect(wrapper.vm.chartDefaults).toBeDefined();
        expect((wrapper.vm as any).versionInfo.values).toStrictEqual(registryValues());
      });

      it('uses the chart\'s values as they are when the chart has no registry keys', () => {
        const wrapper = mountWithRegistry({ versionInfo: { values: { replicas: 1 } } });

        expect(wrapper.vm.chartDefaults).toStrictEqual({ replicas: 1 });
      });

      it.each([
        ['a fresh install', null],
        ['an upgrade of an app saved with a registry', {
          metadata:    { namespace: 'default', name: 'test' },
          fetchValues: jest.fn().mockResolvedValue(undefined),
          values:      { global: { systemDefaultRegistry: 'my.registry', cattle: { systemDefaultRegistry: 'my.registry' } } },
        }],
      ])('shows no registry override in the values editor for %s', async(_, existing) => {
        const wrapper = await fetchWithRegistry(existing);

        expect(wrapper.vm.valuesYaml).toStrictEqual('');
      });

      it('still sends the registry from the private registry setting', () => {
        const wrapper = mountWithRegistry({ valuesYaml: 'replicas: 2\n', customRegistrySetting: 'my.registry' });

        const { values } = wrapper.vm.actionInput(false).input.charts[0];

        expect(values.replicas).toStrictEqual(2);
        expect(values.global.systemDefaultRegistry).toStrictEqual('my.registry');
        expect(values.global.cattle.systemDefaultRegistry).toStrictEqual('my.registry');
      });
    });

    // The tests above stub YamlEditor, so they only verify the props install passes.
    // These render the real YamlEditor and capture what FileDiff actually receives -
    // the render path where "only the new value showed" regressions live. FileDiff is
    // stubbed because its diff2html draw() needs a real DOM element jsdom lacks.
    describe('rendered diff (real YamlEditor)', () => {
      const FileDiffStub = {
        name:     'FileDiff',
        props:    ['orig', 'neu'],
        template: '<div class="file-diff-stub"/>',
      };

      const mountDiff = (data: Record<string, any>) => mountInstall({
        data: () => ({
          value:            { metadata: { name: '', namespace: '' } },
          chart:            {},
          repo:             { spec: {} },
          currentCluster:   null,
          serverUrlSetting: { value: '' },
          versionInfo:      { values: versionInfoValues },
          chartValues:      {},
          showDiff:         true,
          formYamlOption:   'DIFF',
          ...data,
        }),
        stubs: {
          Wizard:              { template: '<div><slot name="helmValues"/></div>' },
          YamlOverridesEditor: { template: '<div/>' },
          YamlEditor:          false,
          FileDiff:            FileDiffStub,
        },
      });

      it('renders both the old and new values with context when the overrides are valid', async() => {
        const wrapper = mountDiff({ originalYamlValues: '', valuesYaml: 'service:\n  port: 9090\n' });

        await wrapper.vm.$nextTick();

        const fileDiff = wrapper.findComponent(FileDiffStub);

        expect(fileDiff.exists()).toBe(true);

        const oldSide = jsyaml.load(fileDiff.props('orig')) as any;
        const newSide = jsyaml.load(fileDiff.props('neu')) as any;

        // old value present on the left, new value on the right - not just the change
        expect(oldSide.service.port).toBe(80);
        expect(newSide.service.port).toBe(9090);
        // untouched keys give the diff surrounding context on both sides
        expect(oldSide.persistence).toStrictEqual({ enabled: true, size: '8Gi' });
        expect(newSide.persistence).toStrictEqual({ enabled: true, size: '8Gi' });
      });

      it('renders the old values with context and keeps the raw mid-edit line', async() => {
        // Matches the "typing a new line" case: the document doesn't parse yet, but
        // the valid override above still shows old + new values with context, and the
        // raw line the user is typing is kept in the diff rather than hidden.
        const wrapper = mountDiff({ originalYamlValues: '', valuesYaml: 'service:\n  port: 9090\nimagePullSecre' });

        await wrapper.vm.$nextTick();

        const fileDiff = wrapper.findComponent(FileDiffStub);

        expect(fileDiff.exists()).toBe(true);

        // old values on the left with surrounding context
        const oldSide = jsyaml.load(fileDiff.props('orig')) as any;

        expect(oldSide.service.port).toBe(80);
        expect(oldSide.persistence).toStrictEqual({ enabled: true, size: '8Gi' });

        // new side merges the valid override (keeping siblings) and keeps the raw line
        const newSide = fileDiff.props('neu');

        expect(newSide).toContain('port: 9090');
        expect(newSide).toContain('targetPort: 8086');
        expect(newSide.endsWith('imagePullSecre\n')).toBe(true);
      });

      it('renders an honest, non-empty diff keeping the raw text when nothing parses', async() => {
        const wrapper = mountDiff({ originalYamlValues: '', valuesYaml: 'broken' });

        await wrapper.vm.$nextTick();

        const fileDiff = wrapper.findComponent(FileDiffStub);

        expect(fileDiff.exists()).toBe(true);
        // full defaults kept for context (no "file without changes"/empty state) ...
        expect((jsyaml.load(fileDiff.props('orig')) as any).service.port).toBe(80);
        // ... with the raw line the user typed shown at the end
        expect(fileDiff.props('neu')).toContain('port: 80');
        expect(fileDiff.props('neu').endsWith('broken\n')).toBe(true);
      });
    });

    // The panes of the overrides editor scroll on their own, so the values step is
    // made to fit the wizard (see the `scroll__container--panes` styles).
    describe('scroll container of the values step', () => {
      const mountValuesStep = (data: Record<string, any>) => mountInstall({
        data: () => ({
          value:            { metadata: { name: '', namespace: '' } },
          chart:            {},
          repo:             { spec: {} },
          currentCluster:   null,
          serverUrlSetting: { value: '' },
          versionInfo:      { values: versionInfoValues },
          chartValues:      {},
          ...data,
        }),
        stubs: {
          Wizard:              { template: '<div><slot name="helmValues"/></div>' },
          YamlOverridesEditor: { template: '<div/>' },
        },
      });

      it('fits the step to the wizard when the overrides editor is shown', () => {
        const wrapper = mountValuesStep({});

        expect(wrapper.find('.scroll__container').classes()).toContain('scroll__container--panes');
      });

      it.each([
        ['the diff', { showDiff: true }],
        ['the questions', { versionInfo: { values: versionInfoValues, questions: { questions: [] } } }],
        ['a custom values component', { valuesComponent: { template: '<div/>' } }],
      ])('keeps its own scrolling when %s is shown', (_, data) => {
        // Start in the form view, like the page does for these charts
        const wrapper = mountValuesStep({
          preFormYamlOption: 'FORM', formYamlOption: 'FORM', ...data
        });

        expect(wrapper.find('.scroll__container').classes()).not.toContain('scroll__container--panes');
      });

      it('asks the wizard for a full-height step when the overrides editor is shown', () => {
        const wrapper = mountValuesStep({});

        expect(wrapper.vm.stepValues.fullHeight).toBe(true);
      });

      it.each([
        ['the diff', { showDiff: true }],
        ['the questions', { versionInfo: { values: versionInfoValues, questions: { questions: [] } } }],
        ['a custom values component', { valuesComponent: { template: '<div/>' } }],
      ])('does not ask the wizard for a full-height step when %s is shown', (_, data) => {
        const wrapper = mountValuesStep({
          preFormYamlOption: 'FORM', formYamlOption: 'FORM', ...data
        });

        expect(wrapper.vm.stepValues.fullHeight).toBe(false);
      });

      it('lets a click in the wizard focus it, so keyboard scrolling reaches it', () => {
        const wrapper = mountValuesStep({});

        expect(wrapper.find('.wizard').attributes('tabindex')).toBe('-1');
      });
    });
  });

  describe('setImagePullSecretData (SUSE App Collection pull secret)', () => {
    const versionInfoValues = {
      image:   { repository: 'my/repo', tag: '1.0.0' },
      service: { port: 80, type: 'ClusterIP' },
      global:  { imagePullSecrets: [], imageRegistry: '' },
    };

    const mountAppCo = (data: Record<string, any> = {}) => mountInstall({
      data: () => ({
        repo:                    { isSuseAppCollection: true, spec: {} },
        currentCluster:          null,
        serverUrlSetting:        { value: '' },
        versionInfo:             { values: versionInfoValues },
        // chartValues starts as the full defaults, as it does after the initial seed
        chartValues:             JSON.parse(JSON.stringify(versionInfoValues)),
        valuesYaml:              '',
        selectedSecret:          { name: 'app-co-secret' },
        dontUseDefaultOption:    true,
        selectedImagePullSecret: 'my-pull-secret',
        ...data,
      }),
      stubs: { YamlOverridesEditor: { template: '<div/>' } },
    });

    it('seeds the overrides pane with only the pull-secret override, not the whole values document', async() => {
      const wrapper = mountAppCo();

      await wrapper.vm.setImagePullSecretData();

      // the chosen secret is applied to the working values ...
      expect((wrapper.vm.chartValues as any).global.imagePullSecrets).toStrictEqual(['my-pull-secret']);

      // ... and the editable pane holds overrides only - the diff from the defaults
      expect(jsyaml.load(wrapper.vm.valuesYaml)).toStrictEqual({ global: { imagePullSecrets: ['my-pull-secret'] } });

      // regression guard: the chart defaults must not be dumped into the overrides pane
      expect(wrapper.vm.valuesYaml).not.toContain('repository');
      expect(wrapper.vm.valuesYaml).not.toContain('targetPort');
    });

    it('leaves the overrides pane untouched when the pull-secret selection is not yet resolved', async() => {
      const wrapper = mountAppCo({ dontUseDefaultOption: null, valuesYaml: 'kept: true\n' });

      await wrapper.vm.setImagePullSecretData();

      expect(wrapper.vm.valuesYaml).toBe('kept: true\n');
    });
  });

  describe('finish()', () => {
    const createFinishWrapper = (overrides: Record<string, any> = {}) => {
      const mockDoAction = jest.fn().mockResolvedValue({
        operationNamespace: 'ns',
        operationName:      'op'
      });
      const mockActionLinkFor = jest.fn().mockReturnValue('https://rancher/v1/catalog.cattle.io.clusterrepos/rancher-charts?action=install');

      const wrapper = mountInstall({
        data: () => ({
          repo: {
            spec:             { defaultImagePullSecrets: overrides.defaultImagePullSecrets || [] },
            doAction:         mockDoAction,
            actionLinkFor:    mockActionLinkFor,
            waitForOperation: jest.fn().mockResolvedValue(undefined),
          },
          existing:              overrides.existing || null,
          skipPullSecrets:       overrides.skipPullSecrets ?? false,
          registryPullSecret:    overrides.registryPullSecret ?? null,
          customRegistrySetting: null,
          currentCluster:        null,
          serverUrlSetting:      { value: '' },
          errors:                [],
          chart:                 { versions: [] },
          version:               { annotations: {} },
          chartValues:           overrides.chartValues || { global: {} },
          value:                 { metadata: { namespace: 'default', name: 'test' } },
          ...overrides
        })
      });

      // Mock mixin methods
      jest.spyOn(wrapper.vm as any, 'createNamespaceIfNeeded').mockResolvedValue(undefined);
      jest.spyOn(wrapper.vm as any, 'applyHooks').mockResolvedValue(overrides.hookResults || {});
      jest.spyOn(wrapper.vm as any, 'actionInput').mockReturnValue({ errors: [], input: {} });
      jest.spyOn(wrapper.vm as any, 'done').mockImplementation();

      // Mock store dispatch for operation find
      const store = (wrapper.vm as any).$store;

      store.dispatch = jest.fn().mockResolvedValue({
        waitForLink: jest.fn().mockResolvedValue(undefined),
        openLogs:    jest.fn(),
      });

      return {
        wrapper, mockDoAction, mockActionLinkFor
      };
    };

    it('should read created secret name from hookResults when registryPullSecret is null', async() => {
      const { wrapper } = createFinishWrapper({
        defaultImagePullSecrets: [{ name: 'repo-default' }],
        hookResults:             { registerAuthSecret: { metadata: { name: 'hook-created-secret' } } },
      });
      const btnCb = jest.fn();

      await wrapper.vm.finish(btnCb);

      expect(wrapper.vm.registryPullSecret).toBe('hook-created-secret');
    });

    it('should not overwrite registryPullSecret from hookResults when already set', async() => {
      const { wrapper } = createFinishWrapper({
        defaultImagePullSecrets: [{ name: 'repo-default' }],
        registryPullSecret:      'already-selected',
        hookResults:             { registerAuthSecret: { metadata: { name: 'hook-created-secret' } } },
      });
      const btnCb = jest.fn();

      await wrapper.vm.finish(btnCb);

      expect(wrapper.vm.registryPullSecret).toBe('already-selected');
    });

    it('should not read hookResults when skipPullSecrets is true', async() => {
      const { wrapper } = createFinishWrapper({
        defaultImagePullSecrets: [{ name: 'repo-default' }],
        skipPullSecrets:         true,
        hookResults:             { registerAuthSecret: { metadata: { name: 'hook-created-secret' } } },
      });
      const btnCb = jest.fn();

      await wrapper.vm.finish(btnCb);

      expect(wrapper.vm.registryPullSecret).toBeNull();
    });

    it('should add skipPullSecrets query param when skipPullSecrets is true', async() => {
      const { wrapper, mockDoAction } = createFinishWrapper({ skipPullSecrets: true });
      const btnCb = jest.fn();

      await wrapper.vm.finish(btnCb);

      expect(mockDoAction).toHaveBeenCalledWith(
        'install',
        expect.anything(),
        expect.objectContaining({ url: expect.stringContaining('skipPullSecrets=true') })
      );
    });

    it('should not add skipPullSecrets query param when skipPullSecrets is false', async() => {
      const { wrapper, mockDoAction } = createFinishWrapper({ skipPullSecrets: false });
      const btnCb = jest.fn();

      await wrapper.vm.finish(btnCb);

      expect(mockDoAction).toHaveBeenCalledWith(
        'install',
        expect.anything(),
        {}
      );
    });

    it('should use upgrade action name when existing release is present', async() => {
      const { wrapper, mockDoAction } = createFinishWrapper({
        existing:        { metadata: { name: 'existing-release' } },
        skipPullSecrets: true,
      });
      const btnCb = jest.fn();

      await wrapper.vm.finish(btnCb);

      expect(mockDoAction).toHaveBeenCalledWith(
        'upgrade',
        expect.anything(),
        expect.objectContaining({ url: expect.stringContaining('skipPullSecrets=true') })
      );
    });

    describe('with invalid YAML in the values editor', () => {
      const createInvalidYamlWrapper = () => {
        const result = createFinishWrapper({
          versionInfo: { values: { service: { port: 80 } } },
          valuesYaml:  'service:\n  port: 9090\n bad: : :\n',
        });

        (result.wrapper.vm.actionInput as jest.Mock).mockRestore();

        return result;
      };

      it('shows the YAML error', async() => {
        const { wrapper } = createInvalidYamlWrapper();

        await wrapper.vm.finish(jest.fn());

        expect((wrapper.vm as any).errors.map((e: { reason: string }) => e.reason)).toStrictEqual(['bad indentation of a mapping entry']);
      });

      it('does not send the install request', async() => {
        const { wrapper, mockDoAction } = createInvalidYamlWrapper();

        await wrapper.vm.finish(jest.fn());

        expect(mockDoAction).not.toHaveBeenCalled();
      });

      it('marks the install button as failed', async() => {
        const { wrapper } = createInvalidYamlWrapper();
        const btnCb = jest.fn();

        await wrapper.vm.finish(btnCb);

        expect(btnCb).toHaveBeenCalledWith(false);
      });
    });
  });

  describe('fetch() pull secret pre-selection', () => {
    const createFetchWrapper = (overrides: Record<string, any> = {}) => {
      const existingMock = overrides.existing ? {
        metadata:    overrides.existing.metadata || { namespace: 'default', name: 'release' },
        fetchValues: jest.fn().mockResolvedValue(undefined),
        values:      overrides.chartValues?.global ? overrides.chartValues : {},
      } : null;

      const wrapper = mountInstall({
        data: () => ({
          repo: {
            spec: {
              defaultImagePullSecrets: overrides.defaultImagePullSecrets || [],
              clientSecret:            { name: 'test-secret' }
            }
          },
          existing:    existingMock,
          chartValues: overrides.chartValues || { global: {} },
          chart:       { versions: [] },
          version:     { annotations: {} },
          query:       { versionName: '1.0.0' },
        })
      });

      // Mock mixin methods used during fetch
      jest.spyOn(wrapper.vm as any, 'fetchChart').mockResolvedValue(undefined);
      jest.spyOn(wrapper.vm as any, 'fetchAutoInstallInfo').mockResolvedValue(undefined);
      jest.spyOn(wrapper.vm as any, 'getClusterRegistry').mockResolvedValue(undefined);
      jest.spyOn(wrapper.vm as any, 'getGlobalRegistry').mockResolvedValue(undefined);
      jest.spyOn(wrapper.vm as any, 'loadValuesComponent').mockResolvedValue(undefined);
      jest.spyOn(wrapper.vm as any, 'updateStepOneReady').mockImplementation();

      return wrapper;
    };

    it('should pre-select single existing pull secret on upgrade', async() => {
      const wrapper = createFetchWrapper({
        existing:                { metadata: { namespace: 'default', name: 'release' } },
        defaultImagePullSecrets: [{ name: 'repo-default' }],
        chartValues:             { global: { imagePullSecrets: ['existing-secret'] } },
      });

      await Install.fetch.call(wrapper.vm);

      expect(wrapper.vm.registryPullSecret).toBe('existing-secret');
    });

    it('should not pre-select when multiple existing pull secrets exist', async() => {
      const wrapper = createFetchWrapper({
        existing:                { metadata: { namespace: 'default', name: 'release' } },
        defaultImagePullSecrets: [{ name: 'repo-default' }],
        chartValues:             { global: { imagePullSecrets: ['secret-1', 'secret-2'] } },
      });

      await Install.fetch.call(wrapper.vm);

      expect(wrapper.vm.registryPullSecret).toBeNull();
    });

    it('should not pre-select on fresh install', async() => {
      const wrapper = createFetchWrapper({
        existing:                null,
        defaultImagePullSecrets: [{ name: 'repo-default' }],
        chartValues:             { global: { imagePullSecrets: ['existing-secret'] } },
      });

      await Install.fetch.call(wrapper.vm);

      expect(wrapper.vm.registryPullSecret).toBeNull();
    });

    it('should not pre-select when no imagePullSecrets in chart values', async() => {
      const wrapper = createFetchWrapper({
        existing:                { metadata: { namespace: 'default', name: 'release' } },
        defaultImagePullSecrets: [{ name: 'repo-default' }],
        chartValues:             { global: {} },
      });

      await Install.fetch.call(wrapper.vm);

      expect(wrapper.vm.registryPullSecret).toBeNull();
    });
  });

  describe('computed properties: monitoring banners', () => {
    const setupComponent = (existing: any, releaseName: string, componentName: string, chartName: string, installedApps: any[] = [], certified = 'rancher') => {
      const mockStore = {
        getters: {
          'i18n/withFallback':       () => '',
          'catalog/inStore':         'cluster',
          'features/get':            () => false,
          'type-map/hasCustomChart': () => false,
          'wm/byId':                 () => null,
          'i18n/t':                  (k: string) => k,
          'prefs/get':               () => {},
          'management/all':          () => [],
          'cluster/all':             () => [],
          'cluster/canList':         () => true,
          'cluster/byId':            (type: string, id: string) => {
            if (type === 'catalog.cattle.io.app') {
              return installedApps.find((app) => app.id === id);
            }

            return null;
          },
          'catalog/charts': [],
        }
      };

      return mount(Install as any, {
        global: {
          mocks: {
            $store:      mockStore,
            $route:      { query: {} },
            $fetchState: { pending: false },
            t:           (k: string) => k,
          },
          stubs: {
            Loading:             true,
            Wizard:              true,
            Banner:              true,
            Checkbox:            true,
            LabeledInput:        true,
            LabeledSelect:       true,
            NameNsDescription:   true,
            Tabbed:              true,
            Questions:           true,
            YamlEditor:          true,
            ResourceCancelModal: true,
            UnitInput:           true,
            TypeDescription:     true,
            LazyImage:           true,
            ChartReadme:         true,
            ButtonGroup:         true,
          }
        },
        data() {
          return {
            existing,
            version: {
              annotations: {
                [CATALOG_ANNOTATIONS.RELEASE_NAME]: releaseName,
                [CATALOG_ANNOTATIONS.COMPONENT]:    componentName,
                [CATALOG_ANNOTATIONS.CERTIFIED]:    certified,
              }
            },
            chart: {
              chartName,
              versions: []
            },
            query: { versionName: '1.0.0' }
          };
        }
      });
    };

    it('monitoringChartWarning should return translation key if releaseName matches rancher-monitoring (install or edit)', () => {
      const wrapper1 = setupComponent(true, 'rancher-monitoring', '', '');

      expect((wrapper1.vm as any).monitoringChartWarning).toBe('catalog.install.steps.basics.oldMonitoringChartWarning');

      const wrapper2 = setupComponent(true, '', 'rancher-monitoring', 'rancher-monitoring');

      expect((wrapper2.vm as any).monitoringChartWarning).toBeNull();

      const wrapper3 = setupComponent(false, 'rancher-monitoring', '', '');

      expect((wrapper3.vm as any).monitoringChartWarning).toBe('catalog.install.steps.basics.oldMonitoringChartWarning');
    });

    it('monitoringChartWarning should return translation key if existing is false and releaseName matches rancher-monitoring-dashboards', () => {
      const wrapper1 = setupComponent(false, 'rancher-monitoring-dashboards', '', '');

      expect((wrapper1.vm as any).monitoringChartWarning).toBe('catalog.install.steps.basics.newMonitoringChartWarning');

      const wrapper2 = setupComponent(false, '', 'rancher-monitoring-dashboards', 'rancher-monitoring-dashboards');

      expect((wrapper2.vm as any).monitoringChartWarning).toBeNull();

      const wrapper3 = setupComponent(true, 'rancher-monitoring-dashboards', '', '');

      expect((wrapper3.vm as any).monitoringChartWarning).toBeNull();
    });

    it('monitoringChartWarning should return null when the chart is not Rancher-certified, even if the release name matches', () => {
      const oldChartThirdParty = setupComponent(false, 'rancher-monitoring', '', '', [], 'partner');

      expect((oldChartThirdParty.vm as any).monitoringChartWarning).toBeNull();

      const newChartThirdParty = setupComponent(false, 'rancher-monitoring-dashboards', '', '', [], '');

      expect((newChartThirdParty.vm as any).monitoringChartWarning).toBeNull();
    });
  });

  describe('chart info drawer', () => {
    const versionInfo = { readme: 'README' };

    const open = () => {
      const slideIn = { open: jest.fn() };
      const wrapper = mountInstall({ data: () => ({ versionInfo }), mocks: { $shell: { slideIn } } });

      (wrapper.vm as any).showChartInfo();

      return { wrapper, slideIn };
    };

    it('should open the chart info in the shared slide-in', () => {
      const { slideIn } = open();

      expect(slideIn.open).toHaveBeenCalledWith(ChartInfoDrawer, {
        props:              { versionInfo, onDock: expect.any(Function) },
        width:              'wide',
        height:             'full',
        closeOnRouteChange: ['name', 'params', 'query'],
      });
    });

    it('should move the chart info to the window manager when the drawer asks to be docked', () => {
      const { wrapper, slideIn } = open();

      slideIn.open.mock.calls[0][1].props.onDock();

      expect((wrapper.vm as any).$store.dispatch).toHaveBeenCalledWith('wm/open', expect.objectContaining({ component: 'ChartReadme', attrs: { versionInfo } }), { root: true });
    });
  });

  describe('step2Description (values step banner)', () => {
    const appValuesKey = 'catalog.install.steps.helmValues.description';

    const step2Description = ({ descriptionKey = appValuesKey, currentVersion, targetVersion = '110.0.0' }: { descriptionKey?: string, currentVersion?: string, targetVersion?: string }) => {
      const t = jest.fn((key: string, args?: Record<string, string>) => (args?.from ? `${ key } ${ args.from } ${ args.to }` : key));
      const withFallback = jest.fn((key: string) => key);
      const description = (Install as any).computed.step2Description.call({
        steps:      [{ name: 'helmValues', descriptionKey }],
        stepValues: { descriptionKey: appValuesKey },
        action:     { name: 'install' },
        existing:   currentVersion ? {} : null,
        $store:     { getters: { 'i18n/withFallback': withFallback } },
        currentVersion,
        targetVersion,
        t,
      });

      return { description, t };
    };

    it('shows no banner when installing', () => {
      const { description } = step2Description({});

      expect(description).toBe('');
    });

    // The banner shows it as text, so an escaped apostrophe would show as `&#39;`
    it('asks for the upgrade text unescaped', () => {
      const { t } = step2Description({ currentVersion: '109.0.0' });

      expect(t).toHaveBeenCalledWith('catalog.install.steps.helmValues.overridesDescription.upgrade', { from: '109.0.0', to: '110.0.0' }, true);
    });

    it('names both versions when an installed app changes version', () => {
      const { description } = step2Description({ currentVersion: '109.0.0' });

      expect(description).toBe('catalog.install.steps.helmValues.overridesDescription.upgrade 109.0.0 110.0.0');
    });

    it('shows no banner when an installed app keeps its version', () => {
      const { description } = step2Description({ currentVersion: '110.0.0' });

      expect(description).toBe('');
    });

    it('keeps the cluster template description', () => {
      const { description } = step2Description({ descriptionKey: 'catalog.install.steps.clusterTplValues.description' });

      expect(description).toBe('catalog.install.steps.clusterTplValues.description');
    });
  });

  describe('Helm operation tolerations', () => {
    const createTolerationWrapper = (existing: Record<string, unknown> | null = null) => {
      return mountInstall({
        data() {
          return {
            existing,
            chart: {
              chartName: 'my-chart',
              repoType:  'cluster',
              repoName:  'rancher-charts',
              versions:  [{ version: '1.0.0' }],
            },
            version:     { version: '1.0.0', key: '1.0.0' },
            versionInfo: { values: {} },
            value:       {
              metadata: {
                name:      'my-release',
                namespace: 'default',
              },
            },
            chartValues: {},
            query:       { versionName: '1.0.0' },
            action:      { name: existing ? 'upgrade' : 'install', tKey: existing ? 'upgrade' : 'install' },
          };
        },
        getters: { currentCluster: { id: 'local', nameDisplay: 'local' } },
        stubs:   {
          Tolerations: true,
          RcHeading:   true,
        },
      });
    };

    it('adds stepTolerations to steps only when showTolerationsStep is enabled and exposes stepTolerationsDescription', async() => {
      const wrapper = createTolerationWrapper();

      expect((wrapper.vm as any).steps.some((s: any) => s.name === 'helmTolerations')).toBe(false);

      await wrapper.setData({ showTolerationsStep: true });

      expect((wrapper.vm as any).steps.some((s: any) => s.name === 'helmTolerations')).toBe(true);
      expect((wrapper.vm as any).stepTolerationsDescription).toBe('catalog.install.steps.helmTolerations.description');
    });

    it('hydrates automaticCPTolerations, operationTolerations, and showTolerationsStep from existing.status on upgrade fetch', async() => {
      const persisted = [{
        key:      'dedicated',
        operator: 'Equal',
        value:    'gpu',
        effect:   'NoSchedule',
      }];
      const existing = {
        metadata:    { namespace: 'default', name: 'my-release' },
        spec:        { name: 'my-release', chart: { metadata: {} } },
        status:      { automaticCPTolerations: true, tolerations: persisted },
        fetchValues: jest.fn().mockResolvedValue(undefined),
        values:      {},
      };
      const wrapper = createTolerationWrapper(existing);

      jest.spyOn(wrapper.vm as any, 'fetchChart').mockResolvedValue(undefined);
      jest.spyOn(wrapper.vm as any, 'fetchAutoInstallInfo').mockResolvedValue(undefined);
      jest.spyOn(wrapper.vm as any, 'loadValuesComponent').mockResolvedValue(undefined);

      await (wrapper.vm as any).$options.fetch.call(wrapper.vm);

      expect((wrapper.vm as any).automaticCPTolerations).toBe(true);
      expect((wrapper.vm as any).operationTolerations).toStrictEqual(persisted);
      expect((wrapper.vm as any).showTolerationsStep).toBe(true);

      (wrapper.vm as any).operationTolerations[0].key = 'changed';
      expect(persisted[0].key).toBe('dedicated');
    });

    it('keeps showTolerationsStep false on upgrade fetch when existing app has no persisted tolerations', async() => {
      const existing = {
        metadata:    { namespace: 'default', name: 'my-release' },
        spec:        { name: 'my-release', chart: { metadata: {} } },
        status:      {},
        fetchValues: jest.fn().mockResolvedValue(undefined),
        values:      {},
      };
      const wrapper = createTolerationWrapper(existing);

      jest.spyOn(wrapper.vm as any, 'fetchChart').mockResolvedValue(undefined);
      jest.spyOn(wrapper.vm as any, 'fetchAutoInstallInfo').mockResolvedValue(undefined);
      jest.spyOn(wrapper.vm as any, 'loadValuesComponent').mockResolvedValue(undefined);

      await (wrapper.vm as any).$options.fetch.call(wrapper.vm);

      expect((wrapper.vm as any).automaticCPTolerations).toBe(false);
      expect((wrapper.vm as any).operationTolerations).toStrictEqual([]);
      expect((wrapper.vm as any).showTolerationsStep).toBe(false);
    });

    it('omits toleration fields from actionInput when showTolerationsStep is false', async() => {
      const wrapper = createTolerationWrapper();

      await wrapper.setData({
        automaticCPTolerations: true,
        operationTolerations:   [{ key: 'k', operator: 'Exists' }],
        showTolerationsStep:    false,
      });

      const { input } = (wrapper.vm as any).actionInput(false);

      expect(input.automaticCPTolerations).toBeUndefined();
      expect(input.operationTolerations).toBeUndefined();
    });

    it('includes automaticCPTolerations and sanitized operationTolerations in actionInput when enabled', async() => {
      const wrapper = createTolerationWrapper();

      await wrapper.setData({
        showTolerationsStep:    true,
        automaticCPTolerations: true,
        operationTolerations:   [
          null,
          {},
          { tolerationSeconds: null },
          { tolerationSeconds: '' },
          {
            key: 'gpu', operator: 'Equal', value: 'true', effect: 'NoSchedule', tolerationSeconds: null
          },
          { operator: 'Exists' },
          {
            key: 'evict', effect: 'NoExecute', tolerationSeconds: 0
          },
        ],
      });

      const { input } = (wrapper.vm as any).actionInput(false);

      expect(input.automaticCPTolerations).toBe(true);
      expect(input.operationTolerations).toStrictEqual([
        {
          key: 'gpu', operator: 'Equal', value: 'true', effect: 'NoSchedule'
        },
        { operator: 'Exists' },
        {
          key: 'evict', effect: 'NoExecute', tolerationSeconds: 0
        },
      ]);
    });

    it('omits operationTolerations when showTolerationsStep is true but no non-empty tolerations exist', async() => {
      const wrapper = createTolerationWrapper();

      await wrapper.setData({
        showTolerationsStep:    true,
        automaticCPTolerations: false,
        operationTolerations:   [{}, { tolerationSeconds: '' }],
      });

      const { input } = (wrapper.vm as any).actionInput(true);

      expect(input.automaticCPTolerations).toBe(false);
      expect(input.operationTolerations).toBeUndefined();
    });
  });
});
