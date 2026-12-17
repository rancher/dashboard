import {
  getKubeVersionData, getVersionData, isRancherPrime, setKubeVersionData, setVersionData
} from '@shell/config/version';

/**
 * Forget what Rancher shared, as if the page had just loaded
 */
function clearSharedState() {
  (globalThis as unknown as { __rancherSharedState?: unknown }).__rancherSharedState = undefined;
}

/**
 * A second copy of the module, as an extension gets when it bundles its own `@shell`
 */
function extensionCopy(): typeof import('@shell/config/version') {
  let copy: typeof import('@shell/config/version') | undefined;

  jest.isolateModules(() => {
    copy = require('@shell/config/version');
  });

  if (!copy) {
    throw new Error('Failed to load a second copy of @shell/config/version');
  }

  return copy;
}

describe('fx: getVersionData', () => {
  beforeEach(() => {
    clearSharedState();
  });

  it('should return the defaults before Rancher has fetched the version', () => {
    expect(getVersionData()).toStrictEqual({
      Version: '', RancherPrime: 'false', GitCommit: ''
    });
  });

  it('should return what was set', () => {
    setVersionData({
      Version: 'v2.16.0', RancherPrime: 'true', GitCommit: 'abc123'
    });

    expect(getVersionData()).toStrictEqual({
      Version: 'v2.16.0', RancherPrime: 'true', GitCommit: 'abc123'
    });
  });

  it('should drop properties that are not JSON serialisable', () => {
    setVersionData({ Version: 'v2.16.0', notWanted: () => 'nope' });

    expect(getVersionData()).toStrictEqual({ Version: 'v2.16.0' });
  });
});

describe('fx: getKubeVersionData', () => {
  beforeEach(() => {
    clearSharedState();
  });

  it('should return an empty object before Rancher has fetched the kube version', () => {
    expect(getKubeVersionData()).toStrictEqual({});
  });

  it('should return what was set', () => {
    setKubeVersionData({ gitVersion: 'v1.33.0' });

    expect(getKubeVersionData()).toStrictEqual({ gitVersion: 'v1.33.0' });
  });
});

describe('fx: isRancherPrime', () => {
  beforeEach(() => {
    clearSharedState();
  });

  it('should be false before Rancher has fetched the version', () => {
    expect(isRancherPrime()).toBe(false);
  });

  it.each([
    ['true', true],
    ['TRUE', true],
    ['True', true],
    ['false', false],
    ['', false],
    [undefined, false],
  ])('should be %p for RancherPrime %p', (rancherPrime, expected) => {
    setVersionData({ RancherPrime: rancherPrime });

    expect(isRancherPrime()).toBe(expected);
  });
});

describe('an extension with its own copy of the module', () => {
  beforeEach(() => {
    clearSharedState();
  });

  it('should see the version Rancher fetched', () => {
    setVersionData({
      Version: 'v2.16.0', RancherPrime: 'true', GitCommit: 'abc123'
    });

    const copy = extensionCopy();

    expect(copy.isRancherPrime()).toBe(true);
    expect(copy.getVersionData()).toStrictEqual({
      Version: 'v2.16.0', RancherPrime: 'true', GitCommit: 'abc123'
    });
  });

  it('should see the kube version Rancher fetched', () => {
    setKubeVersionData({ gitVersion: 'v1.33.0' });

    expect(extensionCopy().getKubeVersionData()).toStrictEqual({ gitVersion: 'v1.33.0' });
  });

  it('should keep its defaults on a Rancher that shares nothing', () => {
    const copy = extensionCopy();

    expect(copy.isRancherPrime()).toBe(false);
    expect(copy.getVersionData()).toStrictEqual({
      Version: '', RancherPrime: 'false', GitCommit: ''
    });
  });
});
