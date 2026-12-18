import { mount, shallowMount, VueWrapper } from '@vue/test-utils';
import { NORMAN, SECRET } from '@shell/config/types';
import { _CREATE, _EDIT, _VIEW } from '@shell/config/query-params';
import rke2 from '@shell/edit/provisioning.cattle.io.cluster/rke2.vue';
import SelectCredential from '@shell/edit/provisioning.cattle.io.cluster/SelectCredential.vue';
import { get } from '@shell/utils/object';
import { rke2TestTable } from './utils/rke2-test-data';
import {
  RKE2_INGRESS_NGINX, INGRESS_CONTROLLER, INGRESS_NGINX, TRAEFIK, INGRESS_NONE, RKE2_TRAEFIK, mergeExtensionSectionProps
} from '@shell/edit/provisioning.cattle.io.cluster/shared';

jest.mock('@shell/edit/provisioning.cattle.io.cluster/shared', () => ({
  RETENTION_DEFAULT:           5,
  RKE2_INGRESS_NGINX:          'rke2-ingress-nginx',
  RKE2_TRAEFIK:                'rke2-traefik',
  INGRESS_NGINX:               'ingress-nginx',
  INGRESS_CONTROLLER:          'ingress-controller',
  TRAEFIK:                     'traefik',
  HARVESTER:                   'harvester',
  INGRESS_DUAL:                'dual',
  INGRESS_NONE:                'none',
  INGRESS_OPTIONS:             [],
  INGRESS_MIGRATION_DOCS_LINK: 'mock-link',
  mergeExtensionSectionProps:  jest.fn((defaultProps) => defaultProps),
}));

/**
 * DISCLAIMER ***************************************************************************************
 * Declarations should not be done outside the tests!!
 * This component is overwhelming for test and requires too much initialization.
 * In this way the tests are more readable and we can avoid annoying repetitions.
 ****************************************************************************************************
 */
const defaultStubs = {
  CruResource:              { template: '<div><slot></slot></div>' }, // Required to render the slot content
  Banner:                   true,
  LabeledSelect:            true,
  ACE:                      true,
  AgentEnv:                 true,
  AgentConfiguration:       true,
  ArrayList:                true,
  ArrayListGrouped:         true,
  BadgeState:               true,
  Checkbox:                 true,
  ClusterMembershipEditor:  true,
  ClusterAppearance:        true,
  DrainOptions:             true,
  LabeledInput:             true,
  Labels:                   true,
  Loading:                  true,
  MachinePool:              true,
  MatchExpressions:         true,
  NameNsDescription:        true,
  Questions:                true,
  RadioGroup:               true,
  RegistryConfigs:          true,
  RegistryMirrors:          true,
  S3Config:                 true,
  SelectCredential:         true,
  SelectOrCreateAuthSecret: true,
  Tab:                      true,
  Tabbed:                   true,
  UnitInput:                true,
  YamlEditor:               true,
  MemberRoles:              true,
  Basics:                   true,
  Etcd:                     true,
  Networking:               true,
  Upgrade:                  true,
  Registries:               true,
  AddOnConfig:              true,
  Advanced:                 true
};

const mockAgentArgs = { 'cloud-provider-name': { options: [], profile: { options: [{ anything: 'yes' }] } } };

const defaultGetters = {
  currentStore:                      () => 'current_store',
  'management/schemaFor':            jest.fn(),
  'current_store/all':               jest.fn(),
  'i18n/t':                          jest.fn(),
  'i18n/withFallback':               jest.fn(),
  'plugins/cloudProviderForDriver':  jest.fn(),
  'customization/getPreviewCluster': jest.fn(),
};

const defaultMocks = {
  $fetchState: { pending: false },
  $route:      {
    name:  'anything',
    query: { AS: 'yaml' },
  },
};

const defaultSpec: {
  rkeConfig: { etcd: { disableSnapshots: boolean }, dataDirectories?: { k8sDistro: string } },
  chartValues: Record<string, any>,
} = {
  rkeConfig:   { etcd: { disableSnapshots: false } },
  chartValues: {},
};

// rke2.vue is a plain-JS SFC. The members below are its own, but vue-tsc resolves them
// to `never` on the instance type, so they are reached through a typed view.
type Rke2Vm = {
  initSpecs: () => Promise<void>,
  _doSaveOverride: (done: () => void) => Promise<void>,
  chartVersionKey: (chart: string) => string,
  applyChartValues: (rkeConfig: Record<string, any>) => void,
  machinePools: { drainBeforeDelete: boolean }[],
};

const rke2Vm = (wrapper: VueWrapper<any>) => wrapper.vm as Rke2Vm;

