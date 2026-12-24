import Harvester from '@pkg/harvester-manager/machine-config/harvester.vue';
import { HCI } from '@shell/config/types';
import { _EDIT, _VIEW } from '@shell/config/query-params';

const harvester = Harvester as any;

const CLUSTER_ID = 'c-abc12';
const BASE_URL = `/k8s/clusters/${ CLUSTER_ID }/v1`;
const DEVICE_CAPACITY_URL = `${ BASE_URL }/harvester/cluster/local/deviceCapacity`;

const GPU_TYPE = 'nvidia.com/GA102GL_A10';
const NIC_TYPE = 'intel.com/82599_ETHERNET';

const mockT = (key: string) => key;

describe('component: harvester machine config - PCI devices', () => {
  describe('data', () => {
    const createData = (value: any) => harvester.data.call({
      mode:            _EDIT,
      value:           { userData: '', ...value },
      hasInstallAgent: () => false,
    });

    it('should parse existing hostDeviceInfo into hostDevices', () => {
      const hostDeviceInfo = JSON.stringify({
        hostDevices: [
          { name: 'hostdevice-1', deviceName: GPU_TYPE },
          { name: 'hostdevice-2', deviceName: NIC_TYPE },
          { name: 'hostdevice-3' },
        ]
      });

      const data = createData({ hostDeviceInfo });

      expect(data.hostDevices).toStrictEqual([GPU_TYPE, NIC_TYPE]);
      expect(data.pciDevices).toStrictEqual({});
    });

    it('should default hostDevices to an empty list when hostDeviceInfo is absent', () => {
      expect(createData({}).hostDevices).toStrictEqual([]);
    });

    it('should default hostDevices to an empty list when hostDeviceInfo has no hostDevices', () => {
      expect(createData({ hostDeviceInfo: '{}' }).hostDevices).toStrictEqual([]);
    });
  });

  describe('updateHostDevices', () => {
    it('should serialize the selected devices with sequential names', () => {
      const ctx = { hostDevices: [GPU_TYPE, '', NIC_TYPE], value: {} as any };

      harvester.methods.updateHostDevices.call(ctx);

      expect(JSON.parse(ctx.value.hostDeviceInfo)).toStrictEqual({
        hostDevices: [
          { name: 'hostdevice-1', deviceName: GPU_TYPE },
          { name: 'hostdevice-2', deviceName: NIC_TYPE },
        ]
      });
    });

    it('should drop duplicate selections', () => {
      const ctx = { hostDevices: [GPU_TYPE, GPU_TYPE, NIC_TYPE], value: {} as any };

      harvester.methods.updateHostDevices.call(ctx);

      expect(JSON.parse(ctx.value.hostDeviceInfo)).toStrictEqual({
        hostDevices: [
          { name: 'hostdevice-1', deviceName: GPU_TYPE },
          { name: 'hostdevice-2', deviceName: NIC_TYPE },
        ]
      });
    });

    it.each([
      [[]],
      [['']],
      [undefined],
    ])('should set an empty string when no device is selected (%p)', (hostDevices) => {
      const ctx = { hostDevices, value: { hostDeviceInfo: 'stale' } as any };

      harvester.methods.updateHostDevices.call(ctx);

      expect(ctx.value.hostDeviceInfo).toBe('');
    });
  });

  describe('fetchHasHostDeviceInfo', () => {
    const createCtx = ({ schema, pathExists }: { schema?: any, pathExists?: boolean }) => {
      const pathExistsInSchema = jest.fn(() => pathExists);

      return {
        hasHostDeviceInfo: undefined as boolean | undefined,
        pathExistsInSchema,
        $store:            {
          getters: {
            'management/schemaFor':          jest.fn(() => schema),
            'management/pathExistsInSchema': pathExistsInSchema,
          }
        },
      };
    };

    it.each([true, false])('should reflect whether HarvesterConfig has hostDeviceInfo (%p)', async(pathExists) => {
      const schema = { fetchResourceFields: jest.fn(() => Promise.resolve()) };
      const ctx = createCtx({ schema, pathExists });

      const supported = await harvester.methods.fetchHasHostDeviceInfo.call(ctx);

      expect(schema.fetchResourceFields).toHaveBeenCalledTimes(1);
      expect(ctx.pathExistsInSchema).toHaveBeenCalledWith(HCI.HARVESTER_CONFIG, 'hostDeviceInfo');
      expect(supported).toBe(pathExists);
      expect(ctx.hasHostDeviceInfo).toBe(pathExists);
    });

    it('should be unsupported when fetching the schema fields fails', async() => {
      const schema = { fetchResourceFields: jest.fn(() => Promise.reject(new Error('boom'))) };
      const ctx = createCtx({ schema, pathExists: true });

      expect(await harvester.methods.fetchHasHostDeviceInfo.call(ctx)).toBe(false);
      expect(ctx.hasHostDeviceInfo).toBe(false);
    });

    it('should be unsupported when there is no HarvesterConfig schema', async() => {
      const ctx = createCtx({ schema: undefined, pathExists: false });

      expect(await harvester.methods.fetchHasHostDeviceInfo.call(ctx)).toBe(false);
    });
  });

  describe('getAvailablePciDevices', () => {
    const pciDevices = {
      data: [
        {
          id:     'node1-000001000',
          status: {
            nodeName: 'node1', address: '0000:01:00.0', resourceName: GPU_TYPE, description: 'NVIDIA A10'
          }
        },
        {
          id:     'node2-000001000',
          status: {
            nodeName: 'node2', address: '0000:01:00.0', resourceName: GPU_TYPE, description: 'NVIDIA A10'
          }
        },
        {
          id:     'node1-000002000',
          status: {
            nodeName: 'node1', address: '0000:02:00.0', resourceName: NIC_TYPE, description: 'Intel 82599'
          }
        },
      ]
    };

    // node1's GPU is claimed; node2's GPU has a claim at a different address; node1's NIC is claimed on another node
    const pciDeviceClaims = {
      data: [
        { spec: { nodeName: 'node1', address: '0000:01:00.0' } },
        { spec: { nodeName: 'node2', address: '0000:09:00.0' } },
        { spec: { nodeName: 'node2', address: '0000:02:00.0' } },
      ]
    };

    const createCtx = ({ deviceCapacity, withCapacityLink = true, failing = [] }: { deviceCapacity?: any, withCapacityLink?: boolean, failing?: string[] }) => {
      const responses: Record<string, any> = {
        [`${ BASE_URL }/${ HCI.PCI_DEVICE }`]:       pciDevices,
        [`${ BASE_URL }/${ HCI.PCI_DEVICE_CLAIM }`]: pciDeviceClaims,
        [`${ BASE_URL }/harvester/cluster/local`]:   { links: withCapacityLink ? { deviceCapacity: DEVICE_CAPACITY_URL } : {} },
        [DEVICE_CAPACITY_URL]:                       deviceCapacity,
      };

      failing.forEach((url) => delete responses[url]);

      const dispatch = jest.fn((action: string, { url }: { url: string }) => {
        if (action !== 'cluster/request' || !(url in responses)) {
          return Promise.reject(new Error(`unexpected request ${ action } ${ url }`));
        }

        return Promise.resolve(responses[url]);
      });

      return {
        credential: { decodedData: { clusterId: CLUSTER_ID } },
        $store:     { dispatch },
        pciDevices: {} as Record<string, any>,
      };
    };

    it('should only enable devices that have a matching PCIDeviceClaim', async() => {
      const ctx = createCtx({ deviceCapacity: { [GPU_TYPE]: '2' } });

      await harvester.methods.getAvailablePciDevices.call(ctx);

      expect(ctx.pciDevices['node1-000001000'].enabled).toBe(true);
      expect(ctx.pciDevices['node2-000001000'].enabled).toBe(false);
      expect(ctx.pciDevices['node1-000002000'].enabled).toBe(false);
    });

    it('should map device info and allocatable from deviceCapacity', async() => {
      const ctx = createCtx({ deviceCapacity: { [GPU_TYPE]: '2' } });

      await harvester.methods.getAvailablePciDevices.call(ctx);

      expect(ctx.pciDevices['node1-000001000']).toStrictEqual({
        id:          'node1-000001000',
        enabled:     true,
        allocatable: 2,
        type:        GPU_TYPE,
      });
      // type missing from deviceCapacity
      expect(ctx.pciDevices['node1-000002000'].allocatable).toBe(0);
    });

    it('should set allocatable to null when the cluster has no deviceCapacity link', async() => {
      const ctx = createCtx({ withCapacityLink: false });

      await harvester.methods.getAvailablePciDevices.call(ctx);

      expect(Object.values(ctx.pciDevices).map((d: any) => d.allocatable)).toStrictEqual([null, null, null]);
      expect(ctx.$store.dispatch).not.toHaveBeenCalledWith('cluster/request', { url: DEVICE_CAPACITY_URL });
    });

    it('should still list devices when the deviceCapacity request fails', async() => {
      const ctx = createCtx({ failing: [DEVICE_CAPACITY_URL] });

      await harvester.methods.getAvailablePciDevices.call(ctx);

      expect(ctx.pciDevices['node1-000001000']).toStrictEqual({
        id:          'node1-000001000',
        enabled:     true,
        allocatable: null,
        type:        GPU_TYPE,
      });
    });

    it('should list devices as unclaimed when the PCIDeviceClaim request fails', async() => {
      const ctx = createCtx({ deviceCapacity: { [GPU_TYPE]: '2' }, failing: [`${ BASE_URL }/${ HCI.PCI_DEVICE_CLAIM }`] });

      await harvester.methods.getAvailablePciDevices.call(ctx);

      expect(Object.keys(ctx.pciDevices)).toHaveLength(3);
      expect(Object.values(ctx.pciDevices).map((d: any) => d.enabled)).toStrictEqual([false, false, false]);
      expect(ctx.pciDevices['node1-000001000'].allocatable).toBe(2);
    });

    it('should not request anything when the credential has no clusterId', async() => {
      const ctx = { ...createCtx({}), credential: null };

      await harvester.methods.getAvailablePciDevices.call(ctx);

      expect(ctx.$store.dispatch).toHaveBeenCalledTimes(0);
      expect(ctx.pciDevices).toStrictEqual({});
    });
  });

  describe('pciDeviceOptions', () => {
    const createCtx = (pciDevices: Record<string, any>, hostDevices: string[] = []) => {
      const ctx: any = {
        mode: _EDIT, t: mockT, pciDevices, hostDevices
      };

      ctx.pciDeviceOptionLabel = (opt: string) => harvester.methods.pciDeviceOptionLabel.call(ctx, opt);

      return ctx;
    };

    const values = (ctx: any) => harvester.computed.pciDeviceOptions.call(ctx).map((o: any) => o.value);

    it('should drop disabled, untyped and unallocatable devices', () => {
      const ctx = createCtx({
        a: {
          id: 'a', enabled: false, type: GPU_TYPE, allocatable: 2
        },
        b: {
          id: 'b', enabled: true, type: '', allocatable: 2
        },
        c: {
          id: 'c', enabled: true, type: NIC_TYPE, allocatable: 0
        },
      });

      expect(values(ctx)).toStrictEqual([]);
    });

    it('should keep enabled devices with unknown or positive allocatable, deduped by type', () => {
      const ctx = createCtx({
        a: {
          id: 'a', enabled: true, type: GPU_TYPE, allocatable: 2
        },
        b: {
          id: 'b', enabled: true, type: GPU_TYPE, allocatable: 2
        },
        c: {
          id: 'c', enabled: true, type: NIC_TYPE, allocatable: null
        },
      });

      expect(harvester.computed.pciDeviceOptions.call(ctx)).toStrictEqual([
        { label: `${ GPU_TYPE } (harvesterManager.hostDevices.allocatable: 2)`, value: GPU_TYPE },
        { label: `${ NIC_TYPE } (harvesterManager.hostDevices.allocatableUnknown)`, value: NIC_TYPE },
      ]);
    });

    it('should keep an already selected device even when allocatable is 0', () => {
      const ctx = createCtx({
        a: {
          id: 'a', enabled: true, type: GPU_TYPE, allocatable: 0
        },
        c: {
          id: 'c', enabled: true, type: NIC_TYPE, allocatable: 0
        },
      }, [GPU_TYPE]);

      expect(values(ctx)).toStrictEqual([GPU_TYPE]);
    });
  });

  describe('add row', () => {
    const GPU_OPTION = { label: GPU_TYPE, value: GPU_TYPE };
    const NIC_OPTION = { label: NIC_TYPE, value: NIC_TYPE };

    const createCtx = (pciDeviceOptions: any[], hostDevices: string[]) => ({ pciDeviceOptions, hostDevices });

    it.each([
      [[], [GPU_TYPE, NIC_TYPE]],
      [[GPU_TYPE], [NIC_TYPE, GPU_TYPE]],
      [[NIC_TYPE], [GPU_TYPE, NIC_TYPE]],
    ])('should list unselected devices first when %p is selected', (hostDevices, expected) => {
      const ctx = createCtx([GPU_OPTION, NIC_OPTION], hostDevices);

      expect(harvester.computed.hostDeviceSelectOptions.call(ctx).map((o: any) => o.value)).toStrictEqual(expected);
    });

    it.each([
      [[GPU_OPTION, NIC_OPTION], [], false],
      [[GPU_OPTION, NIC_OPTION], [GPU_TYPE], false],
      [[GPU_OPTION, NIC_OPTION], [GPU_TYPE, NIC_TYPE], true],
      [[], [], true],
    ])('should disable add for options %p and selection %p: %p', (options, hostDevices, expected) => {
      const ctx = createCtx(options, hostDevices);

      expect(harvester.computed.hostDevicesAddDisabled.call(ctx)).toStrictEqual(expected);
    });
  });

  describe('pciDeviceOptionLabel', () => {
    const label = (pciDevice: any, mode = _EDIT) => harvester.methods.pciDeviceOptionLabel.call({
      mode, t: mockT, pciDevices: { a: pciDevice }
    }, GPU_TYPE);

    it('should show the resource name with the allocatable count', () => {
      expect(label({ type: GPU_TYPE, allocatable: 3 }))
        .toBe(`${ GPU_TYPE } (harvesterManager.hostDevices.allocatable: 3)`);
    });

    it('should suffix the unknown allocation message when allocatable is null', () => {
      expect(label({ type: GPU_TYPE, allocatable: null }))
        .toBe(`${ GPU_TYPE } (harvesterManager.hostDevices.allocatableUnknown)`);
    });

    it('should not add a suffix when allocatable is 0', () => {
      expect(label({ type: GPU_TYPE, allocatable: 0 })).toBe(GPU_TYPE);
    });

    it.each([3, null])('should not add a suffix in view mode (allocatable %p)', (allocatable) => {
      expect(label({ type: GPU_TYPE, allocatable }, _VIEW)).toBe(GPU_TYPE);
    });

    it('should fall back to the type when the device is unknown', () => {
      expect(harvester.methods.pciDeviceOptionLabel.call({
        mode: _EDIT, t: mockT, pciDevices: {}
      }, GPU_TYPE)).toBe(GPU_TYPE);
    });
  });

  describe('validatorHostDevices', () => {
    const pool = (quantity: number, deviceNames: string[]) => ({
      pool:   { quantity },
      config: { hostDeviceInfo: deviceNames.length ? JSON.stringify({ hostDevices: deviceNames.map((deviceName, i) => ({ name: `hostdevice-${ i + 1 }`, deviceName })) }) : '' }
    });

    const validate = ({ machinePools, allocatable, hostDevices = [GPU_TYPE] }: { machinePools: any[], allocatable: number | null, hostDevices?: string[] }) => {
      const t = jest.fn((key: string, args: any) => `${ key }-${ JSON.stringify(args) }`);
      const errors: string[] = [];

      harvester.methods.validatorHostDevices.call({
        hostDevices,
        machinePools,
        pciDevices: {
          a: {
            id: 'a', enabled: true, type: GPU_TYPE, allocatable
          }
        },
        $store: { getters: { 'i18n/t': t } },
      }, errors);

      return { errors, t };
    };

    it('should push notAllocatable when pools request more devices than allocatable', () => {
      const { errors, t } = validate({
        machinePools: [pool(2, [GPU_TYPE]), pool(1, [GPU_TYPE, NIC_TYPE]), pool(5, [NIC_TYPE]), pool(4, [])],
        allocatable:  2,
      });

      expect(errors).toHaveLength(1);
      expect(t).toHaveBeenCalledWith('cluster.credential.harvester.hostDevices.errors.notAllocatable', {
        hostDevice: GPU_TYPE, allocated: 3, allocatable: 2
      });
    });

    it('should not push an error when requests fit within allocatable', () => {
      const { errors } = validate({ machinePools: [pool(1, [GPU_TYPE]), pool(1, [GPU_TYPE])], allocatable: 2 });

      expect(errors).toStrictEqual([]);
    });

    it.each([0, null])('should not push an error when allocatable is %p', (allocatable) => {
      const { errors } = validate({ machinePools: [pool(3, [GPU_TYPE])], allocatable });

      expect(errors).toStrictEqual([]);
    });

    it('should not push an error when no device is selected', () => {
      const { errors } = validate({
        machinePools: [pool(3, [GPU_TYPE])], allocatable: 1, hostDevices: []
      });

      expect(errors).toStrictEqual([]);
    });
  });
});


