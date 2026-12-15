import Secret from '@shell/models/secret';
import { VIRTUAL_TYPES } from '@shell/config/types';

describe('class Secret (seen from Fleet)', () => {
  const WORKSPACE = 'fleet-default';

  const secret = (productId: string) => new Secret({ type: 'secret', metadata: { name: 'auth-abcde', namespace: WORKSPACE } }, { rootGetters: { productId } });

  it('should stay in Fleet > Secrets in the Fleet product', () => {
    const instance = secret('fleet');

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
    expect(instance.doneOverride).toStrictEqual(instance.listLocation);
  });

  it('should be a plain secret elsewhere', () => {
    expect(secret('explorer').isFleetScoped).toBe(false);
    expect(secret('explorer').doneOverride).toBeUndefined();
  });
});