describe('component: rke2', () => {
  /**
   * DISCLAIMER ***************************************************************************************
   * Logs are prevented to avoid polluting the test output.
   ****************************************************************************************************
  */
  // eslint-disable-next-line jest/no-hooks
  beforeEach(() => {
    jest.spyOn(console, 'log').mockImplementation(() => { });
  });

  it.each([
    ['custom', true],
    ['anything else', false] // without proper data, machine pool is always not present
  ])('should allow creation of RKE2 cluster with provider %p if pool machines are missing (%p)', (provider, result) => {
    const k8s = 'v1.25.0+rke2r1';
    const wrapper = mount(rke2, {
      props: {
        mode:  _CREATE,
        value: {
          spec: {
            ...defaultSpec,
            kubernetesVersion: k8s,

          },
          agentConfig: { 'cloud-provider-name': 'any' }
        },
        selectedVersion: { agentArgs: mockAgentArgs },
        provider,
      },

      global: {
        mocks: {
          ...defaultMocks,
          $store:     { dispatch: () => jest.fn(), getters: defaultGetters },
          $extension: { getDynamic: jest.fn(() => undefined ) }
        },

        stubs: defaultStubs,
      },
    });

    expect((wrapper.vm as any).validationPassed).toBe(result);
  });

  it('should allow creation of K3 clusters if pool machines are missing', () => {
    const k8s = 'v1.25.0+k3s1';
    const wrapper = mount(rke2, {
      props: {
        mode:  _CREATE,
        value: {
          spec: {
            ...defaultSpec,
            kubernetesVersion: k8s
          },
          agentConfig: { 'cloud-provider-name': 'any' }
        },
        provider: 'custom'
      },

      data: () => ({ credentialId: 'I am authenticated' }),

      global: {
        mocks: {
          ...defaultMocks,
          $store:     { dispatch: () => jest.fn(), getters: defaultGetters },
          $extension: { getDynamic: jest.fn(() => undefined ) },
        },

        stubs: defaultStubs,
      },
    });

    expect((wrapper.vm as any).validationPassed).toBe(true);
  });

  it('should initialize machine pools with drain before delete true', async() => {
    const k8s = 'v1.25.0+k3s1';
    const wrapper = mount(rke2, {
      props: {
        mode:  _CREATE,
        value: {
          spec: {
            ...defaultSpec,
            kubernetesVersion: k8s
          },
          agentConfig: { 'cloud-provider-name': 'any' }
        },
        provider: 'custom'
      },

      data: () => ({ credentialId: 'I am authenticated' }),

      global: {
        mocks: {
          ...defaultMocks,
          $store:     { dispatch: () => jest.fn(), getters: defaultGetters },
          $extension: { getDynamic: jest.fn(() => undefined ) },
        },

        stubs: defaultStubs,
      },
    });

    const rkeVm = rke2Vm(wrapper);

    await rkeVm.initSpecs();

    rkeVm.machinePools.forEach((p) => expect(p.drainBeforeDelete).toBe(true));
  });

  it('should set distro root directory from k8sDistro on a Harvester cluster creation on save override (_doSaveOverride)', async() => {
    const k8s = 'v1.25.0+k3s1';

    const HARVESTER = 'harvester';
    const HARVESTER_CLOUD_PROVIDER = 'harvester-cloud-provider';

    const newSpec = Object.assign({}, defaultSpec);

    newSpec.rkeConfig.dataDirectories = { k8sDistro: 'my-k8s-distro-path' };

    const wrapper = mount(rke2, {
      props: {
        mode:  _CREATE,
        value: {
          spec: {
            ...newSpec,
            kubernetesVersion: k8s
          },
          metadata:    { name: 'cluster-name' },
          agentConfig: { 'cloud-provider-name': HARVESTER }
        },
        provider: 'custom'
      },

      data: (() => ({
        credentialId: 'I am authenticated',
        credential:   { decodedData: { clusterId: 'some-cluster-id' } },
      })) as any,

      global: {
        mocks: {
          ...defaultMocks,
          $store: {
            // mock secret creation on "createKubeconfigSecret"
            dispatch: (action: any, opts: any) => {
              if (action === 'management/create' && opts.type === SECRET) {
                return { save: () => jest.fn };
              } else {
                return jest.fn();
              }
            },
            getters: defaultGetters
          },
          $extension: { getDynamic: jest.fn(() => undefined ) },
        },

        stubs: defaultStubs,
      },
    });

    (wrapper.vm as any).machinePools = [];

    // we need to mock the "save" method from the create-edit-view-mixin
    // otherwise we get console errors
    // jest.spyOn(wrapper.vm, 'save').mockImplementation();

    const rkeVm = rke2Vm(wrapper);

    await rkeVm._doSaveOverride(jest.fn());
    const chartKey = rkeVm.chartVersionKey(HARVESTER_CLOUD_PROVIDER);

    const cloudConfigPath = get(wrapper.vm.userChartValues, `${ chartKey }.cloudConfigPath`);

    expect(cloudConfigPath).toStrictEqual('my-k8s-distro-path/etc/config-files/cloud-provider-config');
  });

  // TODO: Complete test after implementing fetch https://github.com/rancher/dashboard/issues/9322
  // eslint-disable-next-line jest/no-disabled-tests
  describe.skip('should initialize agent configuration values', () => {
    it('adding default values if none', async() => {
      const wrapper = shallowMount(rke2, {
        props: {
          mode:  'create',
          value: {
            spec:        { ...defaultSpec },
            agentConfig: { 'cloud-provider-name': 'any' }
          },
          provider: 'custom'
        },

        global: {
          mocks: {
            ...defaultMocks,
            $store: {
              getters:  defaultGetters,
              dispatch: {
                'management/request': jest.fn(),
                'management/find':    jest.fn(),
                'management/findAll': () => ([]),
              }
            },
            $extension: { getDynamic: jest.fn(() => undefined ) },
          },

          stubs: defaultStubs,
        },
      });
      const defaultAgentConfig = {
        clusterAgentDeploymentCustomization: {
          overrideAffinity:             {},
          appendTolerations:            [],
          overrideResourceRequirements: {}
        },
        fleetAgentDeploymentCustomization: {
          overrideAffinity:             {},
          appendTolerations:            [],
          overrideResourceRequirements: {}
        }
      };

      // Setting RKE to avoid calls
      wrapper.setData({ rke2Versions: [] });

      // await rke2.fetch.call(wrapper.vm);

      expect(wrapper.props().value.spec).toContain(defaultAgentConfig);
    });

    it('should display agent configuration tab', async() => {
      const wrapper = shallowMount(rke2, {
        props: {
          mode:  'create',
          value: {
            spec:        { ...defaultSpec },
            agentConfig: { 'cloud-provider-name': 'any' }
          },
          provider: 'custom'
        },

        global: {
          mocks: {
            ...defaultMocks,
            $store: {
              getters:  defaultGetters,
              dispatch: {
                'management/request': jest.fn(),
                'management/find':    jest.fn(),
                'management/findAll': () => ([]),
              }
            },
            $extension: { getDynamic: jest.fn(() => undefined ) },
          },

          stubs: defaultStubs,
        },
      });
      const agent = wrapper.find('[data-testid="rke2-cluster-agent-config"]');

      // Setting RKE to avoid calls
      wrapper.setData({ rke2Versions: [] });

      await rke2.fetch.call(wrapper.vm);

      expect(agent.element).toBeDefined();
    });
  });

  it('should filter out the azure cloud provider option', () => {
    const wrapper = mount(rke2, {
      props: {
        mode:  _CREATE,
        value: {
          spec: {
            ...defaultSpec,
            kubernetesVersion: 'v1.28.0+rke2r1'
          },
          agentConfig: { 'cloud-provider-name': 'amazon' }
        },
        provider: 'custom'
      },
      computed: {
        ...rke2.computed,
        agentArgs: () => ({
          'cloud-provider-name': {
            options: [
              'azure',
              'amazon'
            ]
          }
        })
      },
      global: {
        mocks: {
          ...defaultMocks,
          $store:     { dispatch: () => jest.fn(), getters: defaultGetters },
          $extension: { getDynamic: jest.fn(() => undefined ) },
        },
        stubs: defaultStubs
      }
    });

    const options = (wrapper.vm as any).cloudProviderOptions;

    expect(options.find((o: any) => o.value === 'azure')).toBeUndefined();
    expect(options.find((o: any) => o.value === 'amazon')).toBeDefined();
  });

  it.each(rke2TestTable)('should preserve valid user-supplied chart values', (chartValues, expected) => {
    const wrapper = mount(rke2, {
      props: {
        mode:  _CREATE,
        value: {
          spec: {
            ...defaultSpec,
            chartValues,
            kubernetesVersion: 'v1.32.3+rke2r1',
            rkeConfig:         {
              machineGlobalConfig: {
                cni:                   'calico',
                'disable-kube-proxy':  false,
                'etcd-expose-metrics': false
              },
            }
          },
          agentConfig: { 'cloud-provider-name': 'any' }
        },
        provider: 'custom'
      },
      data: (() => ({
        credentialId:    'I am authenticated',
        userChartValues: chartValues,
      })) as any,

      global: {
        mocks: {
          ...defaultMocks,
          $store:     { dispatch: () => jest.fn(), getters: defaultGetters },
          $extension: { getDynamic: jest.fn(() => undefined ) },
        },

        stubs: defaultStubs,
      },
    });

    // rke2Versions is owned by the useKubernetesVersions composable (exposed via setup()), not
    // component data - the `data` mount option / wrapper.setData() only reach `$data`, so it has
    // to be seeded directly through the instance proxy instead.
    (wrapper.vm as any).rke2Versions = [
      {
        id:                      'v1.32.3+rke2r1',
        type:                    'release',
        links:                   { self: 'https://127.0.0.1:8005/v1-rke2-release/releases/v1.32.3+rke2r1' },
        version:                 'v1.32.3+rke2r1',
        minChannelServerVersion: 'v2.11.0-alpha1',
        maxChannelServerVersion: 'v2.11.99',
        serverArgs:              {},
        agentArgs:               {},
        featureVersions:         { 'encryption-key-rotation': '2.0.0' },
        charts:                  {
          'rke2-ingress-nginx': {
            repo:    'rancher-rke2-charts',
            version: '4.12.100'
          },
          'rke2-metrics-server': {
            repo:    'rancher-rke2-charts',
            version: '3.12.200'
          },
          'rke2-traefik': {}
        }
      }
    ];

    rke2Vm(wrapper).applyChartValues(wrapper.vm.value.spec.rkeConfig);

    expect(wrapper.vm.value.spec.rkeConfig.chartValues).toStrictEqual(expected);
  });

  describe('should correctly update NGINX configuration', () => {
    const k8sVersion = 'v1.25.0+rke2r1';
    const createWrapper = (mode = _EDIT) => {
      return shallowMount(rke2, {
        props: {
          mode,
          value: {
            spec: {
              ...defaultSpec,
              rkeConfig: {
                machineGlobalConfig:   {},
                chartValues:           {},
                upgradeStrategy:       {},
                dataDirectories:       {},
                machineSelectorConfig: []
              },
              kubernetesVersion: k8sVersion,
            },
            agentConfig: {}
          },
          provider: 'custom',
        },
        global: {
          mocks: {
            ...defaultMocks,
            $store:     { dispatch: () => jest.fn(), getters: defaultGetters },
            $extension: { getDynamic: jest.fn(() => undefined ) },
          },
          stubs: defaultStubs,
        },
      });
    };
    const mockCharts = {
      [RKE2_INGRESS_NGINX]: {},
      [RKE2_TRAEFIK]:       {}
    };

    it('should set ingress-controller to traefik by default for new clusters', async() => {
      const wrapper = createWrapper(_CREATE);

      (wrapper.vm as any).rke2Versions = [{
        id:         k8sVersion,
        version:    k8sVersion,
        serverArgs: { disable: { options: [RKE2_INGRESS_NGINX] } },
        charts:     mockCharts
      }];

      // The traefik default is set by the `selectedVersion` watcher (via initServerAgentArgs), which
      // Vue flushes on the next tick rather than synchronously.
      await wrapper.vm.$nextTick();

      expect(wrapper.vm.value.spec.rkeConfig.machineGlobalConfig[INGRESS_CONTROLLER]).toBe(TRAEFIK);
    });

    it('should set ingress-controller to None on version change when nginx is not supported', async() => {
      const wrapper = createWrapper();
      const newVersion = 'v1.26.0+rke2r1';

      (wrapper.vm as any).rke2Versions = [{
        id:         k8sVersion,
        version:    k8sVersion,
        serverArgs: { disable: { options: [] } },
        charts:     mockCharts
      },
      {
        id:         newVersion,
        version:    newVersion,
        serverArgs: { disable: { options: [] } },
        charts:     mockCharts
      }];
      wrapper.vm.value.spec.kubernetesVersion = newVersion;
      (wrapper.vm as any).handleKubernetesChange(newVersion);
      expect(wrapper.vm.value.spec.rkeConfig.machineGlobalConfig[INGRESS_CONTROLLER]).toBe(INGRESS_NONE);
    });

    it('should set ingress-controller to ingress-nginx on change when nginx is supported and not disabled', () => {
      const wrapper = createWrapper();

      (wrapper.vm as any).rke2Versions = [{
        id:         k8sVersion,
        version:    k8sVersion,
        serverArgs: { disable: { options: [RKE2_INGRESS_NGINX] } },
        charts:     mockCharts
      }];

      (wrapper.vm as any).handleEnabledSystemServicesChanged([]);

      expect(wrapper.vm.value.spec.rkeConfig.machineGlobalConfig[INGRESS_CONTROLLER]).toBe(INGRESS_NGINX);
    });

    it('should set ingress-controller to None when nginx is supported but disabled', () => {
      const wrapper = createWrapper();

      (wrapper.vm as any).rke2Versions = [{
        id:         k8sVersion,
        version:    k8sVersion,
        serverArgs: { disable: { options: [RKE2_INGRESS_NGINX] } },
        charts:     mockCharts
      }];

      (wrapper.vm as any).handleEnabledSystemServicesChanged([RKE2_INGRESS_NGINX]);

      expect(wrapper.vm.value.spec.rkeConfig.machineGlobalConfig[INGRESS_CONTROLLER]).toBe(INGRESS_NONE);
    });

    it('should set ingress-controller for existing cluster to None when nginx is not supported', () => {
      const wrapper = createWrapper();

      (wrapper.vm as any).rke2Versions = [{
        id:         k8sVersion,
        version:    k8sVersion,
        serverArgs: { disable: { options: [] } },
        charts:     mockCharts
      }];

      (wrapper.vm as any).handleEnabledSystemServicesChanged([]);

      expect(wrapper.vm.value.spec.rkeConfig.machineGlobalConfig[INGRESS_CONTROLLER]).toBe(INGRESS_NONE);
    });

    it('should correctly update disable list in serverConfig', () => {
      const wrapper = createWrapper();

      (wrapper.vm as any).rke2Versions = [{
        id:         k8sVersion,
        version:    k8sVersion,
        serverArgs: { disable: { options: [RKE2_INGRESS_NGINX] } },
        charts:     mockCharts
      }];
      const disabledServices = ['other-service'];

      (wrapper.vm as any).handleEnabledSystemServicesChanged(disabledServices);

      expect(wrapper.vm.value.spec.rkeConfig.machineGlobalConfig.disable).toStrictEqual(disabledServices);
    });

    it('should set ingress-controller to ingress-nginx on version change when nginx is supported', async() => {
      const wrapper = createWrapper();
      const newVersion = 'v1.26.0+rke2r1';

      (wrapper.vm as any).rke2Versions = [
        {
          id:         k8sVersion,
          version:    k8sVersion,
          serverArgs: { disable: { options: [RKE2_INGRESS_NGINX] } },
          charts:     mockCharts
        },
        {
          id:         newVersion,
          version:    newVersion,
          serverArgs: { disable: { options: [RKE2_INGRESS_NGINX] } },
          charts:     mockCharts
        }
      ];

      wrapper.vm.value.spec.kubernetesVersion = newVersion;
      (wrapper.vm as any).handleKubernetesChange(newVersion);

      expect(wrapper.vm.value.spec.rkeConfig.machineGlobalConfig[INGRESS_CONTROLLER]).toBe(INGRESS_NGINX);
    });

    it('should drop the rke2 ingress-controller setting when switching to a k3s version while creating', () => {
      const wrapper = createWrapper(_CREATE);
      const k3sVersion = 'v1.26.0+k3s1';

      wrapper.vm.value.spec.rkeConfig.machineGlobalConfig[INGRESS_CONTROLLER] = TRAEFIK;
      wrapper.vm.value.isK3s = true;
      wrapper.vm.value.spec.kubernetesVersion = k3sVersion;
      (wrapper.vm as any).handleKubernetesChange(k3sVersion);

      expect(wrapper.vm.value.spec.rkeConfig.machineGlobalConfig[INGRESS_CONTROLLER]).toBeUndefined();
    });

    it('should leave the ingress-controller setting of an existing k3s cluster alone', () => {
      const wrapper = createWrapper(_EDIT);
      const k3sVersion = 'v1.26.0+k3s1';

      wrapper.vm.value.spec.rkeConfig.machineGlobalConfig[INGRESS_CONTROLLER] = TRAEFIK;
      wrapper.vm.value.isK3s = true;
      wrapper.vm.value.spec.kubernetesVersion = k3sVersion;
      (wrapper.vm as any).handleKubernetesChange(k3sVersion);

      expect(wrapper.vm.value.spec.rkeConfig.machineGlobalConfig[INGRESS_CONTROLLER]).toBe(TRAEFIK);
    });

    it.each([
      [_CREATE, 'v1.37.0+rke2r1', INGRESS_NGINX, true],
      [_EDIT, 'v1.37.0+rke2r1', INGRESS_NGINX, true],
      [_EDIT, 'v1.38.0+rke2r1', INGRESS_NGINX, true],
      [_EDIT, 'v1.36.0+rke2r1', INGRESS_NGINX, false],
      [_EDIT, 'v1.37.0+rke2r1', TRAEFIK, false],
      [_EDIT, 'v1.37.0+rke2r1', [INGRESS_NGINX, TRAEFIK], false],
      [_EDIT, 'v1.37.0+rke2r1', INGRESS_NONE, false],
    ])('restricts standalone nginx for %s at %s with controller %p: %p', (mode, version, controller, expected) => {
      const wrapper = createWrapper(mode as string);

      wrapper.vm.value.spec.kubernetesVersion = version as string;
      wrapper.vm.value.spec.rkeConfig.machineGlobalConfig[INGRESS_CONTROLLER] = controller;

      expect((wrapper.vm as any).ingressNginxUnsupported).toBe(expected);
    });
  });

  describe('method: showIpv6Warning', () => {
    const createWrapper = ({ mode = _CREATE, dispatch = jest.fn() } = {}) => {
      return shallowMount(rke2, {
        props: {
          mode,
          value: {
            spec: {
              ...defaultSpec,
              rkeConfig: {
                ...defaultSpec.rkeConfig,
                networking: { stackPreference: 'ipv6' }
              }
            },
            agentConfig: { 'cloud-provider-name': 'any' }
          },
          provider: 'custom'
        },
        global: {
          mocks: {
            ...defaultMocks,
            $store:     { dispatch, getters: defaultGetters },
            $extension: { getDynamic: jest.fn(() => undefined ) },
          },
          stubs: defaultStubs,
        },
      });
    };

    it('should not show modal when mode is not create', async() => {
      const dispatch = jest.fn();
      const wrapper = createWrapper({ mode: _EDIT, dispatch });

      (wrapper.vm as any).machinePools = [{ id: 'pool1' }];

      await (wrapper.vm as any).showIpv6Warning();

      expect(dispatch).toHaveBeenCalledTimes(0);
    });

    it('should not show modal when networking values are valid', async() => {
      const dispatch = jest.fn();
      const wrapper = createWrapper({ dispatch });

      (wrapper.vm as any).machinePools = [{ id: 'pool1' }];

      Object.defineProperty(wrapper.vm, 'selectedVersion', { get: () => ({ label: 'v1.30.0+rke2r1' }) });
      Object.defineProperty(wrapper.vm, 'hasOnlyIpv6Pools', { get: () => true });
      Object.defineProperty(wrapper.vm, 'hasDualStackPools', { get: () => false });

      wrapper.vm.value.spec.rkeConfig.networking.stackPreference = 'ipv6';
      wrapper.vm.value.spec.rkeConfig.machineGlobalConfig['flannel-ipv6-masq'] = true;
      wrapper.vm.value.spec.rkeConfig.machineGlobalConfig['cluster-cidr'] = '2001:db8::/64';
      wrapper.vm.value.spec.rkeConfig.machineGlobalConfig['service-cidr'] = '2001:db8:1::/112';

      await (wrapper.vm as any).showIpv6Warning();

      expect(dispatch).toHaveBeenCalledTimes(0);
    });

    it('should show modal with all relevant warnings for invalid ipv6 settings', async() => {
      const dispatch = jest.fn((_action, payload) => {
        payload.componentProps.confirm(true);
      });
      const wrapper = createWrapper({ dispatch });

      (wrapper.vm as any).machinePools = [{ id: 'pool1' }];

      Object.defineProperty(wrapper.vm, 'selectedVersion', { get: () => ({ label: 'v1.30.0+k3s1' }) });
      Object.defineProperty(wrapper.vm, 'hasOnlyIpv6Pools', { get: () => true });
      Object.defineProperty(wrapper.vm, 'hasDualStackPools', { get: () => false });

      wrapper.vm.value.spec.rkeConfig.networking.stackPreference = 'ipv4';
      wrapper.vm.value.spec.rkeConfig.machineGlobalConfig['flannel-ipv6-masq'] = false;
      wrapper.vm.value.spec.rkeConfig.machineGlobalConfig['cluster-cidr'] = '10.42.0.0/16';
      wrapper.vm.value.spec.rkeConfig.machineGlobalConfig['service-cidr'] = '10.43.0.0/16';

      await (wrapper.vm as any).showIpv6Warning();

      expect(dispatch).toHaveBeenCalledWith('cluster/promptModal', expect.objectContaining({
        component:      'Ipv6NetworkingDialog',
        componentProps: expect.objectContaining({
          isK3s:    true,
          warnings: [
            'cluster.rke2.modal.ipv6Warning.stackPrefInvalid',
            'cluster.rke2.modal.ipv6Warning.flannelMasqInvalid',
            'cluster.rke2.modal.ipv6Warning.cidrInvalidK3s'
          ]
        })
      }));
    });

    it('should reject when user cancels ipv6 warning modal', async() => {
      const dispatch = jest.fn((_action, payload) => {
        payload.componentProps.confirm(false);
      });
      const wrapper = createWrapper({ dispatch });

      (wrapper.vm as any).machinePools = [{ id: 'pool1' }];

      Object.defineProperty(wrapper.vm, 'hasOnlyIpv6Pools', { get: () => true });
      Object.defineProperty(wrapper.vm, 'hasDualStackPools', { get: () => false });

      wrapper.vm.value.spec.rkeConfig.networking.stackPreference = 'ipv4';
      wrapper.vm.value.spec.rkeConfig.machineGlobalConfig['cluster-cidr'] = '10.42.0.0/16';
      wrapper.vm.value.spec.rkeConfig.machineGlobalConfig['service-cidr'] = '10.43.0.0/16';

      await expect((wrapper.vm as any).showIpv6Warning()).rejects.toThrow('User Cancelled');
      expect(dispatch).toHaveBeenCalledWith('cluster/promptModal', expect.any(Object));
    });
  });

  describe('computed: canEditAsYaml', () => {
    it('should return false when isUpstreamCAPIProvider is true', () => {
      const vm = { isUpstreamCAPIProvider: true } as any;

      const canEditAsYaml = rke2.computed!.canEditAsYaml.call(vm);

      expect(canEditAsYaml).toBe(false);
    });

    it('should return true when isUpstreamCAPIProvider is false', () => {
      const vm = { isUpstreamCAPIProvider: false } as any;

      const canEditAsYaml = rke2.computed!.canEditAsYaml.call(vm);

      expect(canEditAsYaml).toBe(true);
    });
  });
  describe('computed: validationPassed (extension provisioning section)', () => {
    const baseVm = {
      hasMachinePools:            false,
      provider:                   'custom',
      machinePoolValidation:      {},
      addonConfigValidation:      {},
      isUpstreamCAPIProvider:     true,
      infrastructureClusterValid: true,
      provisioningClusterValid:   true,
      stackPreferenceError:       false,
    };

    it('should return true when provisioningClusterValid is true', () => {
      const vm = { ...baseVm } as any;

      const validationPassed = rke2.computed!.validationPassed.call(vm);

      expect(validationPassed).toBe(true);
    });

    it('should return false when provisioningClusterValid is false and isUpstreamCAPIProvider is true', () => {
      const vm = { ...baseVm, provisioningClusterValid: false } as any;

      const validationPassed = rke2.computed!.validationPassed.call(vm);

      expect(validationPassed).toBe(false);
    });

    it('should ignore provisioningClusterValid when isUpstreamCAPIProvider is false', () => {
      const vm = {
        ...baseVm, provisioningClusterValid: false, isUpstreamCAPIProvider: false
      } as any;

      const validationPassed = rke2.computed!.validationPassed.call(vm);

      expect(validationPassed).toBe(true);
    });
  });

  describe('methods: updateExtensionProvisioningSection', () => {
    it('should do nothing when the emitted value is not an object', () => {
      const originalValue = { spec: { foo: 'bar' } };
      const vm = { value: originalValue } as any;

      (rke2.methods as any).updateExtensionProvisioningSection.call(vm, null);

      expect(vm.value).toBe(originalValue);
      expect(vm.value).toStrictEqual({ spec: { foo: 'bar' } });
    });

    it('should assign the emitted value directly when there is no existing value', () => {
      const vm = { value: null } as any;
      const neu = { spec: { kubernetesVersion: 'v1.31.0+rke2r1' } };

      (rke2.methods as any).updateExtensionProvisioningSection.call(vm, neu);

      expect(vm.value).toBe(neu);
    });

    it('should merge the emitted value into the existing value, preserving the original reference', () => {
      const original = { spec: { kubernetesVersion: 'v1.30.0+rke2r1', existing: 'field' } };
      const vm = { value: original } as any;
      const neu = { spec: { kubernetesVersion: 'v1.31.0+rke2r1' } };

      (rke2.methods as any).updateExtensionProvisioningSection.call(vm, neu);

      expect(vm.value).toBe(original);
      expect(vm.value.spec.kubernetesVersion).toBe('v1.31.0+rke2r1');
      expect(vm.value.spec.existing).toBe('field');
    });
  });

  // Characterization tests written ahead of extracting Kubernetes-version resolution
  // (versionOptions/selectedVersion/chartVersions/defaultVersion/fetchK8sVersions/cloudProviderOptions)
  // into a composable.
  describe('kubernetes version resolution', () => {
    const version = (id: string, overrides: Record<string, any> = {}) => ({
      id, serverArgs: {}, agentArgs: {}, charts: {}, ...overrides
    });

    const baseVm = {
      mode:                        _CREATE,
      value:                       { spec: {} },
      liveValue:                   { spec: {} },
      agentConfig:                 {},
      showDeprecatedPatchVersions: true,
      rke2Versions:                [] as any[],
      k3sVersions:                 [] as any[],
      defaultRke2:                 '',
      defaultK3s:                  '',
      isHarvesterDriver:           false,
      $store:                      { getters: { 'i18n/t': (key: string) => key } },
      t:                           (key: string) => key,
    };

    describe('defaultVersion', () => {
      it('prefers the version matching the defaultRke2 setting when present among version options', () => {
        const vm = {
          ...baseVm,
          versionOptions: [{ value: 'v1.29.0+rke2r1' }, { value: 'v1.28.0+rke2r1' }],
          defaultRke2:    'v1.28.0+rke2r1',
          rke2Versions:   [],
        };

        expect((rke2.computed as any).defaultVersion.call(vm)).toBe('v1.28.0+rke2r1');
      });

      it('falls back to the first version option when defaultRke2 is not among the options', () => {
        const vm = {
          ...baseVm,
          versionOptions: [{ value: 'v1.29.0+rke2r1' }, { value: 'v1.28.0+rke2r1' }],
          defaultRke2:    'v1.99.0+rke2r1',
          rke2Versions:   [],
        };

        expect((rke2.computed as any).defaultVersion.call(vm)).toBe('v1.29.0+rke2r1');
      });

      it('prefers the first Harvester-compatible rke2 version when on the Harvester driver', () => {
        const vm = {
          ...baseVm,
          versionOptions:    [{ value: 'v1.29.0+rke2r1' }],
          defaultRke2:       '',
          isHarvesterDriver: true,
          rke2Versions:      [version('v1.20.0+rke2r1'), version('v1.25.0+rke2r1')],
        };

        expect((rke2.computed as any).defaultVersion.call(vm)).toBe('v1.25.0+rke2r1');
      });
    });

    describe('cloudProviderOptions', () => {
      const cpBaseVm = () => ({
        provider:                      'custom',
        agentConfig:                   {},
        isHarvesterExternalCredential: false,
        isHarvesterIncompatible:       false,
        $store:                        {
          getters: {
            'i18n/t':                         (key: string) => key,
            'i18n/withFallback':              (_key: string, _fallback: any, opt: string) => opt,
            'plugins/cloudProviderForDriver': () => undefined,
          },
        },
      });

      it('always excludes the azure option, even when the driver lists it', () => {
        const vm = { ...cpBaseVm(), agentArgs: { 'cloud-provider-name': { options: ['azure', 'amazon'] } } };

        const options = (rke2.computed as any).cloudProviderOptions.call(vm);

        expect(options.find((o: any) => o.value === 'azure')).toBeUndefined();
        expect(options.find((o: any) => o.value === 'amazon')).toBeDefined();
      });

      it('shows every non-azure option when there is no preferred provider', () => {
        const vm = { ...cpBaseVm(), agentArgs: { 'cloud-provider-name': { options: ['amazon', 'external', 'vsphere'] } } };

        const options = (rke2.computed as any).cloudProviderOptions.call(vm);

        expect(options.map((o: any) => o.value)).toStrictEqual(['', 'amazon', 'external', 'vsphere']);
      });

      it('only shows the default, preferred and external options when a preferred provider exists', () => {
        const base = cpBaseVm();
        const vm = {
          ...base,
          $store:    { getters: { ...base.$store.getters, 'plugins/cloudProviderForDriver': () => 'vsphere' } },
          agentArgs: { 'cloud-provider-name': { options: ['amazon', 'external', 'vsphere'] } },
        };

        const options = (rke2.computed as any).cloudProviderOptions.call(vm);

        expect(options.map((o: any) => o.value)).toStrictEqual(['', 'external', 'vsphere']);
      });

      it('disables the preferred option when the Harvester credential is external or incompatible', () => {
        const base = cpBaseVm();
        const vm = {
          ...base,
          isHarvesterIncompatible: true,
          $store:                  { getters: { ...base.$store.getters, 'plugins/cloudProviderForDriver': () => 'harvester' } },
          agentArgs:               { 'cloud-provider-name': { options: ['harvester', 'external'] } },
        };

        const options = (rke2.computed as any).cloudProviderOptions.call(vm);

        expect(options.find((o: any) => o.value === 'harvester').disabled).toBe(true);
      });

      it('prepends the current cloud provider as "(Current)" when it is not among the listed options', () => {
        const vm = {
          ...cpBaseVm(),
          agentConfig: { 'cloud-provider-name': 'legacy-provider' },
          agentArgs:   { 'cloud-provider-name': { options: ['amazon'] } },
        };

        const options = (rke2.computed as any).cloudProviderOptions.call(vm);

        expect(options[0]).toStrictEqual({ label: 'legacy-provider (Current)', value: 'legacy-provider' });
      });
    });
  });

  // fetchRke2Versions now lives in shell/composables/useKubernetesVersions.ts - see useKubernetesVersions.test.ts.

  // nodeTotals/hasRequiredNodes/unremovedMachinePools/hasOnlyIpv6Pools/hasDualStackPools/
  // removeMachinePool/machinePoolValidationChanged now live in
  // shell/composables/useMachinePools.ts - see useMachinePools.test.ts.

  // initRegistry/setRegistryConfig/updateConfigs/toggleCustomRegistry/handleRegistryHostChanged/
  // handleRegistrySecretChanged now live in shell/composables/useRegistryConfig.ts - see
  // useRegistryConfig.test.ts.

  // Characterization tests written ahead of extracting chart/addon value handling into a composable.
  describe('methods: getChartValue', () => {
    it('does nothing when there is no chart version entry for the chart', async() => {
      const dispatch = jest.fn();
      const vm: any = {
        chartVersions: {}, versionInfo: {}, userChartValues: {}, $store: { dispatch }, chartVersionKey: (n: string) => n,
      };

      await (rke2.methods as any).getChartValue.call(vm, 'rke2-ingress-nginx');

      expect(dispatch).not.toHaveBeenCalled();
    });

    it('fetches and stores version info, initializing empty user chart values', async() => {
      const versionInfo = { questions: [] };
      const dispatch = jest.fn().mockResolvedValue(versionInfo);
      const vm: any = {
        chartVersions:     { 'rke2-ingress-nginx': { repo: 'rke2-charts', version: '1.0.0' } },
        versionInfo:       {},
        failedAddonCharts: {},
        userChartValues:   {},
        $store:            { dispatch },
        chartVersionKey:   (n: string) => n,
      };

      await (rke2.methods as any).getChartValue.call(vm, 'rke2-ingress-nginx');

      expect(dispatch).toHaveBeenCalledWith('catalog/getVersionInfo', {
        repoType: 'cluster', repoName: 'rke2-charts', chartName: 'rke2-ingress-nginx', versionName: '1.0.0',
      });
      expect(vm.versionInfo['rke2-ingress-nginx']).toBe(versionInfo);
      expect(vm.userChartValues['rke2-ingress-nginx']).toStrictEqual({});
    });

    it('does not overwrite existing user chart values', async() => {
      const dispatch = jest.fn().mockResolvedValue({});
      const existing = { foo: 'bar' };
      const vm: any = {
        chartVersions:     { 'rke2-ingress-nginx': { repo: 'rke2-charts', version: '1.0.0' } },
        versionInfo:       {},
        failedAddonCharts: {},
        userChartValues:   { 'rke2-ingress-nginx': existing },
        $store:            { dispatch },
        chartVersionKey:   (n: string) => n,
      };

      await (rke2.methods as any).getChartValue.call(vm, 'rke2-ingress-nginx');

      expect(vm.userChartValues['rke2-ingress-nginx']).toBe(existing);
    });

    it('swallows dispatch errors without throwing', async() => {
      const dispatch = jest.fn().mockRejectedValue(new Error('network error'));
      const vm: any = {
        chartVersions:     { 'rke2-ingress-nginx': { repo: 'rke2-charts', version: '1.0.0' } },
        versionInfo:       {},
        failedAddonCharts: {},
        userChartValues:   {},
        $store:            { dispatch },
        chartVersionKey:   (n: string) => n,
      };

      await expect((rke2.methods as any).getChartValue.call(vm, 'rke2-ingress-nginx')).resolves.toBeUndefined();
    });
  });

  describe('unavailable add-on charts', () => {
    const chartError = { message: 'no chart version found for rke2-calico-v3.32.100', status: 500 };

    it('records the chart as failed when the chart info request fails', async() => {
      const vm: any = {
        chartVersions:     { 'rke2-calico': { repo: 'rancher-rke2-charts', version: 'v3.32.100' } },
        versionInfo:       {},
        failedAddonCharts: {},
        userChartValues:   {},
        $store:            { dispatch: jest.fn().mockRejectedValue(chartError) },
        chartVersionKey:   (n: string) => n,
      };

      const consoleError = jest.spyOn(console, 'error').mockImplementation(() => { });

      await (rke2.methods as any).getChartValue.call(vm, 'rke2-calico');

      expect(vm.failedAddonCharts).toStrictEqual({ 'rke2-calico': true });
      expect(consoleError).toHaveBeenCalledWith('Failed to fetch or process chart info for rke2-calico', chartError);
      consoleError.mockRestore();
    });

    it('clears a previous failure when the chart info request succeeds', async() => {
      const vm: any = {
        chartVersions:     { 'rke2-calico': { repo: 'rancher-rke2-charts', version: 'v3.32.100' } },
        versionInfo:       {},
        failedAddonCharts: { 'rke2-calico': true },
        userChartValues:   {},
        $store:            { dispatch: jest.fn().mockResolvedValue({ chart: {} }) },
        chartVersionKey:   (n: string) => n,
      };

      await (rke2.methods as any).getChartValue.call(vm, 'rke2-calico');

      expect(vm.failedAddonCharts).toStrictEqual({});
    });

    it('forgets the failures when the Kubernetes version changes', async() => {
      const vm: any = {
        isEdit:            false,
        mode:              _VIEW,
        versionInfo:       { 'rke2-calico': {} },
        failedAddonCharts: { 'rke2-calico': true },
        $nextTick:         jest.fn(),
      };

      await (rke2.watch as any).selectedVersion.call(vm, {});

      expect(vm.failedAddonCharts).toStrictEqual({});
    });

    const messageVm = (overrides: Record<string, any> = {}) => {
      const t = jest.fn((key: string, args: Record<string, any>) => (key === 'cluster.addOns.chartUnavailable.message' ? args : key));
      const resolve = jest.fn(() => ({ href: '/c/local/apps/catalog.cattle.io.clusterrepo/rancher-rke2-charts' }));

      return {
        addonNames:        ['rke2-calico'],
        failedAddonCharts: { 'rke2-calico': true },
        chartVersions:     { 'rke2-calico': { repo: 'rancher-rke2-charts', version: 'v3.32.100' } },
        $store:            {
          getters: {
            'i18n/withFallback':    (key: string, args: any, fallback: string) => fallback,
            'management/schemaFor': () => ({ resourceMethods: ['GET', 'PUT'] }),
          }
        },
        $router: { resolve },
        t,
        ...overrides,
      };
    };

    it('describes only the failed charts of the add-ons currently selected', () => {
      const vm: any = messageVm({
        addonNames:        ['rke2-calico', 'rke2-multus'],
        failedAddonCharts: {
          'rke2-calico': true, 'rke2-cilium': true, 'rke2-ingress-nginx': true
        },
      });

      expect((rke2.computed as any).unavailableAddonsMessage.call(vm)).toStrictEqual({
        count: 1, names: 'Calico', refresh: 'cluster.addOns.chartUnavailable.refreshLink'
      });
      expect(vm.t).toHaveBeenCalledWith('cluster.addOns.chartUnavailable.message', expect.any(Object), true);
    });

    it('lists every failed add-on in one message', () => {
      const vm: any = messageVm({
        addonNames:        ['rke2-multus', 'rke2-cilium'],
        failedAddonCharts: { 'rke2-multus': true, 'rke2-cilium': true },
        chartVersions:     { 'rke2-multus': { repo: 'rancher-rke2-charts' }, 'rke2-cilium': { repo: 'rancher-rke2-charts' } },
      });

      expect((rke2.computed as any).unavailableAddonsMessage.call(vm)).toStrictEqual({
        count: 2, names: 'Multus, Cilium', refresh: 'cluster.addOns.chartUnavailable.refreshLink'
      });
    });

    it('links to the repository page in the local cluster for users who can update repositories', () => {
      const vm: any = messageVm();

      (rke2.computed as any).unavailableAddonsMessage.call(vm);

      expect(vm.$router.resolve).toHaveBeenCalledWith({
        name:   'c-cluster-product-resource-id',
        params: {
          cluster: 'local', product: 'apps', resource: 'catalog.cattle.io.clusterrepo', id: 'rancher-rke2-charts'
        }
      });
      expect(vm.t).toHaveBeenCalledWith('cluster.addOns.chartUnavailable.refreshLink', { newTab: 'generic.opensInNewTab', url: '/c/local/apps/catalog.cattle.io.clusterrepo/rancher-rke2-charts' }, true);
    });

    it.each([
      ['cannot update repositories', { resourceMethods: ['GET'] }],
      ['cannot see repositories', undefined],
    ])('asks an administrator to refresh the repository when the user %s', (_, schema) => {
      const vm: any = messageVm();

      vm.$store.getters['management/schemaFor'] = () => schema;

      expect((rke2.computed as any).unavailableAddonsMessage.call(vm).refresh).toBe('cluster.addOns.chartUnavailable.refreshAdmin');
      expect(vm.$router.resolve).not.toHaveBeenCalled();
    });

    it('escapes HTML in add-on names typed into the CNI setting', () => {
      const name = 'rke2-<img src=x onerror=alert(1)>';
      const vm: any = messageVm({
        addonNames: [name], failedAddonCharts: { [name]: true }, chartVersions: { [name]: { repo: 'rancher-rke2-charts' } },
      });

      expect((rke2.computed as any).unavailableAddonsMessage.call(vm).names).not.toContain('<img');
    });

    it('has no message when every selected add-on chart loaded', () => {
      const vm: any = {
        addonNames: ['rke2-calico'], failedAddonCharts: { 'rke2-cilium': true }, t: jest.fn(),
      };

      expect((rke2.computed as any).unavailableAddonsMessage.call(vm)).toBe('');
      expect(vm.t).not.toHaveBeenCalled();
    });

    it('shows the message in a warning banner', () => {
      const message = 'Calico is unavailable: <a href="/repo" target="_blank">refresh it</a>';
      const wrapper = mount(rke2, {
        props: {
          mode:     _CREATE,
          value:    { spec: { ...defaultSpec, kubernetesVersion: 'v1.33.13+rke2r2' }, agentConfig: {} },
          provider: 'custom'
        },
        computed: {
          ...rke2.computed,
          showForm:                 () => true,
          unavailableAddonsMessage: () => message,
        },
        global: {
          mocks: {
            ...defaultMocks,
            $store:     { dispatch: () => jest.fn(), getters: defaultGetters },
            $extension: { getDynamic: jest.fn(() => undefined ) },
          },
          stubs: { ...defaultStubs, Banner: false }
        }
      });

      const banner = wrapper.find('[data-testid="rke2-addon-chart-unavailable"]');

      expect(banner.classes()).toContain('warning');
      expect(banner.text()).toContain('Calico is unavailable: refresh it');
      expect(banner.find('a').attributes('href')).toBe('/repo');
    });
  });

  describe('methods: initAddons', () => {
    it('skips charts that already have version info cached', async() => {
      const getChartValue = jest.fn();
      const vm: any = {
        addonConfigValidation: { stale: true }, isK3s: true, addonNames: ['rke2-cilium'], versionInfo: { 'rke2-cilium': {} }, getChartValue,
      };

      await (rke2.methods as any).initAddons.call(vm);

      expect(getChartValue).not.toHaveBeenCalled();
      expect(vm.addonConfigValidation).toStrictEqual({});
    });

    it('skips the "none" CNI placeholder chart', async() => {
      const getChartValue = jest.fn();
      const vm: any = {
        addonConfigValidation: {}, isK3s: true, addonNames: ['none'], versionInfo: {}, getChartValue,
      };

      await (rke2.methods as any).initAddons.call(vm);

      expect(getChartValue).not.toHaveBeenCalled();
    });

    it('fetches remaining addon charts', async() => {
      const getChartValue = jest.fn();
      const vm: any = {
        addonConfigValidation: {}, isK3s: true, addonNames: ['rke2-cilium'], versionInfo: {}, getChartValue,
      };

      await (rke2.methods as any).initAddons.call(vm);

      expect(getChartValue).toHaveBeenCalledWith('rke2-cilium');
    });

    it('also fetches the ingress charts for RKE2 (not K3s) clusters', async() => {
      const getChartValue = jest.fn();
      const vm: any = {
        addonConfigValidation: {}, isK3s: false, addonNames: [], versionInfo: {}, getChartValue,
      };

      await (rke2.methods as any).initAddons.call(vm);

      expect(getChartValue).toHaveBeenCalledWith('rke2-ingress-nginx');
      expect(getChartValue).toHaveBeenCalledWith('rke2-traefik');
    });

    it('does not fetch ingress charts for K3s clusters', async() => {
      const getChartValue = jest.fn();
      const vm: any = {
        addonConfigValidation: {}, isK3s: true, addonNames: [], versionInfo: {}, getChartValue,
      };

      await (rke2.methods as any).initAddons.call(vm);

      expect(getChartValue).not.toHaveBeenCalled();
    });
  });

  describe('methods: refreshYamls', () => {
    it('calls refresh on yaml-prefixed refs, ignoring others', () => {
      const yamlRef = { refresh: jest.fn() };
      const otherRef = { refresh: jest.fn() };
      const vm: any = {};

      (rke2.methods as any).refreshYamls.call(vm, { yamlEditor: yamlRef, somethingElse: otherRef });

      expect(yamlRef.refresh).toHaveBeenCalledWith();
      expect(otherRef.refresh).not.toHaveBeenCalled();
    });

    it('refreshes every entry when the ref is an array', () => {
      const first = { refresh: jest.fn() };
      const second = { refresh: jest.fn() };
      const vm: any = {};

      (rke2.methods as any).refreshYamls.call(vm, { yamlEditor: [first, second] });

      expect(first.refresh).toHaveBeenCalledWith();
      expect(second.refresh).toHaveBeenCalledWith();
    });

    it('tolerates an undefined ref entry without throwing', () => {
      const vm: any = {};

      expect(() => (rke2.methods as any).refreshYamls.call(vm, { yamlEditor: undefined })).not.toThrow();
    });
  });

  describe('methods: showAddonConfirmation', () => {
    it('resolves with the value passed to the confirmation dialog callback', async() => {
      const dispatch = jest.fn((_action: string, opts: any) => {
        opts.resources[0](true);
      });
      const vm: any = { $store: { dispatch } };

      const result = await (rke2.methods as any).showAddonConfirmation.call(vm, ['rke2-cilium'], 'v1.27.0', 'v1.28.0');

      expect(result).toBe(true);
      expect(dispatch).toHaveBeenCalledWith('cluster/promptModal', expect.objectContaining({
        component:      'AddonConfigConfirmationDialog',
        componentProps: {
          addonNames: ['rke2-cilium'], previousKubeVersion: 'v1.27.0', newKubeVersion: 'v1.28.0'
        },
      }));
    });
  });

  describe('methods: chartVersionKey', () => {
    it('returns a version-qualified key when a matching addon version exists', () => {
      const vm: any = { addonVersions: [{ name: 'rke2-cilium', version: '1.2.3' }] };

      expect((rke2.methods as any).chartVersionKey.call(vm, 'rke2-cilium')).toBe('rke2-cilium-1.2.3');
    });

    it('returns the plain chart name when there is no matching addon version', () => {
      const vm: any = { addonVersions: [] };

      expect((rke2.methods as any).chartVersionKey.call(vm, 'rke2-cilium')).toBe('rke2-cilium');
    });
  });

  // Characterization tests written ahead of extracting vSphere/Harvester cloud-provider wiring into a composable.
  describe('computed: isHarvesterIncompatible', () => {
    it('returns false when no Harvester version range info is present', () => {
      const vm: any = { chartVersions: {}, harvesterVersionRange: {} };

      expect((rke2.computed as any).isHarvesterIncompatible.call(vm)).toBe(false);
    });

    it('returns false when installed chart versions satisfy the Harvester version range', () => {
      const vm: any = {
        chartVersions: {
          'harvester-cloud-provider': { version: '1.2.3' },
          'harvester-csi-driver':     { version: '1.2.3' },
        },
        harvesterVersionRange: {
          'harvester-cloud-provider': '>=1.0.0',
          'harvester-csi-provider':   '>=1.0.0',
        },
      };

      expect((rke2.computed as any).isHarvesterIncompatible.call(vm)).toBe(false);
    });

    it('returns true when installed chart versions do not satisfy the Harvester version range', () => {
      const vm: any = {
        chartVersions: {
          'harvester-cloud-provider': { version: '0.5.0' },
          'harvester-csi-driver':     { version: '0.5.0' },
        },
        harvesterVersionRange: {
          'harvester-cloud-provider': '>=1.0.0',
          'harvester-csi-provider':   '>=1.0.0',
        },
      };

      expect((rke2.computed as any).isHarvesterIncompatible.call(vm)).toBe(true);
    });

    it('strips a trailing "00" patch suffix from the chart version before comparing', () => {
      const vm: any = {
        chartVersions: {
          'harvester-cloud-provider': { version: '1.2.300' },
          'harvester-csi-driver':     { version: '1.2.300' },
        },
        harvesterVersionRange: {
          'harvester-cloud-provider': '1.2.3',
          'harvester-csi-provider':   '1.2.3',
        },
      };

      expect((rke2.computed as any).isHarvesterIncompatible.call(vm)).toBe(false);
    });
  });

  describe('methods: setHarvesterDefaultCloudProvider', () => {
    it('sets the cloud provider to harvester when on the Harvester driver, creating, with no existing provider and no incompatibility', () => {
      const vm: any = {
        isHarvesterDriver: true, mode: _CREATE, agentConfig: {}, isHarvesterExternalCredential: false, isHarvesterIncompatible: false,
      };

      (rke2.methods as any).setHarvesterDefaultCloudProvider.call(vm);

      expect(vm.agentConfig['cloud-provider-name']).toBe('harvester');
    });

    it('clears the cloud provider when not on the Harvester driver', () => {
      const vm: any = {
        isHarvesterDriver: false, mode: _CREATE, agentConfig: {}, isHarvesterExternalCredential: false, isHarvesterIncompatible: false,
      };

      (rke2.methods as any).setHarvesterDefaultCloudProvider.call(vm);

      expect(vm.agentConfig['cloud-provider-name']).toBe('');
    });

    it('clears the cloud provider when the installed charts are Harvester-incompatible', () => {
      const vm: any = {
        isHarvesterDriver: true, mode: _CREATE, agentConfig: {}, isHarvesterExternalCredential: false, isHarvesterIncompatible: true,
      };

      (rke2.methods as any).setHarvesterDefaultCloudProvider.call(vm);

      expect(vm.agentConfig['cloud-provider-name']).toBe('');
    });
  });

  describe('computed: needCredential (extension credential section)', () => {
    const baseVm = {
      provider:                   'testcredentials',
      isElementalCluster:         false,
      mode:                       _CREATE,
      extensionCredentialSection: { name: 'CredentialSection' },
      cloudCredentialsOverride:   false,
      providerConfig:             undefined,
    };

    it('should return true when the provisioner has an extension credential section, even with cloud-credential registered as false', () => {
      const vm = { ...baseVm } as any;

      expect(rke2.computed!.needCredential.call(vm)).toBe(true);
    });

    it('should return false when cloud-credential is registered as false and there is no extension credential section', () => {
      const vm = { ...baseVm, extensionCredentialSection: null } as any;

      expect(rke2.computed!.needCredential.call(vm)).toBe(false);
    });

    it.each([
      ['the custom provider', { provider: 'custom' }],
      ['the import provider', { provider: 'import' }],
      ['an elemental cluster', { isElementalCluster: true }],
      ['view mode', { mode: _VIEW }],
    ])('should return false for %s even with an extension credential section', (_, overrides) => {
      const vm = { ...baseVm, ...overrides } as any;

      expect(rke2.computed!.needCredential.call(vm)).toBe(false);
    });
  });

  describe('watch: credentialId', () => {
    const credentialId = 'cattle-global-data:cc-1';

    const createVm = (extensionCredentialSection: any) => ({
      extensionCredentialSection,
      credentialId,
      credential:        null,
      isHarvesterDriver: false,
      value:             { spec: {} as Record<string, any> },
      $store:            { getters: { 'rancher/byId': jest.fn(() => ({ id: credentialId })) } },
    });

    const runWatch = (vm: ReturnType<typeof createVm>) => (rke2.watch as any).credentialId.call(vm, credentialId);

    it('should not write spec.cloudCredentialSecretName when the provisioner has an extension credential section', () => {
      const vm = createVm({ name: 'CredentialSection' });

      runWatch(vm);

      expect(vm.value.spec.cloudCredentialSecretName).toBeUndefined();
    });

    it('should not look up a cloud credential when the provisioner has an extension credential section', () => {
      const vm = createVm({ name: 'CredentialSection' });

      runWatch(vm);

      expect(vm.$store.getters['rancher/byId']).not.toHaveBeenCalled();
    });

    it('should write spec.cloudCredentialSecretName when there is no extension credential section', () => {
      const vm = createVm(null);

      runWatch(vm);

      expect(vm.value.spec.cloudCredentialSecretName).toBe(credentialId);
    });

    it('should look up the cloud credential when there is no extension credential section', () => {
      const vm = createVm(null);

      runWatch(vm);

      expect(vm.$store.getters['rancher/byId']).toHaveBeenCalledWith(NORMAN.CLOUD_CREDENTIAL, credentialId);
    });
  });

  describe('computed: extensionCredentialSectionProps', () => {
    const cluster = { metadata: { name: 'test-cluster' } };
    const infrastructureCluster = { kind: 'TestCredentialsCluster' };

    const createVm = (extensionProvider: any, credentialId = 'ns/secret') => ({
      extensionProvider,
      extensionCredentialSection: extensionProvider?.extensionCredentialSection || null,
      value:                      cluster,
      infrastructureCluster,
      credentialId,
      mode:                       _CREATE,
      provider:                   'testcredentials',
    });

    it('should return no props when there is no extension credential section', () => {
      const vm = createVm(undefined) as any;

      expect(rke2.computed!.extensionCredentialSectionProps.call(vm)).toStrictEqual({});
    });

    it('should merge the provisioner props over the provisioning and infrastructure clusters', () => {
      const extensionProps = { namespace: 'merge-ns' };
      const vm = createVm({ extensionCredentialSection: {}, extensionCredentialSectionProps: extensionProps }) as any;

      rke2.computed!.extensionCredentialSectionProps.call(vm);

      expect(mergeExtensionSectionProps).toHaveBeenCalledWith(
        { provisioningCluster: cluster, infrastructureCluster },
        extensionProps,
        {
          provisioningCluster: cluster, infrastructureCluster, value: 'ns/secret', mode: _CREATE, provider: 'testcredentials'
        }
      );
    });

    it('should pass null as the context value when there is no credential', () => {
      const extensionProps = { namespace: 'null-value-ns' };
      const vm = createVm({ extensionCredentialSection: {}, extensionCredentialSectionProps: extensionProps }, '') as any;

      rke2.computed!.extensionCredentialSectionProps.call(vm);

      expect(mergeExtensionSectionProps).toHaveBeenCalledWith(expect.any(Object), extensionProps, expect.objectContaining({ value: null }));
    });

    it('should return the merged props', () => {
      const vm = createVm({ extensionCredentialSection: {} }) as any;

      (mergeExtensionSectionProps as jest.Mock).mockReturnValueOnce({ merged: true });

      expect(rke2.computed!.extensionCredentialSectionProps.call(vm)).toStrictEqual({ merged: true });
    });
  });

  describe('template: credential step', () => {
    const CredentialSection = { name: 'CredentialSection', template: '<div />' };

    class CredentialProvisioner {
      get extensionCredentialSection() {
        return CredentialSection;
      }

      get extensionCredentialSectionProps() {
        return { namespace: 'template-ns' };
      }
    }

    const createWrapper = () => {
      const $extension = { getDynamic: jest.fn((type: string) => (type === 'provisioner' ? CredentialProvisioner : undefined)) };

      return mount(rke2, {
        props: {
          mode:  _CREATE,
          value: {
            spec:        { ...defaultSpec, kubernetesVersion: 'v1.25.0+rke2r1' },
            agentConfig: { 'cloud-provider-name': 'any' }
          },
          selectedVersion: { agentArgs: mockAgentArgs },
          provider:        'testcredentials',
        },
        global: {
          mocks: {
            ...defaultMocks,
            $store: {
              dispatch: () => jest.fn(), getters: defaultGetters, app: { $extension }
            },
            $extension,
          },
          stubs: defaultStubs,
        },
      });
    };

    it('should pass the provisioner extension credential section to SelectCredential', () => {
      const wrapper = createWrapper();

      expect(wrapper.findComponent(SelectCredential).props('extensionComponent')).toStrictEqual(CredentialSection);
    });

    it('should pass the extension credential section props to SelectCredential', () => {
      const wrapper = createWrapper();

      expect(wrapper.findComponent(SelectCredential).props('extensionComponentProps')).toStrictEqual({
        provisioningCluster:   expect.any(Object),
        infrastructureCluster: null,
      });
    });
  });

  describe('etcd tab', () => {
    it.each([
      [false, true],
      [true, false],
    ])('should show an error on the etcd tab when etcdConfigValid is %p: %p', async(etcdConfigValid, error) => {
      const wrapper = mount(rke2, {
        props: {
          mode:  _CREATE,
          value: {
            spec:        { ...defaultSpec, kubernetesVersion: 'v1.25.0+rke2r1' },
            agentConfig: { 'cloud-provider-name': 'any' }
          },
          selectedVersion: { agentArgs: mockAgentArgs },
          provider:        'custom',
        },
        global: {
          mocks: {
            ...defaultMocks,
            $store:     { dispatch: () => jest.fn(), getters: defaultGetters },
            $extension: { getDynamic: jest.fn(() => undefined ) },
          },
          stubs: { ...defaultStubs, Tabbed: { template: '<div><slot /></div>' } },
        },
      });

      await wrapper.setData({ etcdConfigValid });

      const etcdTab = wrapper.findAllComponents({ name: 'Tab' }).find((tab) => tab.props('name') === 'etcd');

      expect(etcdTab?.props('error')).toStrictEqual(error);
    });
  });

  describe('methods: setHarvesterChartValues', () => {
    const harvesterClusterId = 'c-m-harvester';
    const kubeconfigUrl = `/k8s/clusters/${ harvesterClusterId }/v1/harvester/kubeconfig`;

    const createVm = (dispatch: jest.Mock): any => ({
      agentConfig:            { 'cloud-provider-name': 'harvester' },
      credential:             { decodedData: { clusterId: harvesterClusterId } },
      isCreate:               true,
      isEdit:                 false,
      value:                  { metadata: { name: 'guest' }, spec: { kubernetesVersion: 'v1.36.6+rke2r1', rkeConfig: {} } },
      machinePools:           [{ config: { vmNamespace: 'vms' } }],
      userChartValues:        {},
      errors:                 [],
      $store:                 { dispatch },
      t:                      jest.fn((key: string, args: { err: unknown }) => `${ key }: ${ args.err }`),
      chartVersionKey:        (name: string) => name,
      createKubeconfigSecret: jest.fn().mockResolvedValue({ metadata: { name: 'harvesterconfigabcde' } }),
    });

    const steveRequestRejection = (body: object, status: number) => Object.defineProperty(body, '_status', { value: status });

    it('does not request a kubeconfig when the cloud provider is not Harvester', async() => {
      const dispatch = jest.fn();
      const vm = createVm(dispatch);

      vm.agentConfig['cloud-provider-name'] = 'external';

      await (rke2.methods as any).setHarvesterChartValues.call(vm);

      expect(dispatch).not.toHaveBeenCalled();
    });

    it('does not request a kubeconfig when editing without a Kubernetes version change', async() => {
      const dispatch = jest.fn();
      const vm = createVm(dispatch);

      vm.isCreate = false;
      vm.isEdit = true;
      vm.liveValue = { spec: { kubernetesVersion: vm.value.spec.kubernetesVersion } };

      await (rke2.methods as any).setHarvesterChartValues.call(vm);

      expect(dispatch).not.toHaveBeenCalled();
    });

    it.each([
      ['creating the cluster', { isCreate: true, isEdit: false }],
      ['upgrading its Kubernetes version', {
        isCreate: false, isEdit: true, liveValue: { spec: { kubernetesVersion: 'v1.35.10+rke2r1' } }
      }],
    ])('asks the store not to log out on a 401 when requesting the Harvester kubeconfig while %s', async(_, mode) => {
      const dispatch = jest.fn().mockResolvedValue({ data: 'kubeconfig-content' });
      const vm = { ...createVm(dispatch), ...mode };

      await (rke2.methods as any).setHarvesterChartValues.call(vm);

      expect(dispatch).toHaveBeenCalledWith('management/request', {
        url:    kubeconfigUrl,
        method: 'POST',
        data:   {
          csiClusterRoleName: 'harvesterhci.io:csi-driver',
          clusterRoleName:    'harvesterhci.io:cloudprovider',
          namespace:          'vms',
          serviceAccountName: 'guest',
        },
        redirectUnauthorized: false,
      });
      expect(vm.createKubeconfigSecret).toHaveBeenCalledWith('kubeconfig-content');
      expect(vm.agentConfig['cloud-provider-config']).toBe('secret://fleet-default:harvesterconfigabcde');
    });

    it.each([
      ['the text body of a 401 from Harvester', () => steveRequestRejection({ data: 'Unauthorized' }, 401), 'Unauthorized'],
      ['the status when the response body is empty', () => steveRequestRejection({ data: '' }, 502), 502],
      ['the status when the response body is not text', () => steveRequestRejection({ data: { reason: 'x' } }, 500), 500],
      ['the message of a JSON error body', () => steveRequestRejection({ message: 'clusters "c-m-harvester" not found' }, 404), 'clusters "c-m-harvester" not found'],
      ['every error of an errors list', () => ({ errors: ['first', 'second'] }), 'first; second'],
      ['the message of a thrown Error', () => new Error('Network Error'), 'Network Error'],
    ])('shows %p when the kubeconfig request fails', async(_, rejection, cause) => {
      const dispatch = jest.fn().mockRejectedValue(rejection());
      const vm = createVm(dispatch);
      const message = `cluster.harvester.kubeconfigSecret.error: ${ cause }`;

      await expect((rke2.methods as any).setHarvesterChartValues.call(vm)).rejects.toThrow(message);

      expect(vm.t).toHaveBeenCalledWith('cluster.harvester.kubeconfigSecret.error', { err: cause });
      expect(vm.errors).toStrictEqual([message]);
      expect(vm.createKubeconfigSecret).not.toHaveBeenCalled();
    });
  });
});

