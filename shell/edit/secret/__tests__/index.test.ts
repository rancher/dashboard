import { shallowMount, VueWrapper } from '@vue/test-utils';
import { createStore } from 'vuex';
import CruSecret from '@shell/edit/secret/index.vue';
import GenericSecretData from '@shell/edit/secret/generic.vue';
import Basic from '@shell/edit/secret/basic.vue';
import Registry from '@shell/edit/secret/registry.vue';
import Ssh from '@shell/edit/secret/ssh.vue';
import Tls from '@shell/edit/secret/tls.vue';
import NameNsDescription from '@shell/components/form/NameNsDescription.vue';
import { _CREATE, _EDIT } from '@shell/config/query-params';
import { FLEET as FLEET_LABELS } from '@shell/config/labels-annotations';
import { VIRTUAL_TYPES } from '@shell/config/types';
import { SECRET_TYPES as TYPES } from '@shell/config/secret';
import { AFTER_SAVE_HOOKS } from '@shell/mixins/child-hook';

const createWrapper = (value: any, mode = _EDIT): VueWrapper<any> => {
  const store = createStore({ getters: { 'i18n/t': () => (key: string) => key } });

  return shallowMount(CruSecret, {
    props: {
      value: {
        metadata: { name: 'my-secret', namespace: 'default' },
        data:     {},
        ...value
      },
      mode,
      realMode: mode,
    },
    global: {
      plugins: [store],
      mocks:   {
        $store: {
          getters: {
            'i18n/t':                (key: string) => key,
            'prefs/get':             () => true,
            currentCluster:          { id: 'local' },
            currentStore:            () => 'cluster',
            'type-map/optionsFor':   () => ({}),
            'i18n/withFallback':     (key: string, args: any, fallback: string) => fallback,
            'type-map/importDetail': () => undefined,
          },
          dispatch: jest.fn(),
        },
        $route:      { name: 'test-route', query: {} },
        $router:     { applyQuery: jest.fn() },
        $fetchState: { pending: false },
      },
      stubs: {
        CruResource: {
          name: 'CruResource', template: '<div><slot /></div>', props: ['canYaml']
        },
        Tabbed: { template: '<div><slot /></div>' },
        Tab:    { template: '<div><slot /></div>' },
      },
    },
  });
};

