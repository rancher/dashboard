import { shallowMount } from '@vue/test-utils';
import MachinePool from '@shell/edit/provisioning.cattle.io.cluster/tabs/MachinePool.vue';
import { CAPI as CAPI_ANNOTATIONS } from '@shell/config/labels-annotations';

const TRANSLATION_KEY = '%cluster.machinePool.name.unique%';
const PAUSED_MIN = CAPI_ANNOTATIONS.AUTOSCALER_MACHINE_POOL_PAUSED_MIN_SIZE;
const PAUSED_MAX = CAPI_ANNOTATIONS.AUTOSCALER_MACHINE_POOL_PAUSED_MAX_SIZE;

function createPool(name: string, { remove = false } = {}) {
  return {
    id:     `pool-${ name }`,
    remove,
    create: false,
    update: true,
    pool:   {
      name,
      etcdRole:         false,
      controlPlaneRole: false,
      workerRole:       true,
      quantity:         1,
    },
    config: null,
  };
}

function mountMachinePool(
  currentPool: ReturnType<typeof createPool>,
  allPools: ReturnType<typeof createPool>[],
  { stubs = {}, featureEnabled = false }: { stubs?: Record<string, unknown>, featureEnabled?: boolean } = {}
) {
  return shallowMount(MachinePool, {
    props: {
      value:          currentPool,
      mode:           'create',
      provider:       'custom',
      idx:            0,
      machinePools:   allPools,
      poolId:         currentPool.id,
      poolCreateMode: true,
    },
    global: {
      mocks: {
        $store: {
          getters: {
            'i18n/t':                                   (key: string) => key,
            'i18n/exists':                              () => false,
            'type-map/hasCustomMachineConfigComponent': () => false,
            'type-map/importMachineConfig':             () => null,
            'features/get':                             () => featureEnabled,
          },
          dispatch: jest.fn(),
        },
      },
      stubs: {
        LabeledInput:    true,
        Checkbox:        true,
        Taints:          true,
        KeyValue:        true,
        AdvancedSection: true,
        Banner:          true,
        UnitInput:       true,
        ...stubs,
      },
    },
  });
}