describe('component: rke2 - Windows machine pools', () => {
  const { appsOSWarning, windowsMachinePools, windowsPoolWarnings } = (rke2 as any).computed;
  const { machinePoolOS } = (rke2 as any).methods;

  const ctx = ({
    provider = 'harvester', mode = _EDIT, machinePools = [], status = {}, cni = 'calico', kubernetesVersion = 'v1.33.5+rke2r1', cloudProvider = '', isK3s = false
  }: any = {}) => {
    const c: any = {
      provider,
      mode,
      machinePools,
      isK3s,
      value:        { mgmt: { status }, spec: { kubernetesVersion } },
      serverConfig: { cni },
      agentConfig:  { 'cloud-provider-name': cloudProvider },
      t:            (key: string, args?: any) => (args ? `${ key }:${ args.newOS }` : key),
    };

    c.machinePoolOS = machinePoolOS.bind(c);
    c.windowsMachinePools = windowsMachinePools.call(c);

    return c;
  };

  // A pool that is being added, with the worker role
  const harvesterPool = (guestOs?: string, extra = {}) => ({
    config: { guestOs }, create: true, pool: { workerRole: true }, ...extra
  });

  it('should warn about apps when a Harvester Windows pool is added to a cluster with only Linux workers', () => {
    const c = ctx({ machinePools: [harvesterPool(), harvesterPool('windows')], status: { linuxWorkerCount: 2 } });

    expect(appsOSWarning.call(c)).toStrictEqual('cluster.banner.os:Windows');
  });

  it('should treat a Harvester pool without a guest OS as Linux', () => {
    const c = ctx({ machinePools: [harvesterPool('windows'), harvesterPool()], status: { windowsWorkerCount: 1 } });

    expect(appsOSWarning.call(c)).toStrictEqual('cluster.banner.os:Linux');
  });

  it('should keep reading the vSphere os field', () => {
    const c = ctx({
      provider:     'vmwarevsphere',
      machinePools: [{
        config: { os: 'windows' }, create: true, pool: { workerRole: true }
      }],
      status: { linuxWorkerCount: 1 }
    });

    expect(appsOSWarning.call(c)).toStrictEqual('cluster.banner.os:Windows');
  });

  it('should not warn about apps when no Linux worker pool is being added', () => {
    const existingEtcd = harvesterPool(undefined, { create: false, pool: { etcdRole: true, controlPlaneRole: true } });
    const existingWorker = harvesterPool('windows', { create: false });
    const addedEtcd = harvesterPool(undefined, { pool: { etcdRole: true, controlPlaneRole: true } });
    const removedLinux = harvesterPool(undefined, { remove: true });

    const c = ctx({ machinePools: [existingEtcd, existingWorker, addedEtcd, removedLinux], status: { windowsWorkerCount: 1 } });

    expect(appsOSWarning.call(c)).toBeNull();
  });

  it('should warn about apps when a Linux worker pool is added to a cluster with only Windows workers', () => {
    const existingEtcd = harvesterPool(undefined, { create: false, pool: { etcdRole: true, controlPlaneRole: true } });
    const c = ctx({ machinePools: [existingEtcd, harvesterPool()], status: { windowsWorkerCount: 1 } });

    expect(appsOSWarning.call(c)).toStrictEqual('cluster.banner.os:Linux');
  });

  it('should not report a guest OS for providers without one', () => {
    expect(machinePoolOS.call({ provider: 'amazonec2' }, { config: {} })).toBeUndefined();
  });

  it('should warn that the Harvester cloud provider does not initialize Windows nodes', () => {
    const c = ctx({ machinePools: [harvesterPool('windows')], cloudProvider: 'harvester' });

    expect(windowsPoolWarnings.call(c)).toStrictEqual(['cluster.banner.windowsHarvesterCloudProvider']);
  });

  it.each([
    ['cilium', 'v1.33.5+rke2r1'],
    ['flannel', 'v1.28.9+rke2r1'],
  ])('should warn when the %s CNI on %s does not support Windows', (cni, kubernetesVersion) => {
    const c = ctx({
      machinePools: [harvesterPool('windows')], cni, kubernetesVersion
    });

    expect(windowsPoolWarnings.call(c)).toStrictEqual(['cluster.banner.windowsCni']);
  });

  it.each([
    ['k3s', true, 'v1.33.5+k3s1'],
    ['rke2 older than v1.21.0', false, 'v1.20.9+rke2r1'],
  ])('should warn that %s does not support Windows', (_, isK3s, kubernetesVersion) => {
    const c = ctx({
      machinePools: [harvesterPool('windows')], isK3s, kubernetesVersion
    });

    expect(windowsPoolWarnings.call(c)).toStrictEqual(['cluster.banner.windowsDistro']);
  });

  it.each([
    ['there is no Windows pool', {
      machinePools: [harvesterPool()], cloudProvider: 'harvester', cni: 'cilium'
    }],
    ['the Windows pool is being removed', { machinePools: [harvesterPool('windows', { remove: true })], cloudProvider: 'harvester' }],
    ['the settings support Windows', { machinePools: [harvesterPool('windows')], cni: 'flannel' }],
  ])('should not warn when %s', (_, opts) => {
    expect(windowsPoolWarnings.call(ctx(opts))).toStrictEqual([]);
  });
});
