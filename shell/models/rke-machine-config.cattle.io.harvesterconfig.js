import cloneDeep from 'lodash/cloneDeep';
import merge from 'lodash/merge';
import SteveModel from '@shell/plugins/steve/steve-class';

/**
 * Remove the image of every disk that boots from an image (`diskInfo`), and the image of the old single-disk format.
 */
function clearImages(config) {
  if (config.imageName) {
    config.imageName = '';
  }

  if (!config.diskInfo) {
    return;
  }

  try {
    const diskInfo = JSON.parse(config.diskInfo);

    (diskInfo.disks || []).forEach((disk) => {
      if (Object.prototype.hasOwnProperty.call(disk, 'imageName')) {
        disk.imageName = '';
      }
    });

    config.diskInfo = JSON.stringify(diskInfo);
  } catch (e) {
    // Leave a disk configuration that is not valid JSON as it is; the form reports it.
  }
}

export default class HciMachineConfig extends SteveModel {
  applyDefaults(idx, machinePools) {
    const _machinePools = cloneDeep(machinePools);

    if (_machinePools[idx]) {
      const copyConfig = _machinePools[idx]?.config;

      delete copyConfig.id;
      delete copyConfig.links;
      delete copyConfig.metadata;
      delete copyConfig.apiVersion;

      // A new pool starts as a Linux pool, even when it is added from a Windows pool: drop the guest OS and the
      // Windows user data (it has no guest agent stanza), so the form applies the Linux defaults. Also clear the
      // image, so a Linux pool is never provisioned from the Windows image by accident: the user picks one.
      const fromWindows = copyConfig.guestOs === 'windows';

      if (fromWindows) {
        delete copyConfig.guestOs;
        delete copyConfig.userData;
        clearImages(copyConfig);
      }

      merge(this, copyConfig);

      if (fromWindows) {
        delete this.userData;
      }
    }
  }
}
