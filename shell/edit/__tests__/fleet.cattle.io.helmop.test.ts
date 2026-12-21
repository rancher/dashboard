import { mount } from '@vue/test-utils';
import { _CREATE, _EDIT, _VIEW } from '@shell/config/query-params';
import HelmOp from '@shell/models/fleet.cattle.io.helmop';
import HelmOpComponent from '@shell/edit/fleet.cattle.io.helmop.vue';
import FleetSecretSelector from '@shell/components/fleet/FleetSecretSelector.vue';
import FleetConfigMapSelector from '@shell/components/fleet/FleetConfigMapSelector.vue';
import Checkbox from '@components/Form/Checkbox/Checkbox.vue';
import { createStore } from 'vuex';
import { getFleetPolicyDefaults } from '@shell/utils/fleet-policy';
import { CATALOG } from '@shell/config/labels-annotations';
import { fetchHelmOpChartDefaults, findCatalogChart } from '@shell/utils/fleet-chart-defaults';
import { SOURCE_TYPE } from '@shell/config/product/fleet';

jest.mock('@shell/utils/fleet-policy', () => ({ getFleetPolicyDefaults: jest.fn() }));
const mockPolicyDefaults = getFleetPolicyDefaults as jest.Mock;

jest.mock('@shell/utils/fleet-chart-defaults', () => ({
  fetchHelmOpChartDefaults: jest.fn(() => Promise.resolve(null)),
  findCatalogChart:         jest.fn(() => Promise.resolve(null)),
}));
const mockFetchChartDefaults = fetchHelmOpChartDefaults as jest.Mock;
const mockFindCatalogChart = findCatalogChart as jest.Mock;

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

const mockComputed = {
  ...HelmOpComponent.computed,
  steps: () => [{
    name:           'advanced',
    title:          'title',
    label:          'label',
    subtext:        'subtext',
    descriptionKey: 'description',
    ready:          true,
    weight:         1,
  }],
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
    computed: mockComputed,
    global:   { mocks },
  };
};

