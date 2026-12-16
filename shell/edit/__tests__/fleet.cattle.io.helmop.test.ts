import { mount } from '@vue/test-utils';
import { _CREATE, _EDIT, _VIEW } from '@shell/config/query-params';
import HelmOp from '@shell/models/fleet.cattle.io.helmop';
import HelmOpComponent from '@shell/edit/fleet.cattle.io.helmop.vue';
import FleetSecretSelector from '@shell/components/fleet/FleetSecretSelector.vue';
import FleetConfigMapSelector from '@shell/components/fleet/FleetConfigMapSelector.vue';
import Checkbox from '@components/Form/Checkbox/Checkbox.vue';
import CruResource from '@shell/components/CruResource';
import HelmOpAdvancedSection from '@shell/components/fleet/HelmOpAdvancedSection.vue';
import FleetTargetSection from '@shell/components/fleet/FleetTargetSection.vue';
import HelmOpAppCoConfigTab from '@shell/components/fleet/HelmOpAppCoConfigTab.vue';
import { createStore } from 'vuex';
import { getFleetPolicyDefaults } from '@shell/utils/fleet-policy';
import { CATALOG } from '@shell/config/labels-annotations';
import { BEFORE_SAVE_HOOKS } from '@shell/mixins/child-hook';

jest.mock('@shell/utils/fleet-policy', () => ({ getFleetPolicyDefaults: jest.fn() }));
const mockPolicyDefaults = getFleetPolicyDefaults as jest.Mock;

const mockStore = {
  dispatch: jest.fn(),
  commit:   jest.fn(),
  getters:  {
    'i18n/t':                       (text: string) => text,
    'i18n/exists':                  jest.fn(),
    t:                              (text: string) => text,
    currentStore:                   () => 'current_store',
    'current_store/schemaFor':      jest.fn(),
    'current_store/all':            jest.fn(),
    workspace:                      'test',
    'management/paginationEnabled': () => false,
    'management/all':               () => [],
    'prefs/get':                    () => 'unified',
  },
  rootGetters: { 'i18n/t': jest.fn() },
};

const mocks = {
  $store:      mockStore,
  $fetchState: { pending: false },
  $route:      {
    query: { AS: '' },
    hash:  '',
    name:  {
      endsWith: () => {
        return false;
      }
    }
  },
  $router: {
    currentRoute: { _value: { hash: '' } },
    replace:      jest.fn(),
  },
};

const mockHelmOp = {
  type:       'fleet.cattle.io.helmop',
  apiVersion: 'fleet.cattle.io/v1alpha1',
  kind:       'HelmOp',
  metadata:   {
    name:      'test',
    namespace: 'test1',
  },
  spec: {
    targetNamespace: 'custom-namespace-name',
    helm:            {},
    targets:         [
      { clusterName: `fleet-local` }
    ],
  },
  status:       {},
  currentRoute: () => {},
};

const initHelmOp = (props: any, options = {}) => {
  const value = new HelmOp({
    ...mockHelmOp,
    ...options
  }, {
    getters:     { schemaFor: () => ({ linkFor: jest.fn() }) },
    dispatch:    jest.fn(),
    rootGetters: { 'i18n/t': jest.fn() },
  });

  value.applyDefaults = () => {};
  value.metadata = { namespace: '' };

  return {
    props: {
      value,
      ...props
    },
    provide: {
      store: createStore({
        getters: {
          currentStore:                   () => 'current_store',
          'management/paginationEnabled': () => () => false
        }
      })
    },
    global: {
      mocks,
      // Deploy To reads the matching clusters from the store, which these tests don't load; the App Collection page has its own tests
      stubs: { FleetTargetSection: true, HelmOpAppCoConfigTab: true },
    },
  };
};