describe('component: MachinePool', () => {
  describe('uniquePoolName validation', () => {
    it('should return undefined when the name is empty', () => {
      const pool = createPool('');
      const wrapper = mountMachinePool(pool, [pool]);

      expect(wrapper.vm.fvExtraRules.uniquePoolName('')).toBeUndefined();
    });

    it('should return undefined when the pool name is unique', () => {
      const pool1 = createPool('pool1');
      const pool2 = createPool('pool2');
      const wrapper = mountMachinePool(pool1, [pool1, pool2]);

      expect(wrapper.vm.fvExtraRules.uniquePoolName('pool1')).toBeUndefined();
    });

    it('should return an error message when the pool name is duplicated', () => {
      const pool1 = createPool('same-name');
      const pool2 = createPool('same-name');
      const wrapper = mountMachinePool(pool1, [pool1, pool2]);

      expect(wrapper.vm.fvExtraRules.uniquePoolName('same-name')).toStrictEqual(TRANSLATION_KEY);
    });

    it('should ignore pools marked for removal', () => {
      const pool1 = createPool('same-name');
      const pool2 = createPool('same-name', { remove: true });
      const wrapper = mountMachinePool(pool1, [pool1, pool2]);

      expect(wrapper.vm.fvExtraRules.uniquePoolName('same-name')).toBeUndefined();
    });

    it.each([
      ['Pool1', 'pool1'],
      ['POOL', 'pool'],
    ])('should flag names that differ only by case as duplicates (%s vs %s)', (nameA, nameB) => {
      const pool1 = createPool(nameA);
      const pool2 = createPool(nameB);
      const wrapper = mountMachinePool(pool1, [pool1, pool2]);

      expect(wrapper.vm.fvExtraRules.uniquePoolName(nameA)).toStrictEqual(TRANSLATION_KEY);
    });
  });

  describe('isAutoscalerEnabled', () => {
    const mountWithPool = (pool: any) => {
      const value = { ...createPool('pool1'), pool };

      return mountMachinePool(value, [value]);
    };

    it.each([
      ['both bounds are set', { autoscalingMinSize: 1, autoscalingMaxSize: 4 }, true],
      ['only the min bound is set', { autoscalingMinSize: 1 }, true],
      ['only the max bound is set', { autoscalingMaxSize: 4 }, true],
      ['a bound has been cleared while editing the range', { autoscalingMinSize: 1, autoscalingMaxSize: null }, true],
      ['the pool is paused', { machineDeploymentAnnotations: { [PAUSED_MIN]: '1', [PAUSED_MAX]: '4' } }, false],
    ])('should reflect that %s', (_label, pool, expected) => {
      expect(mountWithPool(pool).vm.isAutoscalerEnabled).toStrictEqual(expected);
    });

    it('should seed a default range when enabled on a pool that was never autoscaling', () => {
      const pool: any = { quantity: 2 };
      const wrapper = mountWithPool(pool);

      wrapper.vm.isAutoscalerEnabled = true;

      expect(pool).toStrictEqual({
        quantity: 2, autoscalingMinSize: 1, autoscalingMaxSize: 2
      });
    });

    it('should resume the stashed range when enabled on a paused pool', () => {
      const pool: any = { quantity: 3, machineDeploymentAnnotations: { [PAUSED_MIN]: '2', [PAUSED_MAX]: '5' } };
      const wrapper = mountWithPool(pool);

      wrapper.vm.isAutoscalerEnabled = true;

      expect(pool).toStrictEqual({
        quantity: 3, autoscalingMinSize: 2, autoscalingMaxSize: 5
      });
    });

    it('should drop the stash when disabled on a paused pool', () => {
      const pool: any = { quantity: 3, machineDeploymentAnnotations: { [PAUSED_MIN]: '2', [PAUSED_MAX]: '5' } };
      const wrapper = mountWithPool(pool);

      wrapper.vm.isAutoscalerEnabled = false;

      expect(pool).toStrictEqual({ quantity: 3 });
    });

    it('should drop the stash when disabled on an autoscaling pool that still carries one', () => {
      const pool: any = {
        quantity:                     3,
        autoscalingMinSize:           1,
        autoscalingMaxSize:           4,
        machineDeploymentAnnotations: {
          foo: 'bar', [PAUSED_MIN]: '2', [PAUSED_MAX]: '5'
        },
      };
      const wrapper = mountWithPool(pool);

      wrapper.vm.isAutoscalerEnabled = false;

      expect(pool).toStrictEqual({ quantity: 3, machineDeploymentAnnotations: { foo: 'bar' } });
    });
  });

  describe('a paused pool', () => {
    const mountWithPool = (pool: any) => {
      const value = { ...createPool('pool1'), pool };

      return mountMachinePool(value, [value], {
        featureEnabled: true,
        stubs:          { AdvancedSection: { template: '<div><slot /></div>' } }
      });
    };
    const pausedPool = () => ({ quantity: 3, machineDeploymentAnnotations: { [PAUSED_MIN]: '2', [PAUSED_MAX]: '5' } });

    it('should report the range it was paused with', () => {
      const wrapper = mountWithPool(pausedPool() as any);

      expect(wrapper.vm.isAutoscalerPaused).toStrictEqual(true);
      expect(wrapper.vm.pausedAutoscalerRange).toStrictEqual({ min: 2, max: 5 });
    });

    it('should show that range read only, alongside the paused banner', () => {
      const wrapper = mountWithPool(pausedPool() as any);
      const min = wrapper.find('[data-testid="autoscaler-paused-min"]');
      const max = wrapper.find('[data-testid="autoscaler-paused-max"]');

      expect(wrapper.find('[data-testid="autoscaler-paused-banner"]').exists()).toStrictEqual(true);
      expect(min.attributes('value')).toStrictEqual('2');
      expect(max.attributes('value')).toStrictEqual('5');
      expect(min.attributes('disabled')).toStrictEqual('true');
      expect(max.attributes('disabled')).toStrictEqual('true');
    });

    it('should show none of that for a pool that is not paused', () => {
      const wrapper = mountWithPool({
        quantity: 3, autoscalingMinSize: 1, autoscalingMaxSize: 4
      } as any);

      expect(wrapper.vm.isAutoscalerPaused).toStrictEqual(false);
      expect(wrapper.find('[data-testid="autoscaler-paused-banner"]').exists()).toStrictEqual(false);
      expect(wrapper.find('[data-testid="autoscaler-paused-min"]').exists()).toStrictEqual(false);
    });
  });
});

