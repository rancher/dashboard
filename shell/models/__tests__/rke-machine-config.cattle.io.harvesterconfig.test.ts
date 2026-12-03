import HciMachineConfig from '@shell/models/rke-machine-config.cattle.io.harvesterconfig';

describe('class HciMachineConfig', () => {
  describe('applyDefaults', () => {
    const pool = (config: any) => ({
      config: {
        id: 'fleet-default/nc-x', metadata: { name: 'nc-x' }, cpuCount: '4', imageName: 'default/image', ...config
      }
    });

    it('should copy the active pool config', () => {
      const config: any = new HciMachineConfig({});

      config.applyDefaults(0, [pool({ guestOs: 'linux', userData: 'I2Nsb3VkLWNvbmZpZw==' })]);

      expect(config.cpuCount).toStrictEqual('4');
      expect(config.guestOs).toStrictEqual('linux');
      expect(config.userData).toStrictEqual('I2Nsb3VkLWNvbmZpZw==');
      expect(config.id).toBeUndefined();
    });

    it('should start a pool added from a Windows pool as a Linux pool, without the Windows user data', () => {
      const config: any = new HciMachineConfig({});

      config.applyDefaults(0, [pool({ guestOs: 'windows', userData: 'I2Nsb3VkLWNvbmZpZw==' })]);

      expect(config.cpuCount).toStrictEqual('4');
      expect(config.imageName).toStrictEqual('default/image');
      expect(config.guestOs).toBeUndefined();
      expect(config.userData).toBeUndefined();
    });
  });
});
