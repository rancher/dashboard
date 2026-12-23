import { shallowMount } from '@vue/test-utils';
import HelmOpAdvancedSection from '@shell/components/fleet/HelmOpAdvancedSection.vue';
import HelmOpValuesTab from '@shell/components/fleet/HelmOpValuesTab.vue';
import { RcSection } from '@components/RcSection';
import { _CREATE, _VIEW } from '@shell/config/query-params';

describe('component: HelmOpAdvancedSection', () => {
  const props = {
    value: {
      metadata: { namespace: 'fleet-default' },
      spec:     { helm: { releaseName: 'my-release', valuesFrom: [] } },
    },
    mode:                     _CREATE,
    realMode:                 _CREATE,
    correctDriftEnabled:      false,
    downstreamSecretsList:    [],
    downstreamConfigMapsList: [],
    chartValues:              '',
    chartValuesInit:          '',
    yamlForm:                 'YAML',
    yamlFormOptions:          [],
    yamlDiffModeOptions:      [],
    isYamlDiff:               false,
    editorMode:               'EDIT_CODE',
    diffMode:                 'unified',
    isRealModeEdit:           false,
  };

  const mountSection = (extra = {}) => shallowMount(HelmOpAdvancedSection, {
    props:  { ...props, ...extra },
    global: { renderStubDefaultSlot: true },
  });

  it.each([
    [true, true],
    [false, false],
  ])('should show the Polling section when showPolling is %p', (showPolling, visible) => {
    const wrapper = mountSection({ showPolling });

    expect(wrapper.find('[data-testid="helmop-polling"]').exists()).toBe(visible);
  });

  it.each([
    [true, _VIEW, true],
    [true, _CREATE, false],
    [false, _VIEW, false],
  ])('application collection: %p, mode: %p - should show the release name: %p', (isSuseAppCollection, mode, visible) => {
    const wrapper = mountSection({ isSuseAppCollection, mode });

    expect(wrapper.find('[data-testid="helmop-release-name"]').exists()).toBe(visible);
  });

  it('should name its sections after the test id prefix', () => {
    const wrapper = mountSection({ testidPrefix: 'appco-config' });

    ['advanced', 'resources', 'target-options', 'labels', 'values'].forEach((name) => {
      expect(wrapper.find(`[data-testid="appco-config-${ name }"]`).exists()).toBe(true);
    });
  });

  it('should pass the locked secrets on to the resources', () => {
    const wrapper = mountSection({ lockedSecrets: ['fleet-appco-auth-x-image-pull-secret'] });

    expect(wrapper.findComponent({ name: 'HelmOpAppCoResourcesSection' }).props('lockedSecrets')).toStrictEqual(['fleet-appco-auth-x-image-pull-secret']);
  });

  it.each([
    [true, _VIEW, true],
    [true, _CREATE, false],
    [false, _VIEW, false],
  ])('application collection: %p, mode: %p - should hide the values banner: %p', (isSuseAppCollection, mode, hidden) => {
    const wrapper = mountSection({ isSuseAppCollection, mode });

    expect(wrapper.findComponent(HelmOpValuesTab).props('hideBanner')).toBe(hidden);
  });

  it('should tell the page when the Advanced section is opened', async() => {
    const wrapper = mountSection();

    wrapper.findComponent(RcSection).vm.$emit('update:expanded', true);
    await wrapper.vm.$nextTick();

    expect(wrapper.emitted('update:expanded')).toStrictEqual([[true]]);
  });

  it.each([true, false])('should open the Advanced section when expanded is %p', (expanded) => {
    const wrapper = mountSection({ expanded });

    expect(wrapper.findComponent(RcSection).props('expanded')).toBe(expanded);
  });
});
