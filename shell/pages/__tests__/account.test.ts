import { shallowMount } from '@vue/test-utils';
import Account from '@shell/pages/account/index.vue';
import { MANAGEMENT, NORMAN } from '@shell/config/types';

const t = (key: string) => `%${ key }%`;

function createWrapper(viewInApi: boolean) {
  const dispatch = jest.fn((action: string, ..._args: any[]) => {
    if (action === 'auth/getSelfUser') {
      return Promise.resolve({ canGetUser: true, status: { userID: 'u-1' } });
    }

    return Promise.resolve([]);
  });

  const wrapper = shallowMount(Account as any, {
    global: {
      mocks: {
        $fetchState: { pending: false },
        $route:      { name: 'account', params: {} },
        $store:      {
          getters: {
            'i18n/t':              t,
            'prefs/get':           () => viewInApi,
            'auth/enabled':        false,
            'auth/principalId':    'local://u-1',
            'rancher/byId':        () => ({ id: 'local://u-1' }),
            'rancher/schemaFor':   () => ({ id: NORMAN.TOKEN }),
            'type-map/headersFor': () => [],
          },
          dispatch,
        },
      },
    },
  });

  return { wrapper, dispatch };
}

describe('page: account', () => {
  describe('API endpoint', () => {
    it.each([true, false])('is not on the page when the view-in-api preference is %p', (viewInApi) => {
      const { wrapper } = createWrapper(viewInApi);

      expect(wrapper.findComponent({ name: 'CopyToClipboardText' }).exists()).toStrictEqual(false);
      expect(wrapper.find('.api-url').exists()).toStrictEqual(false);
      expect(wrapper.html()).not.toContain('apiEndpoint');
      expect(wrapper.html()).not.toContain('/v3');
    });

    it('does not request the settings in fetch', async() => {
      const { wrapper, dispatch } = createWrapper(true);

      await (Account as any).fetch.call(wrapper.vm);

      expect(dispatch).not.toHaveBeenCalledWith('management/findAll', { type: MANAGEMENT.SETTING });
    });
  });

  describe('API keys', () => {
    it('keeps the heading, the create button and the keys list', () => {
      const { wrapper } = createWrapper(true);

      expect(wrapper.find('[data-testid="account_create_api_keys"]').exists()).toStrictEqual(true);
      expect(wrapper.findAllComponents({ name: 'RcHeading' })).toHaveLength(2);
      expect(wrapper.findComponent({ name: 'ResourceTable' }).exists()).toStrictEqual(true);
    });

    it('still loads the keys in fetch', async() => {
      const { wrapper, dispatch } = createWrapper(true);

      await (Account as any).fetch.call(wrapper.vm);

      expect(dispatch).toHaveBeenCalledWith('rancher/findAll', { type: NORMAN.TOKEN });
    });
  });
});
