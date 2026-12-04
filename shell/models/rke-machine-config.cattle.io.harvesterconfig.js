import cloneDeep from 'lodash/cloneDeep';
import merge from 'lodash/merge';
import SteveModel from '@shell/plugins/steve/steve-class';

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
      // Windows user data (it has no guest agent stanza), so the form applies the Linux defaults.
      const fromWindows = copyConfig.guestOs === 'windows';

      if (fromWindows) {
        delete copyConfig.guestOs;
        delete copyConfig.userData;
      }

      merge(this, copyConfig);

      if (fromWindows) {
        delete this.userData;
      }
    }
  }
}
