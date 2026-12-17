import { mount, flushPromises } from '@vue/test-utils';
import SecretSelector from '@shell/components/form/SecretSelector.vue';

jest.mock('@shell/components/form/labeled-select-utils/labeled-select.utils', () => ({
  labelSelectPaginationFunction: jest.fn().mockResolvedValue({
    page: [{
      id: 'ns/s1', name: 's1', _type: 'Opaque', metadata: { name: 's1', namespace: 'ns' }, data: { username: 'x', password: 'y' }
    }],
    pages: 1,
    total: 1
  })
}));

jest.mock('vuex', () => ({ ...jest.requireActual('vuex'), useStore: () => mockStore }));

const mockStore = {
  getters: {
    currentStore:                () => 'cluster',
    'cluster/schema':            () => ({ attributes: { namespaced: true } }),
    'cluster/paginationEnabled': () => true,
    'cluster/all':               () => [],
    'i18n/t':                    (key: string) => key,
    'prefs/get':                 () => undefined,
  },
  dispatch: jest.fn().mockResolvedValue(undefined),
};

const mountSelector = async(props: Record<string, unknown>) => {
  const wrapper = mount(SecretSelector, {
    props:  { namespace: 'ns', ...props },
    global: {
      mocks:  { $store: mockStore, $fetchState: { pending: false } },
      // As the app's fetch plugin: run a component's `fetch()` from `created`
      mixins: [{
        created() {
          this.$options.fetch?.call(this);
        }
      }]
    }
  });

  await flushPromises();

  return wrapper;
};

describe('component: SecretSelector', () => {
  describe('with server-side pagination, before the dropdown is opened', () => {
    it.each(['edit', 'view'])('should show None when no secret is chosen in %s mode', async(mode) => {
      const wrapper = await mountSelector({ mode, value: undefined });

      expect(wrapper.find('.vs__selected').text()).toStrictEqual('None');
    });

    it('should offer the chosen secret\'s keys', async() => {
      const wrapper = await mountSelector({
        mode:            'edit',
        showKeySelector: true,
        value:           { valueFrom: { secretKeyRef: { name: 's1', key: 'username' } } },
      });

      expect(wrapper.vm.keys).toStrictEqual([{ label: 'username', value: 'username' }, { label: 'password', value: 'password' }]);
    });
  });
});
