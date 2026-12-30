import Token from '@shell/models/token';
import Resource from '@shell/plugins/dashboard-store/resource-class.js';
import { TABLE_ROW_ACTION_ID } from '@shell/core/types';

jest.mock('@shell/config/version', () => ({ getVersionData: () => ({ Version: 'v2.13.0' }) }));

describe('class Token', () => {
  const createToken = () => new Token({
    id:    'token-abc',
    links: { view: '/v3/tokens/token-abc', remove: '/v3/tokens/token-abc' },
  }, {
    getters:     { schemaFor: () => ({ linkFor: jest.fn(), collectionMethods: [] }) },
    dispatch:    jest.fn(),
    rootState:   {},
    rootGetters: {
      'i18n/t':                 (key: string) => key,
      'type-map/hasCustomEdit': () => false,
      'type-map/optionsFor':    () => ({
        isEditable: false, isRemovable: true, isCreatable: false
      }),
      'prefs/get': () => false,
    },
  });

  afterEach(() => jest.restoreAllMocks());

  describe('_availableActions', () => {
    it('keeps only the remove action', () => {
      jest.spyOn(Resource.prototype, 'extensionTableActions', 'get').mockReturnValue([]);

      expect(createToken()._availableActions.map((a: any) => a.action)).toStrictEqual(['promptRemove']);
    });

    it('keeps an extension\'s View in API, by its id, and drops the other extension actions and the divider', () => {
      jest.spyOn(Resource.prototype, 'extensionTableActions', 'get').mockReturnValue([
        { divider: true },
        {
          action: 'custom-table-action-abc', id: TABLE_ROW_ACTION_ID.VIEW_IN_API, enabled: true
        },
        {
          action: 'custom-table-action-def', id: 'extension-action', enabled: true
        },
      ]);

      expect(createToken()._availableActions.map((a: any) => a.action)).toStrictEqual(['promptRemove', 'custom-table-action-abc']);
    });
  });
});