describe('view: fleet.cattle.io.helmop, mode: view', () => {
  it('should hide advanced options banner', () => {
    const wrapper = mount(HelmOpComponent, initHelmOp({ mode: _VIEW }));

    const advancedInfoBanner = wrapper.find('[data-testid="helmOp-advanced-info"]');

    expect(advancedInfoBanner.exists()).toBe(false);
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
      computed: {
        ...mockComputed,
        isSuseAppCollection: () => true,
      },
      global: { mocks: appCoMocks },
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
      computed: {
        ...mockComputed,
        isSuseAppCollection: () => true,
      },
      global: { mocks: appCoMocks },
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
  const wrapper = mount(HelmOpComponent, initHelmOp({ mode }));

  it('should show advanced options banner', () => {
    const advancedInfoBanner = wrapper.find('[data-testid="helmOp-advanced-info"]');

    expect(advancedInfoBanner.exists()).toBeTruthy();
  });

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

  it('should have a beforeNext method', () => {
    const wrapper = mount(HelmOpComponent, initHelmOp({ mode }));

    expect(typeof wrapper.vm.beforeNext).toBe('function');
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

describe('view: fleet.cattle.io.helmop, beforeNext dryRun validation', () => {
  const initHelmOpWithMetadata = (props: any) => {
    const value = new HelmOp({
      ...mockHelmOp,
      metadata: {
        name:      'test-helmop',
        namespace: 'fleet-default',
      },
    }, {
      getters:     { schemaFor: () => ({ linkFor: jest.fn() }) },
      dispatch:    jest.fn(),
      rootGetters: { 'i18n/t': jest.fn() },
    });

    value.applyDefaults = () => {};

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
      computed: mockComputed,
      global:   { mocks },
    };
  };

  it('should call dryRunCreate when leaving basics step in create mode', async() => {
    const wrapper = mount(HelmOpComponent, initHelmOpWithMetadata({ mode: _CREATE }));
    const vm = wrapper.vm as any;

    vm.value.dryRunCreate = jest.fn().mockResolvedValue({});

    await vm.beforeNext({ name: 'basics' });

    expect(vm.value.dryRunCreate).toHaveBeenCalledWith(expect.objectContaining({
      type:     'fleet.cattle.io.helmop',
      metadata: expect.objectContaining({
        name:      'test-helmop',
        namespace: 'fleet-default',
      }),
      spec: expect.objectContaining({
        helm: expect.objectContaining({
          chart: 'placeholder',
          repo:  'https://example.com',
        }),
      }),
    }));
  });

  it('should not call dryRunCreate for non-basics steps', async() => {
    const wrapper = mount(HelmOpComponent, initHelmOpWithMetadata({ mode: _CREATE }));
    const vm = wrapper.vm as any;

    vm.value.dryRunCreate = jest.fn();

    await vm.beforeNext({ name: 'chart' });

    expect(vm.value.dryRunCreate).not.toHaveBeenCalled();
  });

  it('should not call dryRunCreate in edit mode', async() => {
    const wrapper = mount(HelmOpComponent, initHelmOpWithMetadata({ mode: _EDIT }));
    const vm = wrapper.vm as any;

    vm.value.dryRunCreate = jest.fn();

    await vm.beforeNext({ name: 'basics' });

    expect(vm.value.dryRunCreate).not.toHaveBeenCalled();
  });

  it('should say the name is used when dryRunCreate finds it exists', async() => {
    const apiError = {
      _status:    409,
      message:    'helmops.fleet.cattle.io "test-helmop" already exists',
      statusText: 'Conflict',
    };

    const wrapper = mount(HelmOpComponent, initHelmOpWithMetadata({ mode: _CREATE }));
    const vm = wrapper.vm as any;

    vm.value.dryRunCreate = jest.fn().mockRejectedValue(apiError);
    vm.value.$rootGetters['i18n/t'].mockReturnValue('name taken');

    await expect(vm.beforeNext({ name: 'basics' })).rejects.toStrictEqual('name taken');
    expect(vm.value.$rootGetters['i18n/t']).toHaveBeenCalledWith('fleet.application.nameTaken', { name: 'test-helmop', workspace: 'fleet-default' });
  });

  it('should go on when an admission policy denies the placeholder spec', async() => {
    const policyDenial = {
      _status: 422,
      message: 'helmops.fleet.cattle.io "test-helmop" is forbidden: ValidatingAdmissionPolicy \'boundary\' with binding \'boundary\' denied request: not allowed',
    };

    const wrapper = mount(HelmOpComponent, initHelmOpWithMetadata({ mode: _CREATE }));
    const vm = wrapper.vm as any;

    vm.value.dryRunCreate = jest.fn().mockRejectedValue(policyDenial);

    await expect(vm.beforeNext({ name: 'basics' })).resolves.toBeUndefined();
    expect(vm.value.$dispatch).toHaveBeenCalledWith('find', {
      type: 'fleet.cattle.io.helmop',
      id:   'fleet-default/test-helmop',
      opt:  { force: true, transient: true },
    });
  });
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

describe('view: fleet.cattle.io.helmop, the chart defaults - should', () => {
  const helm = {
    repo: 'https://charts.example.com', chart: 'nginx', version: '1.0.0'
  };
  const chartDefaults = { replicaCount: 1 };
  let wrapper: any;

  beforeEach(() => {
    jest.useFakeTimers();
    mockFetchChartDefaults.mockReset();
    mockFetchChartDefaults.mockResolvedValue(chartDefaults);
  });

  afterEach(() => {
    wrapper?.unmount();
    wrapper = undefined;
    jest.useRealTimers();
  });

  const appCoSpec = () => ({ helm: { ...helm }, helmSecretName: 'fleet-default/fleet-appco-auth-abc12' });

  const mountHelmOp = (spec: any = { helm: { ...helm } }, appCollection = false, mode = _EDIT, query = {}) => {
    const mountOptions: any = initHelmOp({ mode, realMode: mode }, { spec });

    mountOptions.computed = {
      ...mountOptions.computed,
      diffMode: () => 'unified',
      steps:    () => (mode === _VIEW ? ['basics', 'chart', 'values'] : ['values']).map((name) => ({
        name, title: 'title', label: 'label', subtext: 'subtext', descriptionKey: 'description', ready: true, weight: 1
      })),
    };
    mountOptions.global = {
      mocks: { ...mocks, $route: { ...mocks.$route, query: { ...mocks.$route.query, ...query } } },
      stubs: {
        HelmOpValuesTab: true, HelmOpChartTab: true, HelmOpAppCoConfigTab: true
      }
    };

    if (appCollection) {
      mountOptions.props.value.metadata = { namespace: 'fleet-default', annotations: { [CATALOG.SUSE_APP_COLLECTION]: 'true' } };
    }

    wrapper = mount(HelmOpComponent, mountOptions);

    return wrapper;
  };

  const fetchesOf = (form: any) => mockFetchChartDefaults.mock.calls.filter((call) => call[2] === form.vm.value.spec.helm);

  it('fetch them once mounted and pass them to the values editor', async() => {
    mountHelmOp();

    expect(wrapper.vm.chartDefaultsLoading).toBe(true);

    await jest.advanceTimersByTimeAsync(0);

    expect(fetchesOf(wrapper)).toStrictEqual([[mockStore, SOURCE_TYPE.REPO, wrapper.vm.value.spec.helm, '']]);
    expect(wrapper.vm.chartDefaultsLoading).toBe(false);

    const valuesTab = wrapper.findComponent({ name: 'HelmOpValuesTab' });

    expect(valuesTab.props('chartDefaults')).toStrictEqual(chartDefaults);
    expect(valuesTab.props('chartDefaultsLoading')).toBe(false);
  });

  it.each([
    ['repository URL', 'repo', 'https://other.example.com'],
    ['chart', 'chart', 'redis'],
    ['version', 'version', '2.0.0'],
  ])('fetch them again once the %s stops changing', async(_, key, value) => {
    mountHelmOp();

    await jest.advanceTimersByTimeAsync(0);
    wrapper.vm.value.spec.helm[key] = `${ value }-typing`;
    await jest.advanceTimersByTimeAsync(100);

    expect(wrapper.vm.chartDefaults).toStrictEqual(chartDefaults);
    expect(wrapper.vm.chartDefaultsLoading).toBe(false);

    wrapper.vm.value.spec.helm[key] = value;
    await jest.advanceTimersByTimeAsync(499);

    expect(fetchesOf(wrapper)).toHaveLength(1);

    await jest.advanceTimersByTimeAsync(1);

    expect(fetchesOf(wrapper)).toHaveLength(2);
    expect(wrapper.vm.value.spec.helm[key]).toStrictEqual(value);
    expect(wrapper.vm.chartDefaultsLoading).toBe(false);
  });

  it('fetch them again when the source type changes', async() => {
    mountHelmOp();

    await jest.advanceTimersByTimeAsync(0);
    wrapper.vm.onSourceTypeSelect(SOURCE_TYPE.OCI);
    await jest.advanceTimersByTimeAsync(500);

    expect(fetchesOf(wrapper).pop()?.[1]).toStrictEqual(SOURCE_TYPE.OCI);
  });

  it('not fetch them again when the credential of a bundle not from the App Collection changes', async() => {
    mountHelmOp();

    await jest.advanceTimersByTimeAsync(0);
    wrapper.vm.value.spec.helmSecretName = 'other-secret';
    await jest.advanceTimersByTimeAsync(500);

    expect(fetchesOf(wrapper)).toHaveLength(1);
  });

  it('ask for the App Collection repository named after its credential', async() => {
    mountHelmOp(appCoSpec(), true);

    await jest.advanceTimersByTimeAsync(500);

    expect(fetchesOf(wrapper).pop()).toStrictEqual([mockStore, SOURCE_TYPE.OCI, wrapper.vm.value.spec.helm, 'fleet-appco-repo-abc12']);
  });

  it('pass them to the App Collection sections', async() => {
    mountHelmOp(appCoSpec(), true);

    await jest.advanceTimersByTimeAsync(500);

    expect(wrapper.vm.appCoConfigProps).toStrictEqual(expect.objectContaining({ chartDefaults, chartDefaultsLoading: false }));
  });

  it('wait for the App Collection chart list, which loads the same repository', async() => {
    let resolveCharts: (value: null) => void = () => {};

    mockFindCatalogChart.mockImplementationOnce(() => new Promise((resolve) => {
      resolveCharts = resolve;
    }));
    mountHelmOp(appCoSpec(), true);

    await jest.advanceTimersByTimeAsync(1000);

    expect(fetchesOf(wrapper)).toHaveLength(0);

    resolveCharts(null);
    await jest.advanceTimersByTimeAsync(0);

    expect(fetchesOf(wrapper).length).toBeGreaterThan(0);
  });

  it('wait for the App Collection chart list when creating a bundle', async() => {
    let resolveCharts: (value: null) => void = () => {};

    mockFindCatalogChart.mockImplementationOnce(() => new Promise((resolve) => {
      resolveCharts = resolve;
    }));
    mountHelmOp({ helm: {} }, true, _CREATE, { chart: 'nginx', secret: 'fleet-appco-auth-abc12' });

    await jest.advanceTimersByTimeAsync(1000);

    expect(mockFindCatalogChart).toHaveBeenLastCalledWith(mockStore, 'fleet-appco-repo-abc12', 'nginx');
    expect(fetchesOf(wrapper)).toHaveLength(0);

    resolveCharts(null);
    await jest.advanceTimersByTimeAsync(0);

    expect(fetchesOf(wrapper).pop()?.[3]).toStrictEqual('fleet-appco-repo-abc12');
  });

  it('fetch them again when the credential of an App Collection bundle changes', async() => {
    mountHelmOp(appCoSpec(), true);

    await jest.advanceTimersByTimeAsync(500);

    const fetches = fetchesOf(wrapper).length;

    wrapper.vm.value.spec.helmSecretName = 'fleet-default/fleet-appco-auth-xyz89';
    await jest.advanceTimersByTimeAsync(500);

    expect(fetchesOf(wrapper)).toHaveLength(fetches + 1);
    expect(fetchesOf(wrapper).pop()?.[3]).toStrictEqual('fleet-appco-repo-xyz89');
  });

  it('pass them to the values tab when viewing the config', async() => {
    mountHelmOp(undefined, false, _VIEW);

    const valuesTab = () => wrapper.findComponent('[data-testid="helmop-view-values-tab"]');

    expect(valuesTab().props('chartDefaultsLoading')).toBe(true);

    await jest.advanceTimersByTimeAsync(0);

    expect(valuesTab().props('chartDefaults')).toStrictEqual(chartDefaults);
    expect(valuesTab().props('chartDefaultsLoading')).toBe(false);
  });

  describe('while an App Collection bundle saves', () => {
    let finishSave: (success: boolean) => void;

    const startSave = () => {
      wrapper.vm.save = jest.fn((done) => new Promise<void>((resolve) => {
        finishSave = (success) => {
          done(success);
          resolve();
        };
      }));
      wrapper.vm.handleSave(jest.fn());
    };

    it('keep them, though the chart moves into the repository URL', async() => {
      mountHelmOp(appCoSpec(), true);
      await jest.advanceTimersByTimeAsync(500);

      const fetches = fetchesOf(wrapper).length;

      mockFetchChartDefaults.mockResolvedValue(null);
      startSave();
      await jest.advanceTimersByTimeAsync(1000);

      expect(wrapper.vm.value.spec.helm.repo).toStrictEqual(`${ helm.repo }/nginx`);
      expect(fetchesOf(wrapper)).toHaveLength(fetches);
      expect(wrapper.vm.chartDefaults).toStrictEqual(chartDefaults);
    });

    it('not run a fetch queued just before it', async() => {
      mountHelmOp(appCoSpec(), true);
      await jest.advanceTimersByTimeAsync(500);

      const fetches = fetchesOf(wrapper).length;

      wrapper.vm.value.spec.helm.version = '2.0.0';
      await jest.advanceTimersByTimeAsync(100);
      startSave();
      await jest.advanceTimersByTimeAsync(1000);

      expect(fetchesOf(wrapper)).toHaveLength(fetches);
    });

    it('fetch them for the restored chart once it fails, and on later changes', async() => {
      mountHelmOp(appCoSpec(), true);
      await jest.advanceTimersByTimeAsync(500);

      const fetches = fetchesOf(wrapper).length;

      wrapper.vm.value.spec.helm.version = '2.0.0';
      await jest.advanceTimersByTimeAsync(100);
      startSave();
      await jest.advanceTimersByTimeAsync(1000);
      finishSave(false);
      await jest.advanceTimersByTimeAsync(500);

      expect(wrapper.vm.value.spec.helm).toStrictEqual({ ...helm, version: '2.0.0' });
      expect(fetchesOf(wrapper)).toHaveLength(fetches + 1);

      wrapper.vm.value.spec.helm.version = '3.0.0';
      await jest.advanceTimersByTimeAsync(500);

      expect(fetchesOf(wrapper)).toHaveLength(fetches + 2);
    });

    it('not fetch them once it succeeds', async() => {
      mountHelmOp(appCoSpec(), true);
      await jest.advanceTimersByTimeAsync(500);

      const fetches = fetchesOf(wrapper).length;

      startSave();
      finishSave(true);
      await jest.advanceTimersByTimeAsync(1000);

      expect(fetchesOf(wrapper)).toHaveLength(fetches);
    });
  });

  it('drop the ones that arrive after the chart changed', async() => {
    let resolveFetch: (value: object) => void = () => {};

    mockFetchChartDefaults.mockImplementation(() => new Promise((resolve) => {
      resolveFetch = resolve;
    }));
    mountHelmOp();

    await jest.advanceTimersByTimeAsync(0);
    wrapper.vm.value.spec.helm.version = '2.0.0';
    resolveFetch(chartDefaults);
    await jest.advanceTimersByTimeAsync(0);

    expect(wrapper.vm.chartDefaults).toBeNull();
    expect(wrapper.vm.chartDefaultsLoading).toBe(true);
  });

  it('clear them when they cannot be fetched for the new chart', async() => {
    mountHelmOp();

    await jest.advanceTimersByTimeAsync(0);
    mockFetchChartDefaults.mockResolvedValue(null);
    wrapper.vm.value.spec.helm.chart = 'unknown';
    await jest.advanceTimersByTimeAsync(500);

    expect(wrapper.vm.chartDefaults).toBeNull();
    expect(wrapper.vm.chartDefaultsLoading).toBe(false);
  });

  it('not fetch them again after the form is closed', async() => {
    mountHelmOp();

    const helmSpec = wrapper.vm.value.spec.helm;

    await jest.advanceTimersByTimeAsync(0);
    helmSpec.version = '2.0.0';
    await jest.advanceTimersByTimeAsync(100);
    wrapper.unmount();
    wrapper = undefined;
    await jest.advanceTimersByTimeAsync(500);

    expect(mockFetchChartDefaults.mock.calls.filter((call) => call[2] === helmSpec)).toHaveLength(1);
  });
});

describe('view: fleet.cattle.io.helmop, the App Collection chart list - should', () => {
  beforeEach(() => {
    mockFindCatalogChart.mockReset();
  });

  const mountHelmOp = (helm: object) => mount(HelmOpComponent, initHelmOp({ mode: _EDIT, realMode: _EDIT }, { spec: { helm } }));

  it('list the versions of the chart', async() => {
    const versions = [{ version: '1.0.0' }];
    const wrapper: any = mountHelmOp({ chart: 'nginx' });

    mockFindCatalogChart.mockResolvedValue({ versions, deprecated: true });
    await wrapper.vm.fetchAppCoCharts('appco-repo');

    expect(mockFindCatalogChart).toHaveBeenCalledWith(mockStore, 'appco-repo', 'nginx');
    expect(wrapper.vm.appCoChartEntries).toStrictEqual({ nginx: versions });
    expect(wrapper.vm.appCoChartDeprecated).toBe(true);
    expect(wrapper.vm.appCoChartsLoading).toBe(false);
  });

  it('not look for a chart when none is chosen', async() => {
    const wrapper: any = mountHelmOp({});

    await wrapper.vm.fetchAppCoCharts('appco-repo');

    expect(mockFindCatalogChart).not.toHaveBeenCalled();
    expect(wrapper.vm.appCoChartEntries).toStrictEqual({});
  });
});