describe('component: MachinePool - Windows machine pools', () => {
  const { handler } = (MachinePool as any).watch.isWindows;
  const { setWindowsHostnameLengthLimit } = (MachinePool as any).methods;

  const ctx = ({
    machineOS, create = true, provider = 'harvester', defaultHostnameLengthLimit, hostnameLengthLimit
  }: any = {}) => {
    const c: any = {
      provider,
      cluster:                       { defaultHostnameLengthLimit },
      windowsHostnameLengthLimitSet: false,
      value:                         {
        create,
        pool: {
          etcdRole: true, controlPlaneRole: true, workerRole: true, machineOS, hostnameLengthLimit
        }
      },
    };

    c.setWindowsHostnameLengthLimit = setWindowsHostnameLengthLimit.bind(c);

    return c;
  };

  it('should run on init, so a pool that starts with a Windows config gets machineOS', () => {
    expect((MachinePool as any).watch.isWindows.immediate).toBe(true);

    const c = ctx();

    handler.call(c, true);

    expect(c.value.pool.machineOS).toBe('windows');
    expect(c.value.pool.etcdRole).toBe(false);
    expect(c.value.pool.controlPlaneRole).toBe(false);
  });

  it('should leave a Linux pool without machineOS untouched on init', () => {
    const c = ctx();

    handler.call(c, false);

    expect(c.value.pool.machineOS).toBeUndefined();
    expect(c.value.pool.hostnameLengthLimit).toBeUndefined();
  });

  it('should set machineOS back to linux when switching from Windows', () => {
    const c = ctx();

    handler.call(c, true);
    handler.call(c, false);

    expect(c.value.pool.machineOS).toBe('linux');
  });

  it('should limit the hostnames of a new Harvester Windows pool to 15 characters, and undo it for Linux', () => {
    const c = ctx();

    handler.call(c, true);
    expect(c.value.pool.hostnameLengthLimit).toBe(15);

    handler.call(c, false);
    expect(c.value.pool.hostnameLengthLimit).toBeUndefined();
  });

  it('should limit the hostnames of the pool even when the cluster truncates hostnames, so unticking that option later keeps the limit', () => {
    const c = ctx({ defaultHostnameLengthLimit: 15 });

    handler.call(c, true);

    expect(c.value.pool.hostnameLengthLimit).toBe(15);
  });

  it.each([
    ['the pool already has a limit', { hostnameLengthLimit: 12 }, 12],
    ['the pool already exists', { create: false }, undefined],
    ['the provider is not Harvester', { provider: 'vmwarevsphere' }, undefined],
  ])('should not set the hostname length limit when %s', (_, opts, expected) => {
    const c = ctx(opts);

    handler.call(c, true);

    expect(c.value.pool.hostnameLengthLimit).toStrictEqual(expected);
  });
});

describe('component: MachinePool - hostname truncation banner', () => {
  const { isWindowsHostnameLengthLimit, truncationPoolMessage } = (MachinePool as any).computed;

  const ctx = ({ isWindows = true, provider = 'harvester', hostnameLengthLimit = 15 }: any = {}) => {
    const c: any = {
      isWindows,
      provider,
      value: { pool: { hostnameLengthLimit } },
      t:     (key: string, args: any) => `${ key }:${ args.limit }`,
    };

    c.isWindowsHostnameLengthLimit = isWindowsHostnameLengthLimit.call(c);

    return c;
  };

  it('should explain the limit of a Harvester Windows pool instead of reporting it as manually configured', () => {
    expect(truncationPoolMessage.call(ctx())).toStrictEqual('cluster.machinePool.truncationWindowsPool:15');
  });

  it.each([
    ['a Linux pool', { isWindows: false }],
    ['a vSphere Windows pool', { provider: 'vmwarevsphere' }],
    ['a different limit', { hostnameLengthLimit: 12 }],
  ])('should keep the manually configured message for %s', (_, opts) => {
    expect(truncationPoolMessage.call(ctx(opts))).toStrictEqual(`cluster.machinePool.truncationPool:${ opts.hostnameLengthLimit || 15 }`);
  });
});
