import { init } from '@shell/config/product/fleet';
import { SECRET, VIRTUAL_TYPES } from '@shell/config/types';

describe('product: fleet', () => {
  const optionsOf = (type: string) => {
    const commit = jest.fn();

    init({ commit, getters: { 'i18n/t': (key: string) => key } });

    return commit.mock.calls
      .filter(([name, value]) => name === 'type-map/configureType' && value.match === type)
      .map(([, value]) => value);
  };

  it('should show Secrets with the shell\'s secret pages, counting the workspace\'s secrets in the nav', () => {
    expect(optionsOf(VIRTUAL_TYPES.FLEET_SECRETS)).toStrictEqual([{
      showListMasthead: false, resource: SECRET, subTypes: [SECRET], match: VIRTUAL_TYPES.FLEET_SECRETS, product: 'fleet'
    }]);
  });
});
