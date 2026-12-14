import { getSharedState, setSharedState } from './shared-state';

/**
 * Version data retrieved from the backend /rancherversion API.
 *
 * Held in shared state rather than in module variables so that the copy of the shell an extension
 * bundles reads what Rancher set - see `@shell/config/shared-state`
 */
const DEFAULT_VERSION_DATA = {
  Version:      '',
  RancherPrime: 'false',
  GitCommit:    '',
};
const DEFAULT_KUBE_VERSION_DATA = {};

export function isRancherPrime() {
  return getVersionData().RancherPrime?.toLowerCase() === 'true';
}

export function getVersionData() {
  return getSharedState('versionData', DEFAULT_VERSION_DATA);
}

export function setVersionData(v) {
  // Remove any properties on 'v' we don't want
  setSharedState('versionData', JSON.parse(JSON.stringify(v)));
}

export function getKubeVersionData() {
  return getSharedState('kubeVersionData', DEFAULT_KUBE_VERSION_DATA);
}

export function setKubeVersionData(v) {
  // Remove any properties on 'v' we don't want
  setSharedState('kubeVersionData', JSON.parse(JSON.stringify(v)));
}

export const CURRENT_RANCHER_VERSION = '2.16';