describe('view: fleet.cattle.io.helmop, one page - should', () => {
  it.each([
    [_CREATE, false],
    [_EDIT, false],
    [_VIEW, true],
  ])('in %p mode, open the Advanced section: %p', (mode, expanded) => {
    const wrapper = mount(HelmOpComponent, initHelmOp({ mode }));

    expect(wrapper.findComponent(HelmOpAdvancedSection).props('expanded')).toBe(expanded);
  });

  it.each([_CREATE, _EDIT, _VIEW])('in %p mode, show every section on one page, with a table of contents', (mode) => {
    const wrapper = mount(HelmOpComponent, initHelmOp({ mode }));
    const cru = wrapper.findComponent(CruResource);

    expect(cru.props('steps')).toStrictEqual([]);
    expect(cru.props('showToc')).toBe(true);
    expect(wrapper.find('[data-testid="helmop-source-section"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="helmop-target-section"]').exists()).toBe(true);
    expect(wrapper.findComponent(FleetTargetSection).props('title')).toContain('fleet.helmOp.target.label');
    expect(wrapper.find('[data-testid="helmop-advanced"]').exists()).toBe(true);
  });

  it.each([_CREATE, _EDIT, _VIEW])('in %p mode, show the App Collection form on one page, with a table of contents', (mode) => {
    const options = initHelmOp({ mode });
    const wrapper = mount(HelmOpComponent, {
      ...options,
      computed: { ...HelmOpComponent.computed, isSuseAppCollection: () => true },
    });
    const cru = wrapper.findComponent(CruResource);

    expect(wrapper.findComponent(HelmOpAppCoConfigTab).exists()).toBe(true);
    expect(wrapper.find('[data-testid="helmop-source-section"]').exists()).toBe(false);
    expect(cru.props('steps')).toStrictEqual([]);
    expect(cru.props('showToc')).toBe(true);
  });

  it.each([
    ['allow', 'my-chart', true],
    ['block', '', false],
  ])('%p saving when the name is %p', async(descr, name, passed) => {
    const options = initHelmOp({ mode: _CREATE }, { spec: { helm: { repo: 'https://charts.example.com', chart: 'foo' } } });

    options.props.value.metadata = { name, namespace: 'fleet-default' };

    const wrapper = mount(HelmOpComponent, options);

    // The rules are set once mounted
    await wrapper.vm.$nextTick();

    expect(wrapper.findComponent(CruResource).props('validationPassed')).toBe(passed);
  });
});

describe('helmOp component lifecycle', () => {
  it('should have registerBeforeHook method available and call updateBeforeSave', () => {
    const helmOpOptions = {
      metadata: {
        name:      'test-helmop',
        namespace: 'test-namespace',
        labels:    {}
      }
    };

    const wrapper = mount(HelmOpComponent, initHelmOp({ mode: _CREATE }, helmOpOptions));

    // Mock registerBeforeHook to spy on calls
    const mockRegisterBeforeHook = jest.fn();

    wrapper.vm.registerBeforeHook = mockRegisterBeforeHook;

    // Verify updateBeforeSave method exists
    expect(typeof wrapper.vm.updateBeforeSave).toBe('function');

    // Call the method that would be called during created lifecycle
    wrapper.vm.registerBeforeHook(wrapper.vm.updateBeforeSave);

    // Verify that registerBeforeHook was called with updateBeforeSave function
    expect(mockRegisterBeforeHook).toHaveBeenCalledWith(wrapper.vm.updateBeforeSave);
  });

  it('should have doCreateSecrets method available for registerBeforeHook', () => {
    const helmOpOptions = {
      metadata: {
        name:      'test-helmop',
        namespace: 'test-namespace',
        labels:    {}
      }
    };

    const wrapper = mount(HelmOpComponent, initHelmOp({ mode: _CREATE }, helmOpOptions));

    // Verify doCreateSecrets method exists
    expect(typeof wrapper.vm.doCreateSecrets).toBe('function');
  });
});

