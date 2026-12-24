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
      expect(config.guestOs).toBeUndefined();
      expect(config.userData).toBeUndefined();
    });

    it('should clear the Windows image of a pool added from a Windows pool', () => {
      const config: any = new HciMachineConfig({});
      const diskInfo = JSON.stringify({
        disks: [
          {
            imageName: 'default/win2022', bootOrder: 1, size: 60
          },
          { storageClassName: 'longhorn', size: 10 },
        ]
      });

      config.applyDefaults(0, [pool({ guestOs: 'windows', diskInfo })]);

      expect(config.imageName).toStrictEqual('');
      expect(JSON.parse(config.diskInfo).disks).toStrictEqual([
        {
          imageName: '', bootOrder: 1, size: 60
        },
        { storageClassName: 'longhorn', size: 10 },
      ]);
    });

    it('should keep the image of a pool added from a Linux pool', () => {
      const config: any = new HciMachineConfig({});
      const diskInfo = JSON.stringify({ disks: [{ imageName: 'default/ubuntu', bootOrder: 1 }] });

      config.applyDefaults(0, [pool({ guestOs: 'linux', diskInfo })]);

      expect(config.imageName).toStrictEqual('default/image');
      expect(JSON.parse(config.diskInfo).disks[0].imageName).toStrictEqual('default/ubuntu');
    });
  });
});
