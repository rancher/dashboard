import {
  ANY, CUSTOM, STANDARD, getBrand, getMode, getProduct, getVendor, isStandard, matches, setBrand, setMode, setProduct, setVendor
} from '@shell/config/private-label';
import { setVersionData } from '@shell/config/version';

/**
 * Forget what Rancher shared, as if the page had just loaded
 */
function clearSharedState() {
  (globalThis as unknown as { __rancherSharedState?: unknown }).__rancherSharedState = undefined;
}

/**
 * A second copy of the module, as an extension gets when it bundles its own `@shell`
 */
function extensionCopy(): typeof import('@shell/config/private-label') {
  let copy: typeof import('@shell/config/private-label') | undefined;

  jest.isolateModules(() => {
    copy = require('@shell/config/private-label');
  });

  if (!copy) {
    throw new Error('Failed to load a second copy of @shell/config/private-label');
  }

  return copy;
}

describe('fx: getVendor', () => {
  beforeEach(() => {
    clearSharedState();
  });

  it('should be Rancher Community before any setting has been read', () => {
    expect(getVendor()).toBe('Rancher Community');
  });

  it('should be Rancher Prime before any ui-pl setting has been read on Prime', () => {
    setVersionData({ RancherPrime: 'true' });

    expect(getVendor()).toBe('Rancher Prime');
  });

  it.each([
    ['', 'false', 'Rancher Community'],
    [null, 'false', 'Rancher Community'],
    ['', 'true', 'Rancher Prime'],
    [null, 'true', 'Rancher Prime'],
  ])('should fall back when ui-pl is %p and RancherPrime is %s', (vendor, isPrime, expected) => {
    setVersionData({ RancherPrime: isPrime });
    setVendor(vendor);

    expect(getVendor()).toBe(expected);
  });

  it('should be Rancher Community when ui-pl is rancher and this is not Prime', () => {
    setVendor('rancher');

    expect(getVendor()).toBe('Rancher Community');
  });

  it('should be Rancher Prime when ui-pl is rancher and this is Prime', () => {
    setVersionData({ RancherPrime: 'true' });
    setVendor('rancher');

    expect(getVendor()).toBe('Rancher Prime');
  });

  it('should be the private label vendor when ui-pl is not rancher', () => {
    setVersionData({ RancherPrime: 'true' });
    setVendor('SUSE Rancher');

    expect(getVendor()).toBe('SUSE Rancher');
  });
});

describe('fx: getBrand', () => {
  beforeEach(() => {
    clearSharedState();
  });

  it('should be null before the ui-brand setting has been read', () => {
    expect(getBrand()).toBeNull();
  });

  it('should be the brand that was set', () => {
    setBrand('suse');

    expect(getBrand()).toBe('suse');
  });

  it('should be null again when the brand is cleared', () => {
    setBrand('suse');
    setBrand(null);

    expect(getBrand()).toBeNull();
  });
});

describe('fx: getMode', () => {
  beforeEach(() => {
    clearSharedState();
  });

  it('should be STANDARD by default', () => {
    expect(getMode()).toBe(STANDARD);
    expect(isStandard()).toBe(true);
  });

  it('should be the mode that was set', () => {
    setMode(CUSTOM);

    expect(getMode()).toBe(CUSTOM);
    expect(isStandard()).toBe(false);
  });
});

describe('fx: matches', () => {
  beforeEach(() => {
    clearSharedState();
    setMode(CUSTOM);
  });

  it('should match ANY whatever the mode', () => {
    expect(matches(ANY)).toBe(true);
  });

  it('should match the current mode', () => {
    expect(matches(CUSTOM)).toBe(true);
  });

  it('should not match another mode', () => {
    expect(matches(STANDARD)).toBe(false);
  });
});

describe('fx: getProduct', () => {
  beforeEach(() => {
    clearSharedState();
  });

  it('should be Explorer by default', () => {
    expect(getProduct()).toBe('Explorer');
  });

  it('should be the product that was set', () => {
    setProduct('Harvester');

    expect(getProduct()).toBe('Harvester');
  });
});

describe('an extension with its own copy of the module', () => {
  beforeEach(() => {
    clearSharedState();
  });

  it('should show Rancher Prime on a Prime Rancher', () => {
    setVersionData({ RancherPrime: 'true' });
    setVendor('rancher');

    expect(extensionCopy().getVendor()).toBe('Rancher Prime');
  });

  it('should show Rancher Prime on a Prime Rancher before setVendor is called', () => {
    setVersionData({ RancherPrime: 'true' });

    expect(extensionCopy().getVendor()).toBe('Rancher Prime');
  });

  it('should show the private label vendor and brand', () => {
    setVendor('SUSE Rancher');
    setBrand('suse');

    const copy = extensionCopy();

    expect(copy.getVendor()).toBe('SUSE Rancher');
    expect(copy.getBrand()).toBe('suse');
  });

  it('should keep its defaults on a Rancher that shares nothing', () => {
    const copy = extensionCopy();

    expect(copy.getVendor()).toBe('Rancher Community');
    expect(copy.getBrand()).toBeNull();
    expect(copy.getProduct()).toBe('Explorer');
    expect(copy.getMode()).toBe(STANDARD);
  });
});
