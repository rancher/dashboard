import { shallowMount } from '@vue/test-utils';
import { createStore } from 'vuex';
import AppBundleSourceLink from '@shell/components/fleet/dashboard/AppBundleSourceLink.vue';
import type { FleetDashboardAppBundle } from '@shell/components/fleet/dashboard/types';

function appBundle(source: Partial<FleetDashboardAppBundle['source']> = {}, appCo = false): FleetDashboardAppBundle {
  return {
    id:                        'fleet-default/web',
    type:                      'fleet.cattle.io.gitrepo',
    kind:                      'GitRepo',
    nameDisplay:               'web',
    metadata:                  { name: 'web', namespace: 'fleet-default' },
    stateDisplay:              'Active',
    stateBackground:           'bg-success',
    stateSort:                 '4 Active',
    dashboardColor:            'success',
    dashboardIcon:             'icon icon-git',
    needsAttention:            false,
    targetClusterIds:          [],
    notReadyClusterIds:        [],
    isSuseAppCollectionFromUI: appCo,
    source:                    {
      value: 'https://github.com/rancher/fleet-examples', display: 'rancher/fleet-examples', showLink: true, ...source
    },
    goToEdit: jest.fn(),
  } as unknown as FleetDashboardAppBundle;
}

describe('component: AppBundleSourceLink', () => {
  const store = createStore({ getters: { 'i18n/t': () => (key: string) => key, 'prefs/theme': () => 'light' } });

  const mountWith = (props: Record<string, unknown>) => shallowMount(AppBundleSourceLink, {
    props:  props as { appBundle: FleetDashboardAppBundle },
    global: { plugins: [store] },
  });

  it('should link the source by its name, beside its icon', () => {
    const wrapper = mountWith({ appBundle: appBundle() });
    const link = wrapper.find('a.source-label');

    expect(wrapper.find('i.icon-git').exists()).toBe(true);
    expect(link.attributes('href')).toBe('https://github.com/rancher/fleet-examples');
    expect(link.text()).toContain('rancher/fleet-examples');
  });

  it('should give its name alone when plain, with no icon or link', () => {
    const wrapper = mountWith({ appBundle: appBundle(), plain: true });

    expect(wrapper.find('.source-text').text()).toBe('rancher/fleet-examples');
    expect(wrapper.find('a').exists()).toBe(false);
    expect(wrapper.find('i').exists()).toBe(false);
  });

  it('should name the SUSE Application Collection rather than its registry', () => {
    const wrapper = mountWith({ appBundle: appBundle({ display: 'dp.apps.rancher.io', showLink: false }, true), plain: true });

    expect(wrapper.find('.source-text').text()).toBe('fleet.application.subTypes.suse-application-collection.label');
  });

  it('should show nothing for an app bundle with no source', () => {
    const wrapper = mountWith({ appBundle: appBundle({ value: '', display: '' }) });

    expect(wrapper.find('[data-testid="fleet-dashboard-source"]').exists()).toBe(false);
  });
});