type Method = (this: unknown, ...args: unknown[]) => unknown;
const { methods } = Harvester as unknown as { methods: Record<string, Method> };

describe('harvester machine config: storage options', () => {
  describe('updateDisk', () => {
    it('should update the disk in place, so it keeps its identity', () => {
      const disk: Record<string, unknown> = {
        size: 10, cache: 'writeback', bootOrder: 2
      };
      const ctx = { disks: [disk], update: jest.fn() };

      methods.updateDisk.call(ctx, 0, {
        size: 10, io: 'threads', bootOrder: 2
      });

      expect(ctx.disks[0] === disk).toStrictEqual(true);
      expect(disk).toStrictEqual({
        size: 10, io: 'threads', bootOrder: 2
      });
      expect(ctx.update).toHaveBeenCalledWith();
    });
  });

  describe('validatorDiskAndNetowrk', () => {
    const run = (value: Record<string, unknown>, disks: Record<string, unknown>[] = [{ imageName: 'default/ubuntu', size: 40 }], isOldFormat = false) => {
      const interfaces = [{ networkName: 'default/vlan', macAddress: '' }];
      const ctx = {
        value: {
          diskInfo: JSON.stringify({ disks }), networkInfo: JSON.stringify({ interfaces }), ...value
        },
        disks,
        interfaces,
        isOldFormat,
        t:                      (key: string) => key,
        validatorRequiredField: (key: string) => `required ${ key }`,
        validatorMinimumField:  (key: string) => `minimum ${ key }`,
        $store:                 { getters: { 'i18n/t': (key: string) => key } },
      };
      const errors: string[] = [];

      methods.validatorDiskAndNetowrk.call(ctx, errors);

      return { errors, value: ctx.value };
    };
    const validate = (...args: Parameters<typeof run>) => run(...args).errors;
    const INVALID_COUNT = 'cluster.credential.harvester.vmStorageOptions.ioThreadCount.invalid';

    it.each([
      ['supplementalPool', '', true],
      ['supplementalPool', '0', true],
      ['supplementalPool', '-1', true],
      ['supplementalPool', '4', false],
      ['auto', '0', false],
      ['', '', false],
    ])('policy %p with thread count %p should be invalid: %p', (ioThreadsPolicy, ioThreadCount, invalid) => {
      expect(validate({ ioThreadsPolicy, ioThreadCount }).includes(INVALID_COUNT)).toStrictEqual(invalid);
    });

    // The form cannot produce these, so a pool that already has them saves as it is instead of blocking the cluster
    it.each([
      [{ bus: 'sata', dedicatedIOThread: true }],
      [{ io: 'native', cache: 'writeback' }],
    ])('should not block saving a disk with %p set outside the form', (options) => {
      expect(validate({}, [{
        imageName: 'default/ubuntu', size: 40, ...options
      }])).toStrictEqual([]);
    });
  });

  describe('validatorDiskAndNetowrk: disk options', () => {
    const disksOf = (value: Record<string, unknown>) => JSON.parse(value.diskInfo as string).disks;
    const run = (disk: Record<string, unknown>, isOldFormat: boolean) => {
      const interfaces = [{ networkName: 'default/vlan', macAddress: '' }];
      const ctx = {
        value:                  { diskInfo: JSON.stringify({ disks: [disk] }), networkInfo: JSON.stringify({ interfaces }) } as Record<string, unknown>,
        disks:                  [disk],
        interfaces,
        isOldFormat,
        t:                      (key: string) => key,
        validatorRequiredField: (key: string) => `required ${ key }`,
        validatorMinimumField:  (key: string) => `minimum ${ key }`,
        $store:                 { getters: { 'i18n/t': (key: string) => key } },
      };
      const errors: string[] = [];

      methods.validatorDiskAndNetowrk.call(ctx, errors);

      return { errors, value: ctx.value };
    };

    it('should convert an old format pool without options back to the old format', () => {
      const { value } = run({
        imageName: 'default/ubuntu', size: 40, bootOrder: 1
      }, true);

      expect(value.diskInfo).toBeUndefined();
      expect(value.imageName).toStrictEqual('default/ubuntu');
      expect(value.diskSize).toStrictEqual('40');
    });

    it('should keep the new format for an old format pool once a disk has options', () => {
      const { value } = run({
        imageName: 'default/ubuntu', size: 40, bootOrder: 1, cache: 'writeback'
      }, true);

      expect(disksOf(value)).toStrictEqual([{
        imageName: 'default/ubuntu', size: 40, bootOrder: 1, cache: 'writeback'
      }]);
    });
  });

  describe('fetchHasStorageOptions', () => {
    const run = async(pathExists: boolean, fail = false) => {
      const fetchResourceFields = jest.fn().mockImplementation(() => (fail ? Promise.reject(new Error('no access')) : Promise.resolve()));
      const ctx = {
        hasStorageOptions: false,
        $store:            {
          getters: {
            'management/schemaFor':          () => ({ fetchResourceFields }),
            'management/pathExistsInSchema': () => pathExists,
          }
        },
      };

      await methods.fetchHasStorageOptions.call(ctx);

      return ctx.hasStorageOptions;
    };

    it('should show the options when the driver schema has them', async() => {
      expect(await run(true)).toStrictEqual(true);
    });

    it('should hide the options with a driver that does not support them', async() => {
      expect(await run(false)).toStrictEqual(false);
    });

    it('should hide the options when the schema cannot be read', async() => {
      expect(await run(true, true)).toStrictEqual(false);
    });
  });
});

