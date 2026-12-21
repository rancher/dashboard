import Secret from '@shell/models/secret';
import { VIRTUAL_TYPES } from '@shell/config/types';
import { doneLocationAfterRemove } from '@shell/utils/prompt-remove';

describe('class Secret (seen from Fleet)', () => {
  const WORKSPACE = 'fleet-default';

  const FLEET_LIST = {
    name:   'c-cluster-product-resource',
    params: {
      product: 'fleet', cluster: '_', resource: VIRTUAL_TYPES.FLEET_SECRETS
    }
  };

  const secret = (productId: string, route: object = {}) => {
    const instance = new Secret({ type: 'secret', metadata: { name: 'auth-abcde', namespace: WORKSPACE } }, {
      rootGetters: {
        productId,
        'i18n/t':            (key: string, { count }: { count: number }) => `${ key } (${ count })`,
        'type-map/labelFor': () => 'Secrets',
      }
    });

    jest.spyOn(instance, 'currentRoute').mockReturnValue(route);

    return instance;
  };

  it('should stay in Fleet > Secrets in the Fleet product', () => {
    const instance = secret('fleet');

    expect(instance.isFleetScoped).toBe(true);
    expect(instance.detailLocation).toStrictEqual({
      name:   `c-cluster-product-${ VIRTUAL_TYPES.FLEET_SECRETS }-namespace-id`,
      params: {
        product: 'fleet', cluster: '_', namespace: WORKSPACE, resource: VIRTUAL_TYPES.FLEET_SECRETS, id: 'auth-abcde'
      }
    });
    expect(instance.listLocation).toStrictEqual(FLEET_LIST);
  });

  it('should lead its breadcrumb back to Fleet > Secrets', () => {
    const instance = secret('fleet');

    expect(instance.parentNameOverride).toStrictEqual('typeLabel.fleetsecret (2)');
    expect(instance.parentLocationOverride).toStrictEqual(FLEET_LIST);
  });

  it('should go back to the list after a delete from its page', () => {
    const instance = secret('fleet');

    jest.spyOn(instance, 'currentRoute').mockReturnValue(instance.detailLocation);

    expect(doneLocationAfterRemove([instance])).toStrictEqual(FLEET_LIST);
  });

  it('should stay on the list, with its search, after a delete from the list', () => {
    const instance = secret('fleet', { ...FLEET_LIST, query: { q: 'auth' } });

    expect(instance.doneOverride).toBeUndefined();
    expect(doneLocationAfterRemove([instance])).toStrictEqual({});
  });

  it('should be a plain secret elsewhere', () => {
    const instance = secret('explorer');

    expect(instance.isFleetScoped).toBe(false);
    expect(instance.doneOverride).toBeUndefined();
    expect(instance.parentNameOverride).toBeUndefined();
    expect(instance.parentLocationOverride).not.toStrictEqual(FLEET_LIST);
  });
});
