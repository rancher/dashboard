import { SETTING } from './settings';
import { CURRENT_RANCHER_VERSION, isRancherPrime } from './version';
import { getSharedState, setSharedState } from './shared-state';
import { requireAsset } from '@shell/utils/require-asset';

export const ANY = 0;
export const STANDARD = 1;
export const CUSTOM = 2;
export const DOCS_BASE = `https://ranchermanager.docs.rancher.com/v${ CURRENT_RANCHER_VERSION }`;

const STANDARD_VENDOR = 'Rancher Community';
const STANDARD_PRODUCT = 'Explorer';
const PRIME_VENDOR = 'Rancher Prime';

// Mode, vendor, product and brand are held in shared state rather than in module variables so that
// the copy of the shell an extension bundles reads what Rancher set - see `@shell/config/shared-state`

export function setMode(m) {
  setSharedState('mode', m);
}

export function setVendor(v) {
  setSharedState('vendor', v);
  setTitle();
}

export function setProduct(p) {
  setSharedState('product', p);
}

export function setBrand(b) {
  setSharedState('brand', b);
}

// -------------------------------------

export function getMode() {
  return getSharedState('mode', STANDARD);
}

export function getBrand() {
  return getSharedState('brand', null);
}

export function isStandard() {
  return getMode() === STANDARD;
}

export function matches(pl) {
  if ( pl === ANY ) {
    return true;
  }

  return pl === getMode();
}

export function getVendor() {
  const vendor = getSharedState('vendor', SETTING.PL_RANCHER_VALUE);

  if ( !vendor || vendor === SETTING.PL_RANCHER_VALUE ) {
    // If using the default 'rancher' vendor then return either Community or Prime based as appropriate
    return isRancherPrime() ? PRIME_VENDOR : STANDARD_VENDOR;
  }

  // Return the custom vendor if it's not the default 'rancher' value
  return vendor;
}

export function getProduct() {
  return getSharedState('product', STANDARD_PRODUCT);
}

export function setTitle() {
  const v = getVendor();

  if (v === 'Harvester') {
    const ico = requireAsset(`~shell/assets/images/pl/harvester.png`);

    document.title = 'Harvester';
    const link = document.createElement('link');

    link.hid = 'icon';
    link.rel = 'icon';
    link.type = 'image/x-icon';
    link.hrefv = ico;
    const head = document.getElementsByTagName('head')[0];

    head.appendChild(link);
  }
}
