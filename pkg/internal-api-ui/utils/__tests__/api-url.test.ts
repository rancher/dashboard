import {
  apiPathOf, apiRootOf, apiUrlOf, clusterOfRoot, originsOf
} from '../api-url';

describe('api-url', () => {
  const origin = window.location.origin;

  describe('apiRootOf', () => {
    it.each([
      ['/v3', '/v3'],
      ['/v3/clusters', '/v3'],
      ['/v1', '/v1'],
      ['/v1/pods/ns/x', '/v1'],
      ['/k8s/clusters/c-1/v1', '/k8s/clusters/c-1/v1'],
      ['/k8s/clusters/c-1/v1/pods/ns/x', '/k8s/clusters/c-1/v1'],
    ])('should give the root of %s', (path, expected) => {
      expect(apiRootOf(path)).toStrictEqual(expected);
    });

    it.each([
      ['/apis'],
      ['/v1-public'],
      ['/foo'],
      ['/v10/pods'],
    ])('should give undefined for %s', (path) => {
      expect(apiRootOf(path)).toBeUndefined();
    });
  });

  describe('apiUrlOf', () => {
    it.each([
      ['/v1/pods'],
      ['/v3/clusters'],
      ['/k8s/clusters/c-1/v1/pods/ns/x'],
      ['/v1/configmaps?pagesize=10&filter=a=b&filter=c=d&exclude=metadata.managedFields'],
    ])('should give %s as it is', (url) => {
      expect(apiUrlOf(url)).toStrictEqual(url);
    });

    it('should give the path and query of an absolute url on the page\'s origin', () => {
      expect(apiUrlOf(`${ origin }/v1/pods?limit=5`)).toStrictEqual('/v1/pods?limit=5');
    });

    it.each([
      ['/v1/subscribe'],
      ['/v3/subscribe'],
      ['/k8s/clusters/c-1/v1/subscribe'],
      ['/apis'],
      ['/api/v1/pods'],
      ['/foo'],
      ['http://[bad'],
      ['https://other.example/v1/pods'],
    ])('should give undefined for %s', (url) => {
      expect(apiUrlOf(url)).toBeUndefined();
    });

    it('should accept an origin passed in `origins`', () => {
      expect(apiUrlOf('https://other.example/v1/pods?a=b', ['https://other.example'])).toStrictEqual('/v1/pods?a=b');
    });

    it('should still refuse an origin that isn\'t passed in `origins`', () => {
      expect(apiUrlOf('https://third.example/v1/pods', ['https://other.example'])).toBeUndefined();
    });
  });

  describe('apiPathOf', () => {
    it.each([
      ['https://anything.example/v3/clusters?limit=2', '/v3/clusters?limit=2'],
      [`${ origin }/v1/pods`, '/v1/pods'],
      ['/v1/pods?x=1', '/v1/pods?x=1'],
      ['/v1/configmaps', '/v1/configmaps'],
    ])('should give %s as a path and query', (url, expected) => {
      expect(apiPathOf(url)).toStrictEqual(expected);
    });

    it('should not rewrite /v1 to a local cluster url', () => {
      expect(apiPathOf('https://host.example/v1/pods')).toStrictEqual('/v1/pods');
    });
  });

  describe('originsOf', () => {
    it('should give the host of the body\'s self link', () => {
      expect(originsOf({ links: { self: 'https://api.example:8443/v1/pods/x' } })).toStrictEqual(['https://api.example:8443']);
    });

    it.each([
      ['no body', undefined],
      ['no links', {}],
      ['a self link that isn\'t a url', { links: { self: 'not a url' } }],
    ])('should give none for %s', (_, body) => {
      expect(originsOf(body)).toStrictEqual([]);
    });
  });

  describe('clusterOfRoot', () => {
    it.each([
      ['/v1', 'local'],
      ['/k8s/clusters/c-1/v1', 'c-1'],
    ])('should give the cluster of %s', (root, expected) => {
      expect(clusterOfRoot(root)).toStrictEqual(expected);
    });

    it.each([
      ['/v3'],
      [undefined],
      [''],
      ['/k8s/clusters/c-1/v1/pods'],
    ])('should give undefined for %s', (root) => {
      expect(clusterOfRoot(root)).toBeUndefined();
    });
  });
});
