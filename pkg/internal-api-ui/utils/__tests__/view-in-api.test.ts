import { apiPagePath, canViewInApi } from '../view-in-api';
import { GLOBAL_PATH } from '../../routing';
import { VIEW_IN_API } from '@shell/store/prefs';

describe('view-in-api', () => {
  describe('canViewInApi', () => {
    it('should be true when the preference is on', () => {
      const get = jest.fn().mockReturnValue(true);

      expect(canViewInApi({ 'prefs/get': get })).toStrictEqual(true);
      expect(get).toHaveBeenCalledWith(VIEW_IN_API);
    });

    it.each([
      [true, true],
      [false, false],
      [undefined, false],
    ])('should give the preference %s as %s', (pref, expected) => {
      expect(canViewInApi({ 'prefs/get': () => pref })).toStrictEqual(expected);
    });

    it('should be false when the preference is not defined and the getter throws', () => {
      expect(canViewInApi({
        'prefs/get': () => {
          throw new Error('undefined pref');
        }
      })).toStrictEqual(false);
    });
  });

  describe('apiPagePath', () => {
    it('should give the global page with the url as the api query', () => {
      expect(apiPagePath('/v1/configmaps/ns/x?a=b', false)).toStrictEqual({ path: GLOBAL_PATH, query: { api: '/v1/configmaps/ns/x?a=b' } });
    });

    it('should drop the host of an absolute link', () => {
      expect(apiPagePath('https://host.example/v3/clusters/local', false).query.api).toStrictEqual('/v3/clusters/local');
    });

    it('should make a cluster store /v1 link the cluster\'s /k8s/clusters one', () => {
      expect(apiPagePath('/v1/pods/ns/x', true, 'c-1').query.api).toStrictEqual('/k8s/clusters/c-1/v1/pods/ns/x');
    });

    it('should make a cluster store /v1 link on local the local /k8s/clusters one', () => {
      expect(apiPagePath('/v1/pods', true, 'local').query.api).toStrictEqual('/k8s/clusters/local/v1/pods');
    });

    it.each([
      [false],
      [true],
    ])('should leave a /k8s/clusters/c-1/v1 link as it is (cluster store %s)', (isClusterStore) => {
      expect(apiPagePath('/k8s/clusters/c-1/v1/pods?a=b', isClusterStore, 'c-2').query.api).toStrictEqual('/k8s/clusters/c-1/v1/pods?a=b');
    });

    it('should use only the path of an absolute link on another host and keep its query', () => {
      expect(apiPagePath('https://other.example/v3/projects/x?q=1', false).query.api).toStrictEqual('/v3/projects/x?q=1');
    });

    it.each([
      ['not a cluster store', '/v1/pods', false, 'c-1', '/v1/pods'],
      ['no cluster id', '/v1/pods', true, undefined, '/v1/pods'],
      ['a /v3 link', '/v3/clusters', true, 'c-1', '/v3/clusters'],
    ])('should leave the path alone for %s', (_, url, isClusterStore, clusterId, expected) => {
      expect(apiPagePath(url, isClusterStore, clusterId).query.api).toStrictEqual(expected);
    });
  });
});
