/**
 * Store version data retrieved from the backend /rancherversion API
 */
// DEV-ONLY MOCK (design-pipeline rancher/ux#589): pretend to be Rancher Prime. Remove before shipping.
import { devMockPrime } from '@shell/utils/prime-extensions-dev-mock';

let _versionData = {
  Version:      '',
  RancherPrime: 'false',
  GitCommit:    '',
};
let _kubeVersionData = {};

export function isRancherPrime() {
  if (devMockPrime()) {
    return true;
  }

  return _versionData.RancherPrime?.toLowerCase() === 'true';
}

export function getVersionData() {
  return _versionData;
}

export function setVersionData(v) {
  // Remove any properties on 'v' we don't want
  _versionData = JSON.parse(JSON.stringify(v));
}

export function getKubeVersionData() {
  return _kubeVersionData;
}

export function setKubeVersionData(v) {
  // Remove any properties on 'v' we don't want
  _kubeVersionData = JSON.parse(JSON.stringify(v));
}

export const CURRENT_RANCHER_VERSION = '2.16';
