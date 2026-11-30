import { shallowMount } from '@vue/test-utils';
import HelmOpValuesTab from '@shell/components/fleet/HelmOpValuesTab.vue';
import { _EDIT, _VIEW } from '@shell/config/query-params';
import { EDITOR_MODES } from '@shell/components/YamlEditor.vue';

describe('component: HelmOpValuesTab', () => {
  const defaultProps = {
    value: {
      metadata: { namespace: 'fleet-default' },
      spec:     { helm: { valuesFrom: [] } },
    },
    mode:                _EDIT,
    realMode:            _EDIT,
    chartValues:         '',
    chartValuesInit:     '',
    yamlForm:            'yaml',
    yamlFormOptions:     [],
    yamlDiffModeOptions: [],
    isYamlDiff:          false,
    editorMode:          'edit',
    diffMode:            'diff',
    isRealModeEdit:      true,
  };

  it('should update value.spec.helm.valuesFrom when FleetValuesFrom emits update:value', () => {
    const wrapper = shallowMount(HelmOpValuesTab, { props: defaultProps });

    const newValuesFrom = [
      {
        configMapKeyRef: {
          key: 'foo', name: 'cm-1', namespace: 'fleet-default'
        }
      },
    ];

    wrapper.findComponent({ name: 'FleetValuesFrom' }).vm.$emit('update:value', newValuesFrom);

    expect(defaultProps.value.spec.helm.valuesFrom).toStrictEqual(newValuesFrom);
  });

  describe('with the chart defaults', () => {
    const chartDefaults = { replicaCount: 1 };
    const props = {
      ...defaultProps, chartValues: 'replicaCount: 2\n', editorMode: EDITOR_MODES.EDIT_CODE, chartDefaults
    };

    it('should show the overrides editor over the chart values', () => {
      const wrapper = shallowMount(HelmOpValuesTab, { props });
      const editor = wrapper.findComponent({ name: 'YamlOverridesEditor' });

      expect(editor.props()).toStrictEqual(expect.objectContaining({
        value: 'replicaCount: 2\n', defaults: chartDefaults, editorMode: EDITOR_MODES.EDIT_CODE, testidPrefix: 'helmop-values'
      }));
      expect(wrapper.findComponent({ name: 'YamlEditor' }).exists()).toBe(false);
    });

    it('should emit the overrides the editor changes', () => {
      const wrapper = shallowMount(HelmOpValuesTab, { props });

      wrapper.findComponent({ name: 'YamlOverridesEditor' }).vm.$emit('update:value', 'replicaCount: 3\n');

      expect(wrapper.emitted('update:chart-values')).toStrictEqual([['replicaCount: 3\n']]);
    });

    it('should show the editing hints while editing', () => {
      const editor = shallowMount(HelmOpValuesTab, { props }).findComponent({ name: 'YamlOverridesEditor' });

      expect(editor.props('chartDefaultsHint')).toStrictEqual('%catalog.install.section.chartDefaults.hint%');
      expect(editor.props('overridesHint')).toStrictEqual('%catalog.install.section.overrides.hint%');
    });

    it('should make the overrides editor read-only, without editing hints, in view mode', () => {
      const editor = shallowMount(HelmOpValuesTab, { props: { ...props, mode: _VIEW } }).findComponent({ name: 'YamlOverridesEditor' });

      expect(editor.props('editorMode')).toStrictEqual(EDITOR_MODES.VIEW_CODE);
      expect(editor.props('chartDefaultsHint')).toStrictEqual('');
      expect(editor.props('overridesHint')).toStrictEqual('');
    });

    it('should show neither editor while the chart defaults load', () => {
      const wrapper = shallowMount(HelmOpValuesTab, { props: { ...props, chartDefaultsLoading: true } });

      expect(wrapper.find('[data-testid="helmop-values-loading"]').exists()).toBe(true);
      expect(wrapper.findComponent({ name: 'YamlOverridesEditor' }).exists()).toBe(false);
      expect(wrapper.findComponent({ name: 'YamlEditor' }).exists()).toBe(false);
    });

    it.each([false, true])('should show the single editor to compare changes, loading the defaults: %s', (chartDefaultsLoading) => {
      const wrapper = shallowMount(HelmOpValuesTab, {
        props: {
          ...props, isYamlDiff: true, editorMode: EDITOR_MODES.DIFF_CODE, chartDefaultsLoading
        }
      });

      expect(wrapper.find('[data-testid="helmop-values-loading"]').exists()).toBe(false);

      expect(wrapper.findComponent({ name: 'YamlOverridesEditor' }).exists()).toBe(false);
      expect(wrapper.findComponent({ name: 'YamlEditor' }).exists()).toBe(true);
    });
  });

  it('should show the single editor when the chart defaults could not be fetched', () => {
    const wrapper = shallowMount(HelmOpValuesTab, { props: defaultProps });

    expect(wrapper.find('[data-testid="helmop-values-loading"]').exists()).toBe(false);
    expect(wrapper.findComponent({ name: 'YamlOverridesEditor' }).exists()).toBe(false);
    expect(wrapper.findComponent({ name: 'YamlEditor' }).props('value')).toStrictEqual('');
  });
});
