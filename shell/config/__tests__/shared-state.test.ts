import { getSharedState, setSharedState } from '@shell/config/shared-state';

/**
 * Forget what Rancher shared, as if the page had just loaded
 */
function clearSharedState() {
  (globalThis as unknown as { __rancherSharedState?: unknown }).__rancherSharedState = undefined;
}

/**
 * A second copy of the module, as an extension gets when it bundles its own `@shell`
 */
function extensionCopy(): typeof import('@shell/config/shared-state') {
  let copy: typeof import('@shell/config/shared-state') | undefined;

  jest.isolateModules(() => {
    copy = require('@shell/config/shared-state');
  });

  if (!copy) {
    throw new Error('Failed to load a second copy of @shell/config/shared-state');
  }

  return copy;
}

describe('fx: getSharedState', () => {
  beforeEach(() => {
    clearSharedState();
  });

  it('should return the default when nothing has been shared', () => {
    expect(getSharedState('vendor', 'Rancher Community')).toBe('Rancher Community');
  });

  it('should return the default when another slot has been shared', () => {
    setSharedState('brand', 'suse');

    expect(getSharedState('vendor', 'Rancher Community')).toBe('Rancher Community');
  });

  it('should return the shared value once it has been set', () => {
    setSharedState('vendor', 'Acme');

    expect(getSharedState('vendor', 'Rancher Community')).toBe('Acme');
  });

  it('should return a shared null rather than the default', () => {
    setSharedState('brand', 'suse');
    setSharedState('brand', null);

    expect(getSharedState('brand', 'suse')).toBeNull();
  });

  it('should round-trip an object slot', () => {
    const versionData = {
      Version: 'v2.16.0', RancherPrime: 'true', GitCommit: 'abc123'
    };
    const defaultVersionData = {
      Version: '', RancherPrime: 'false', GitCommit: ''
    };

    setSharedState('versionData', versionData);

    expect(getSharedState('versionData', defaultVersionData)).toStrictEqual(versionData);
  });
});

describe('fx: setSharedState', () => {
  beforeEach(() => {
    clearSharedState();
  });

  it('should overwrite a value shared earlier', () => {
    setSharedState('vendor', 'Acme');
    setSharedState('vendor', 'Globex');

    expect(getSharedState('vendor', 'Rancher Community')).toBe('Globex');
  });

  it("should be read by an extension's own copy of the module", () => {
    setSharedState('vendor', 'Acme');

    expect(extensionCopy().getSharedState('vendor', 'Rancher Community')).toBe('Acme');
  });

  it("should leave an extension's own copy on its defaults when nothing has been shared", () => {
    expect(extensionCopy().getSharedState('vendor', 'Rancher Community')).toBe('Rancher Community');
  });

  it("should read what an extension's own copy shared", () => {
    extensionCopy().setSharedState('vendor', 'Acme');

    expect(getSharedState('vendor', 'Rancher Community')).toBe('Acme');
  });
});