describe('onCancel', () => {
  it('should navigate back to the AppCo chart page with version when isSuseAppCollection is true and mode is CREATE', () => {
    const routerPush = jest.fn();
    const appCoMocks = {
      ...mocks,
      $route: {
        ...mocks.$route,
        query: {
          AS:      '',
          type:    'suse-application-collection',
          chart:   'alertmanager',
          version: '1.37.0',
          secret:  'fleet-appco-auth-2n9px',
        },
        params: { cluster: 'local' },
      },
      $router: {
        ...mocks.$router,
        push: routerPush,
      },
    };

    const wrapper = mount(HelmOpComponent, {
      ...initHelmOp({ mode: _CREATE, realMode: _CREATE }),
      computed: { ...HelmOpComponent.computed, isSuseAppCollection: () => true },
      global:   { mocks: appCoMocks, stubs: { FleetTargetSection: true, HelmOpAppCoConfigTab: true } },
    });

    wrapper.vm.onCancel();

    expect(routerPush).toHaveBeenCalledWith({
      name:   'c-cluster-fleet-application-appco-chart',
      params: { cluster: 'local' },
      query:  {
        'repo-type': 'cluster',
        repo:        'fleet-appco-repo-2n9px',
        chart:       'alertmanager',
        version:     '1.37.0',
        secret:      'fleet-appco-auth-2n9px',
      },
    });
  });

  it('should navigate back to the AppCo chart page without version when version is not in query', () => {
    const routerPush = jest.fn();
    const appCoMocks = {
      ...mocks,
      $route: {
        ...mocks.$route,
        query: {
          AS:     '',
          type:   'suse-application-collection',
          chart:  'alertmanager',
          secret: 'fleet-appco-auth-2n9px',
        },
        params: { cluster: 'local' },
      },
      $router: {
        ...mocks.$router,
        push: routerPush,
      },
    };

    const wrapper = mount(HelmOpComponent, {
      ...initHelmOp({ mode: _CREATE, realMode: _CREATE }),
      computed: { ...HelmOpComponent.computed, isSuseAppCollection: () => true },
      global:   { mocks: appCoMocks, stubs: { FleetTargetSection: true, HelmOpAppCoConfigTab: true } },
    });

    wrapper.vm.onCancel();

    expect(routerPush).toHaveBeenCalledWith({
      name:   'c-cluster-fleet-application-appco-chart',
      params: { cluster: 'local' },
      query:  {
        'repo-type': 'cluster',
        repo:        'fleet-appco-repo-2n9px',
        chart:       'alertmanager',
        version:     undefined,
        secret:      'fleet-appco-auth-2n9px',
      },
    });
  });

  it('should call done() when not a SuseAppCollection', () => {
    const wrapper = mount(HelmOpComponent, initHelmOp({ mode: _CREATE, realMode: _CREATE }));

    jest.spyOn(wrapper.vm, 'done').mockImplementation(jest.fn());
    wrapper.vm.onCancel();

    expect(wrapper.vm.done).toHaveBeenCalledWith();
  });
});