describe('component: CruSecret', () => {
  describe('helm release secrets', () => {
    it('shows a banner instead of the data editor when editing', () => {
      const wrapper = createWrapper({ _type: TYPES.HELM_RELEASE, isHelmRelease: true });

      expect(wrapper.find('[data-testid="secret-helm-release-banner"]').exists()).toBe(true);
      expect(wrapper.findComponent(GenericSecretData).exists()).toBe(false);
    });

    it('hides the edit as yaml button when editing', () => {
      const wrapper = createWrapper({ _type: TYPES.HELM_RELEASE, isHelmRelease: true });

      expect(wrapper.findComponent({ name: 'CruResource' }).props('canYaml')).toBe(false);
    });

    it('keeps the data editor and edit as yaml button when creating', () => {
      const wrapper = createWrapper({ _type: TYPES.HELM_RELEASE, isHelmRelease: true }, _CREATE);

      expect(wrapper.find('[data-testid="secret-helm-release-banner"]').exists()).toBe(false);
      expect(wrapper.findComponent(GenericSecretData).exists()).toBe(true);
      expect(wrapper.findComponent({ name: 'CruResource' }).props('canYaml')).toBe(true);
    });
  });

  it('keeps the data editor and edit as yaml button when editing other secrets', () => {
    const wrapper = createWrapper({ _type: TYPES.OPAQUE, isHelmRelease: false });

    expect(wrapper.find('[data-testid="secret-helm-release-banner"]').exists()).toBe(false);
    expect(wrapper.findComponent(GenericSecretData).exists()).toBe(true);
    expect(wrapper.findComponent({ name: 'CruResource' }).props('canYaml')).toBe(true);
  });

  describe('nameRules', () => {
    it.each([
      ['Kubernetes secret', false, 'metadata.name'],
      ['cloud credential', true, 'cloudCredentialName'],
    ])('should use the %s name rules', (_, isCloud, path) => {
      const getRules = jest.fn(() => []);

      (CruSecret as any).computed.nameRules.call({ isCloud, getRules });

      expect(getRules).toHaveBeenCalledWith(path);
    });
  });

  it.each([
    [TYPES.OPAQUE, GenericSecretData],
    [TYPES.DOCKER_JSON, Registry],
    [TYPES.TLS, Tls],
    [TYPES.SSH, Ssh],
    [TYPES.BASIC, Basic],
  ])('should show the data form for secret type %p', (type, expected) => {
    const { typeKey, dataComponent } = (CruSecret as any).computed;
    const key = typeKey.call({ isCloud: false, value: { _type: type } });

    expect(dataComponent.call({ typeKey: key })).toStrictEqual(expected);
  });

  it('should leave the namespaces to the form outside Fleet', () => {
    const wrapper = createWrapper({ _type: TYPES.OPAQUE });

    expect(wrapper.findComponent(NameNsDescription).props()).toMatchObject({ namespaceOptions: null, namespaceCreateAllowed: true });
  });

  describe('in Fleet > Secrets', () => {
    const createFleetStore = () => ({
      getters: {
        'i18n/t':                (key: string) => key,
        'prefs/get':             () => true,
        currentCluster:          { id: 'local' },
        currentStore:            () => 'management',
        workspace:               'fleet-default',
        'type-map/optionsFor':   () => ({}),
        'i18n/withFallback':     (key: string, args: any, fallback: string) => fallback,
        'type-map/importDetail': () => undefined,
      },
      state:    { allWorkspaces: [{ id: 'fleet-default' }, { id: 'fleet-local' }], allNamespaces: [{ id: 'default' }] },
      dispatch: jest.fn(),
      commit:   jest.fn(),
    });

    const createFleetWrapper = (value: any, mode = _CREATE, $store = createFleetStore()): VueWrapper<any> => {
      const store = createStore({ getters: { 'i18n/t': () => (key: string) => key } });

      return shallowMount(CruSecret, {
        props: {
          value: {
            metadata: { name: 'my-secret', namespace: 'default' },
            data:     {},
            ...value
          },
          mode,
          realMode: mode,
        },
        global: {
          plugins: [store],
          mocks:   {
            $store,
            $route: {
              name: 'test-route', params: { resource: VIRTUAL_TYPES.FLEET_SECRETS }, query: {}
            },
            $router:     { applyQuery: jest.fn() },
            $fetchState: { pending: false },
          },
          stubs: {
            CruResource: {
              name: 'CruResource', template: '<div><slot /></div>', props: ['canYaml']
            },
            Tabbed: { template: '<div><slot /></div>' },
            Tab:    { template: '<div><slot /></div>' },
          },
        },
      });
    };

    it('should create in the workspace, with the label the App Bundle forms set', () => {
      const wrapper = createFleetWrapper({});

      expect(wrapper.vm.value.metadata.namespace).toBe('fleet-default');
      expect(wrapper.vm.value.metadata.labels).toStrictEqual({ [FLEET_LABELS.MANAGED]: 'true' });
    });

    it('should move the header to the workspace the new secret was saved in', async() => {
      const $store = createFleetStore();
      const wrapper = createFleetWrapper({ _type: TYPES.OPAQUE }, _CREATE, $store);

      wrapper.vm.value.metadata.namespace = 'fleet-local';
      await wrapper.vm.applyHooks(AFTER_SAVE_HOOKS);

      expect($store.commit).toHaveBeenCalledWith('updateWorkspace', { value: 'fleet-local', getters: $store.getters });
    });

    it('should keep the namespace and labels of a secret being edited', () => {
      const wrapper = createFleetWrapper({
        _type:    TYPES.OPAQUE,
        metadata: {
          name: 'my-secret', namespace: 'fleet-local', labels: { team: 'a' }
        }
      }, _EDIT);

      expect(wrapper.vm.value.metadata).toStrictEqual({
        name: 'my-secret', namespace: 'fleet-local', labels: { team: 'a' }
      });
    });

    it.each([_CREATE, _EDIT])('should only offer the workspaces as namespaces, none of them new, on %s', (mode) => {
      const wrapper = createFleetWrapper({ _type: TYPES.OPAQUE }, mode);

      expect(wrapper.findComponent(NameNsDescription).props()).toMatchObject({
        namespaceLabel:         'nameNsDescription.workspace.label',
        namespaceOptions:       ['fleet-default', 'fleet-local'],
        namespaceCreateAllowed: false,
      });
    });

    it('should offer the kinds of credentials Fleet uses', () => {
      const wrapper = createFleetWrapper({});

      expect(wrapper.vm.secretSubTypes.map((subtype: { id: string }) => subtype.id)).toStrictEqual([
        TYPES.BASIC, TYPES.SSH, 'fleet-github-app', TYPES.DOCKER_JSON, TYPES.OPAQUE
      ]);
    });

    it('should make a GitHub App an Opaque secret with the keys Fleet reads', () => {
      const wrapper = createFleetWrapper({});

      wrapper.vm.selectType('fleet-github-app');

      expect(wrapper.vm.value._type).toBe(TYPES.OPAQUE);
      expect(Object.keys(wrapper.vm.value.data)).toStrictEqual(['github_app_id', 'github_app_installation_id', 'github_app_private_key']);
    });
  });
});