describe('harvester machine config: Windows machines', () => {
  const QGA_USER_DATA = '#cloud-config\npackage_update: true\npackages:\n  - qemu-guest-agent\nruncmd:\n  - - systemctl\n    - enable\n    - --now\n    - qemu-guest-agent.service\n';

  describe('fetchHasMachineOS', () => {
    const run = async(pathExists: boolean, fail = false) => {
      const pathExistsInSchema = jest.fn(() => pathExists);
      const fetchResourceFields = jest.fn().mockImplementation(() => (fail ? Promise.reject(new Error('no access')) : Promise.resolve()));
      const ctx = {
        hasMachineOS: false,
        $store:       {
          getters: {
            'management/schemaFor':          () => ({ fetchResourceFields }),
            'management/pathExistsInSchema': pathExistsInSchema,
          }
        },
      };

      await harvester.methods.fetchHasMachineOS.call(ctx);

      if (!fail) {
        expect(pathExistsInSchema).toHaveBeenCalledWith(HCI.HARVESTER_CONFIG, 'guestOs');
      }

      return ctx.hasMachineOS;
    };

    it('should show the OS selector when the driver schema has the guestOs field', async() => {
      expect(await run(true)).toStrictEqual(true);
    });

    it('should hide the OS selector with a driver that does not support Windows', async() => {
      expect(await run(false)).toStrictEqual(false);
    });

    it('should hide the OS selector when the schema cannot be read', async() => {
      expect(await run(true, true)).toStrictEqual(false);
    });
  });

  describe('test: SSH user', () => {
    const errorsFor = (guestOs?: string) => {
      const ctx: any = {
        value: {
          cpuCount: '2', memorySize: '4', vmNamespace: 'default', sshUser: '', guestOs
        },
        isWindows:               guestOs === 'windows',
        userDataIsBase64:        true,
        networkDataIsBase64:     true,
        vmAffinityIsBase64:      true,
        vmAffinity:              { affinity: {} },
        $store:                  { getters: {} },
        t:                       (key: string, args?: any) => (args ? `${ key }:${ args.key }` : key),
        validatorDiskAndNetowrk: jest.fn(),
        validatorVGpus:          jest.fn(),
        validatorHostDevices:    jest.fn(),
      };

      ctx.validatorRequiredField = harvester.methods.validatorRequiredField.bind(ctx);
      ctx.validatorMinimumField = harvester.methods.validatorMinimumField.bind(ctx);

      return harvester.methods.test.call(ctx).errors;
    };

    it('should require the SSH user of a Linux pool', () => {
      expect(errorsFor()).toStrictEqual(['validation.required:cluster.credential.harvester.sshUser']);
    });

    it('should not require the SSH user of a Windows pool, which the driver ignores without a password', () => {
      expect(errorsFor('windows')).toStrictEqual([]);
    });
  });

  describe('isWindows', () => {
    it.each([
      ['windows', true],
      ['linux', false],
      [undefined, false],
    ])('guestOs=%p -> %p', (guestOs, expected) => {
      expect(harvester.computed.isWindows.call({ value: { guestOs } })).toBe(expected);
    });
  });

  describe('data', () => {
    const addCloudConfigComment = jest.fn(() => QGA_USER_DATA);

    it('should start a new pool without user data (copied from a Windows pool) with the guest agent', () => {
      const value: any = {};
      const data = harvester.data.call({
        mode: _EDIT, value, addCloudConfigComment, hasInstallAgent: () => false
      });

      expect(data.installAgent).toBe(true);
      expect(data.userData).toStrictEqual(QGA_USER_DATA);
      expect(value.userData).toBeDefined();
    });

    it('should keep the user data of an existing pool', () => {
      const data = harvester.data.call({
        mode: _EDIT, value: { id: 'fleet-default/nc-x', userData: '' }, addCloudConfigComment, hasInstallAgent: () => false
      });

      expect(data.installAgent).toBe(false);
      expect(data.userData).toStrictEqual('');
    });
  });

  describe('updateAgent', () => {
    const agentCtx = (userData: string) => {
      const ctx: any = { userData, $refs: {} };

      ctx.addGuestAgent = harvester.methods.addGuestAgent.bind(ctx);
      ctx.deleteGuestAgent = harvester.methods.deleteGuestAgent.bind(ctx);
      ctx.deleteYamlDocProp = harvester.methods.deleteYamlDocProp.bind(ctx);
      ctx.hasCloudConfigComment = harvester.methods.hasCloudConfigComment.bind(ctx);

      return ctx;
    };

    it('should remove the guest agent stanza even when the user data editor is not rendered', () => {
      const ctx = agentCtx(QGA_USER_DATA);

      harvester.methods.updateAgent.call(ctx, false);

      expect(ctx.userData).not.toContain('qemu-guest-agent');
      expect(ctx.userData.startsWith('#cloud-config')).toBe(true);
    });

    it('should restore the guest agent stanza even when the user data editor is not rendered', () => {
      const ctx = agentCtx('#cloud-config\npackage_update: true\n');

      harvester.methods.updateAgent.call(ctx, true);

      expect(ctx.userData).toContain('qemu-guest-agent');
      expect(ctx.userData).toContain('systemctl');
    });
  });

  describe('watch isWindows', () => {
    const { handler } = harvester.watch.isWindows;

    it('should run on init, so a pool that starts as Windows loses the guest agent stanza', () => {
      expect(harvester.watch.isWindows.immediate).toBe(true);

      const ctx = {
        installAgent: true, disabledEdit: false, updateAgent: jest.fn()
      };

      handler.call(ctx, true, undefined);

      expect(ctx.installAgent).toBe(false);
      expect(ctx.updateAgent).toHaveBeenCalledWith(false);
    });

    it('should restore the guest agent when switching back to Linux', () => {
      const ctx = {
        installAgent: false, disabledEdit: false, updateAgent: jest.fn()
      };

      handler.call(ctx, false, true);

      expect(ctx.installAgent).toBe(true);
      expect(ctx.updateAgent).toHaveBeenCalledWith(true);
    });

    it('should not touch the user data of a Linux pool on init', () => {
      const ctx = {
        installAgent: false, disabledEdit: false, updateAgent: jest.fn()
      };

      handler.call(ctx, false, undefined);

      expect(ctx.updateAgent).not.toHaveBeenCalled();
    });

    it('should not rewrite the user data of an existing pool', () => {
      const ctx = {
        installAgent: true, disabledEdit: true, updateAgent: jest.fn()
      };

      handler.call(ctx, true, undefined);

      expect(ctx.installAgent).toBe(true);
      expect(ctx.updateAgent).not.toHaveBeenCalled();
    });
  });
});