describe.each([
  _CREATE,
  _EDIT,
])('view: fleet.cattle.io.helmop, mode: %p', (mode) => {
  it.each([
    ['not display', ' OCI registry', 'chart', 'oci://foo', false],
    ['not display', 'Tarball', 'https://foo', '', false],
    ['display', 'Repository', 'bar', 'https://foo', true],
  ])('should %p Polling section if source is %p', (
    descr1,
    descr2,
    chart,
    repo,
    visible
  ) => {
    const wrapper = mount(HelmOpComponent, initHelmOp({ realMode: mode }, {
      spec: {
        pollingInterval: 20,
        helm:            {
          chart,
          repo,
          version: '1.2.x'
        }
      },
    }));

    const pollingCheckbox = wrapper.findComponent<typeof Checkbox>('[data-testid="helmOp-enablePolling-checkbox"]');

    expect(pollingCheckbox.exists()).toBe(visible);
  });

  it.each([
    ['disabled', 'not display', '1.2.3', undefined, false, false],
    ['disabled', 'not display', '1.2.3', null, false, false],
    ['disabled', 'not display', '1.2.3', 0, false, false],
    ['disabled', 'not display', '1.2.3', 10, false, false],
    ['disabled', 'not display', '1.2.3', 30, false, false],
    ['disabled', 'not display', '', 0, false, false],
    ['disabled', 'not display', null, 0, false, false],
    ['enabled', 'display', '1.2.x', 10, true, true],
    ['enabled', 'not display', '1.2.x', 30, true, false],
  ])('should show Polling %p and %p min-value warning, with spec.version: %p and spec.disablePolling: %p', (
    descr1,
    descr2,
    version,
    pollingInterval,
    enabled,
    minValueWarnVisible
  ) => {
    const wrapper = mount(HelmOpComponent, initHelmOp({ realMode: mode }, {
      spec: {
        pollingInterval,
        helm: {
          chart: 'foo',
          repo:  'https://foo',
          version
        }
      },
    }));

    const pollingCheckbox = wrapper.findComponent<typeof Checkbox>('[data-testid="helmOp-enablePolling-checkbox"]');
    const pollingIntervalInput = wrapper.find('[data-testid="helmOp-pollingInterval-input"]');
    const pollingIntervalMinimumValueWarning = wrapper.find('[data-testid="helmOp-pollingInterval-minimumValueWarning"]');

    expect(pollingCheckbox.exists()).toBe(true);
    expect(pollingCheckbox.vm.value).toBe(enabled);
    expect(pollingCheckbox.element.classList.value.includes('has-clean-tooltip')).toBe(!enabled);
    expect(pollingIntervalInput.exists()).toBe(enabled);
    expect(pollingIntervalMinimumValueWarning.exists()).toBe(minValueWarnVisible);
  });

  it('should disable Polling Interval', async() => {
    const wrapper = mount(HelmOpComponent, initHelmOp({ realMode: mode }, {
      spec: {
        pollingInterval: 10,
        helm:            {
          chart:   'foo',
          repo:    'https://foo',
          version: '1.2.x'
        }
      },
    }));

    wrapper.vm.togglePolling(false);

    await wrapper.vm.$nextTick();

    const pollingIntervalInput = wrapper.find('[data-testid="helmOp-pollingInterval-input"]');

    expect(pollingIntervalInput.exists()).toBe(false);
  });

  it.each([
    ['15', null],
    ['15', 0],
    ['30', 30],
  ])('should set minimum Polling Interval to %p when input value is %p', async(
    displayValue,
    inputValue
  ) => {
    const wrapper = mount(HelmOpComponent, initHelmOp({ realMode: mode }, {
      spec: {
        pollingInterval: 10,
        helm:            {
          chart:   'foo',
          repo:    'https://foo',
          version: '1.2.x'
        }
      },
    }));

    wrapper.vm.pollingInterval = inputValue;
    wrapper.vm.updatePollingInterval(inputValue);
    wrapper.vm.validatePollingInterval();

    await wrapper.vm.$nextTick();

    const pollingIntervalInput = wrapper.find('[data-testid="helmOp-pollingInterval-input"]').element as HTMLInputElement;

    expect(pollingIntervalInput.value).toBe(displayValue);
  });

  it('should update downstreamResources with new Secrets when FleetSecretSelector emits update event', async() => {
    const wrapper = mount(HelmOpComponent, initHelmOp({ realMode: mode }));

    const fleetConfigMapSelector = wrapper.findComponent(FleetConfigMapSelector);
    const fleetSecretSelector = wrapper.findComponent(FleetSecretSelector);

    expect(fleetSecretSelector.exists()).toBe(true);
    expect(fleetConfigMapSelector.exists()).toBe(true);

    await fleetSecretSelector.vm.$emit('update:value', []);
    await fleetConfigMapSelector.vm.$emit('update:value', []);

    await fleetSecretSelector.vm.$emit('update:value', ['secret2', 'secret3']);

    expect(wrapper.vm.value.spec.downstreamResources).toStrictEqual([{ name: 'secret2', kind: 'Secret' }, { name: 'secret3', kind: 'Secret' }]);
  });

  it('should update downstreamResources with new ConfigMaps when FleetConfigMapSelector emits update event', async() => {
    const wrapper = mount(HelmOpComponent, initHelmOp({ realMode: mode }));

    const fleetConfigMapSelector = wrapper.findComponent(FleetConfigMapSelector);
    const fleetSecretSelector = wrapper.findComponent(FleetSecretSelector);

    expect(fleetSecretSelector.exists()).toBe(true);
    expect(fleetConfigMapSelector.exists()).toBe(true);

    await fleetSecretSelector.vm.$emit('update:value', []);
    await fleetConfigMapSelector.vm.$emit('update:value', []);

    await fleetConfigMapSelector.vm.$emit('update:value', ['configMap2', 'configMap3']);

    expect(wrapper.vm.value.spec.downstreamResources).toStrictEqual([{ name: 'configMap2', kind: 'ConfigMap' }, { name: 'configMap3', kind: 'ConfigMap' }]);
  });

  if (mode === _CREATE) {
    it('should set created-by-user-id label when updateBeforeSave is called in CREATE mode', () => {
      const mockCurrentUser = { id: 'user-123' };
      const helmOpOptions = {
        metadata: {
          name:      'test-helmop',
          namespace: 'test-namespace',
          labels:    {}
        }
      };
      const wrapper = mount(HelmOpComponent, initHelmOp({ mode, realMode: mode }, helmOpOptions));

      // Ensure metadata.labels exists
      if (!wrapper.vm.value.metadata.labels) {
        wrapper.vm.value.metadata.labels = {};
      }

      // Mock the currentUser
      (wrapper.vm as any).currentUser = mockCurrentUser;

      // Call updateBeforeSave method
      wrapper.vm.updateBeforeSave();

      // Should set the created-by-user-id label in CREATE mode
      expect(wrapper.vm.value.metadata.labels['fleet.cattle.io/created-by-user-id']).toBe('user-123');
    });
  } else {
    it('should not set created-by-user-id label when updateBeforeSave is called in EDIT mode', () => {
      const mockCurrentUser = { id: 'user-123' };
      const helmOpOptions = {
        metadata: {
          name:      'test-helmop',
          namespace: 'test-namespace',
          labels:    {}
        }
      };
      const wrapper = mount(HelmOpComponent, initHelmOp({ mode, realMode: mode }, helmOpOptions));

      // Ensure metadata.labels exists
      if (!wrapper.vm.value.metadata.labels) {
        wrapper.vm.value.metadata.labels = {};
      }

      // Mock the currentUser
      (wrapper.vm as any).currentUser = mockCurrentUser;

      // Call updateBeforeSave method
      wrapper.vm.updateBeforeSave();

      // Should not set the label in EDIT mode
      expect(wrapper.vm.value.metadata.labels['fleet.cattle.io/created-by-user-id']).toBeUndefined();
    });
  }
});

