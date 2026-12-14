import Secret from '@shell/models/secret';
import GitRepo from '@shell/models/fleet.cattle.io.gitrepo.js';
import HelmOp from '@shell/models/fleet.cattle.io.helmop.js';
import FleetPolicy from '@shell/models/fleet.cattle.io.policy';
import { FLEET, VIRTUAL_TYPES } from '@shell/config/types';

describe('class Secret (seen from Fleet)', () => {
  const WORKSPACE = 'fleet-default';

  const withStore = (resources: Record<string, object[]>, { productId = 'fleet', schemas = true } = {}) => {
    const rootGetters: Record<string, unknown> = {
      productId,
      'management/schemaFor': () => (schemas ? {} : undefined),
      'management/all':       (type: string) => resources[type] || [],
    };
    const ctx = { rootGetters, dispatch: jest.fn(() => Promise.resolve([])) };
    const secret = (name: string, namespace = WORKSPACE) => new Secret({ type: 'secret', metadata: { name, namespace } }, ctx);

    return { ctx, secret };
  };

  const appBundles = (ctx: object) => ({
    [FLEET.GIT_REPO]: [
      new GitRepo({
        type: FLEET.GIT_REPO, metadata: { name: 'repo', namespace: WORKSPACE }, spec: { clientSecretName: 'shared', helmSecretName: 'shared' }
      }, ctx),
      new GitRepo({
        type: FLEET.GIT_REPO, metadata: { name: 'elsewhere', namespace: 'fleet-local' }, spec: { clientSecretName: 'shared' }
      }, ctx),
    ],
    [FLEET.HELM_OP]: [
      new HelmOp({
        type: FLEET.HELM_OP, metadata: { name: 'named', namespace: WORKSPACE }, spec: { helmSecretName: 'own' }
      }, ctx),
      new HelmOp({
        type: FLEET.HELM_OP, metadata: { name: 'bare', namespace: WORKSPACE }, spec: {}
      }, ctx),
    ],
    [FLEET.POLICY]: [
      new FleetPolicy({
        type: FLEET.POLICY, metadata: { name: 'policy', namespace: WORKSPACE }, helmOp: { defaultHelmSecretName: 'default' }
      }, ctx),
    ],
  });

  describe('fleetUses', () => {
    it('should list each App Bundle of its workspace that uses it, once per role', () => {
      const resources: Record<string, object[]> = {};
      const { ctx, secret } = withStore(resources);

      Object.assign(resources, appBundles(ctx));

      expect(secret('shared').fleetUses.map(({ role, resource }) => `${ resource.metadata.name }:${ role }`)).toStrictEqual(['repo:gitAuth', 'repo:gitHelmAuth']);
    });

    it('should count a Policy default as a use by every HelmOp that names no credentials, and by the Policy', () => {
      const resources: Record<string, object[]> = {};
      const { ctx, secret } = withStore(resources);

      Object.assign(resources, appBundles(ctx));

      const uses = secret('default').fleetUses;

      expect(uses.map(({ role, resource }) => `${ resource.metadata.name }:${ role }`)).toStrictEqual(['bare:helmAuthDefault', 'policy:helmDefault']);
      expect(secret('default').fleetAppBundles.map((resource: { metadata: { name: string } }) => resource.metadata.name)).toStrictEqual(['bare']);
    });

    it('should not be used by anything the user cannot read', () => {
      const resources: Record<string, object[]> = {};
      const { ctx, secret } = withStore(resources, { schemas: false });

      Object.assign(resources, appBundles(ctx));

      expect(secret('shared').fleetUses).toStrictEqual([]);
    });
  });

  describe('fetchFleetUses', () => {
    it('should load the GitRepos, HelmOps and Policies of its workspace only', async() => {
      const { ctx, secret } = withStore({});

      await expect(secret('any').fetchFleetUses()).resolves.toStrictEqual([]);

      expect(ctx.dispatch).toHaveBeenCalledTimes(3);
      [FLEET.GIT_REPO, FLEET.HELM_OP, FLEET.POLICY].forEach((type) => {
        expect(ctx.dispatch).toHaveBeenCalledWith('management/findAll', { type, opt: { namespaced: WORKSPACE } }, { root: true });
      });
    });

    it('should return the types the user cannot read', async() => {
      const { ctx, secret } = withStore({}, { schemas: false });

      await expect(secret('any').fetchFleetUses()).resolves.toStrictEqual([FLEET.GIT_REPO, FLEET.HELM_OP, FLEET.POLICY]);
      expect(ctx.dispatch).not.toHaveBeenCalled();
    });
  });

  describe('locations', () => {
    it('should stay in Fleet > Secrets in the Fleet product', () => {
      const { secret } = withStore({});
      const instance = secret('auth-abcde');

      expect(instance.isFleetScoped).toBe(true);
      expect(instance.detailLocation).toStrictEqual({
        name:   `c-cluster-product-${ VIRTUAL_TYPES.FLEET_SECRETS }-namespace-id`,
        params: {
          product: 'fleet', cluster: '_', namespace: WORKSPACE, resource: VIRTUAL_TYPES.FLEET_SECRETS, id: 'auth-abcde'
        }
      });
      expect(instance.listLocation).toStrictEqual({
        name:   'c-cluster-product-resource',
        params: {
          product: 'fleet', cluster: '_', resource: VIRTUAL_TYPES.FLEET_SECRETS
        }
      });
      expect(instance.promptRemoveWidth).toBe(760);
    });

    it('should be a plain secret elsewhere', () => {
      const { secret } = withStore({}, { productId: 'explorer' });

      expect(secret('auth-abcde').isFleetScoped).toBe(false);
      expect(secret('auth-abcde').promptRemoveWidth).toBeUndefined();
    });
  });
});