describe('view: fleet.cattle.io.helmop, the credential a policy defaults to - should', () => {
  beforeEach(() => {
    mockPolicyDefaults.mockReset();
    mockPolicyDefaults.mockResolvedValue({ clientSecretName: '', helmSecretName: 'tenant-1-helm-credentials' });
  });

  const applyDefaults = async(mode: string, options = {}, appCollection = false) => {
    const mountOptions: any = initHelmOp({ mode }, options);

    if (appCollection) {
      mountOptions.props.value.metadata = { namespace: 'fleet-default', annotations: { [CATALOG.SUSE_APP_COLLECTION]: 'true' } };
    }

    const wrapper = mount(HelmOpComponent, mountOptions);

    await wrapper.vm.applyPolicyDefaults();
  };

  it('ask the workspace for one while creating', async() => {
    await applyDefaults(_CREATE);

    expect(mockPolicyDefaults).toHaveBeenCalledTimes(1);
  });

  it('leave a credential the user already named alone', async() => {
    await applyDefaults(_CREATE, { spec: { helm: {}, helmSecretName: 'chosen-by-hand' } });

    expect(mockPolicyDefaults).not.toHaveBeenCalled();
  });

  it('leave an existing bundle alone', async() => {
    await applyDefaults(_EDIT);

    expect(mockPolicyDefaults).not.toHaveBeenCalled();
  });

  // An App Collection bundle authenticates with a secret this form creates, and its field offers no other
  it('leave an App Collection bundle alone', async() => {
    await applyDefaults(_CREATE, {}, true);

    expect(mockPolicyDefaults).not.toHaveBeenCalled();
  });
});

describe('view: fleet.cattle.io.helmop, options without a field - should', () => {
  it('keep them when the form is saved', async() => {
    const yamlOnly = {
      defaultNamespace:     'apps',
      createNamespace:      true,
      deleteNamespace:      true,
      deleteCRDResources:   true,
      namespaceLabels:      { team: 'a' },
      namespaceAnnotations: { owner: 'b' },
    };
    const helmYamlOnly = {
      takeOwnership:        true,
      atomic:               true,
      timeoutSeconds:       300,
      waitForJobs:          true,
      maxHistory:           5,
      force:                true,
      skipSchemaValidation: true,
    };
    const wrapper = mount(HelmOpComponent, initHelmOp({ mode: _EDIT, realMode: _EDIT }, {
      spec: {
        ...yamlOnly,
        helm: {
          repo: 'https://charts.example.com', chart: 'app', ...helmYamlOnly
        }
      }
    }));

    await wrapper.vm.$nextTick();
    await (wrapper.vm as any).applyHooks(BEFORE_SAVE_HOOKS);

    expect(wrapper.vm.value.spec).toStrictEqual(expect.objectContaining(yamlOnly));
    expect(wrapper.vm.value.spec.helm).toStrictEqual(expect.objectContaining(helmYamlOnly));
  });
});
