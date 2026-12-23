import { mount, shallowMount } from '@vue/test-utils';
import { createStore } from 'vuex';
import { _EDIT } from '@shell/config/query-params';
import { AUTH_TYPE, SECRET } from '@shell/config/types';
import { SECRET_TYPES } from '@shell/config/secret';
import { FilterArgs, PaginationFilterField, PaginationParamFilter } from '@shell/types/store/pagination.types';
import SelectOrCreateAuthSecret from '@shell/components/form/SelectOrCreateAuthSecret.vue';

const requiredSetup = () => {
  const store = createStore({ getters: { 'i18n/t': () => (key: string) => key } });

  return { global: { plugins: [store], mocks: { $fetchState: {} } } };
};

describe('component: SelectOrCreateAuthSecret', () => {
  it.each([
    [undefined, true],
    [true, true],
    [false, false],
  ])('with topMargin %p, should space the picker from what is above it: %p', (topMargin, spaced) => {
    const wrapper = mount(SelectOrCreateAuthSecret, {
      ...requiredSetup(),
      props: {
        mode:               _EDIT,
        namespace:          'default',
        value:              {},
        registerBeforeHook: () => {},
        ...(topMargin === undefined ? {} : { topMargin }),
      },
    });

    expect(wrapper.find('.select-or-create-auth-secret > div').classes().includes('mt-20')).toBe(spaced);
  });

  it.each([
    ['display', true],
    ['not display', false],
    ['not display', undefined], // prop's default value is used
  ])('mode edit: should %p sshKnownHosts field if enabled and auth type is SSH', (_, showSshKnownHosts) => {
    const wrapper = mount(SelectOrCreateAuthSecret, {
      ...requiredSetup(),
      props: {
        mode:               _EDIT,
        namespace:          'default',
        value:              {},
        showSshKnownHosts,
        registerBeforeHook: () => {},
      },
      data() {
        return { selected: AUTH_TYPE._SSH } as any;
      }
    });

    const knownSshHosts = wrapper.find('[data-testid="auth-secret-known-ssh-hosts"]');

    expect(knownSshHosts.exists()).toBe(showSshKnownHosts || false);
  });

  it.each([
    ['selectOrCreateAuthSecret.basic.passwordPersonalAccessToken', true],
    ['selectOrCreateAuthSecret.basic.password', false],
    ['selectOrCreateAuthSecret.basic.password', undefined],
  ])('should render "%s" label when isGithubDotComRepository is %p', async(expectedLabel, isGithubDotComRepository) => {
    const wrapper = mount(SelectOrCreateAuthSecret, {
      ...requiredSetup(),
      props: {
        mode:               _EDIT,
        namespace:          'default',
        value:              {},
        isGithubDotComRepository,
        registerBeforeHook: () => {},
      },
      data() {
        return { selected: AUTH_TYPE._BASIC } as any;
      }
    });

    await wrapper.vm.$nextTick();

    // Find the LabeledInput component with the password data-testid
    const labeledInputComponents = wrapper.findAllComponents({ name: 'LabeledInput' });

    // The second LabeledInput component should be the password field
    const passwordLabeledInput = labeledInputComponents.length > 1 ? labeledInputComponents[1] : null;

    expect(passwordLabeledInput).not.toBeNull();

    // Check the label-key prop to verify correct i18n key is used
    const expectedLabelKey = isGithubDotComRepository ? 'selectOrCreateAuthSecret.basic.passwordPersonalAccessToken' : 'selectOrCreateAuthSecret.basic.password';

    expect(passwordLabeledInput!.props('labelKey')).toBe(expectedLabelKey);
  });

  describe('credential fields', () => {
    const credentialFields = [
      [AUTH_TYPE._SSH, 'auth-secret-ssh-public-key', 'selectOrCreateAuthSecret.ssh.publicKey'],
      [AUTH_TYPE._SSH, 'auth-secret-ssh-private-key', 'selectOrCreateAuthSecret.ssh.privateKey'],
      [AUTH_TYPE._BASIC, 'auth-secret-basic-username', 'selectOrCreateAuthSecret.basic.username'],
      [AUTH_TYPE._BASIC, 'auth-secret-basic-password', 'selectOrCreateAuthSecret.basic.password'],
    ];

    const findCredentialInput = (selected: string, testId: string) => {
      const wrapper = mount(SelectOrCreateAuthSecret, {
        ...requiredSetup(),
        props: {
          mode:               _EDIT,
          namespace:          'default',
          value:              {},
          registerBeforeHook: () => {},
        },
        data() {
          return { selected } as any;
        }
      });

      return wrapper.findAllComponents({ name: 'LabeledInput' }).find((c) => c.vm.$attrs['data-testid'] === testId)!;
    };

    it.each(credentialFields)('should mark the %p %p field as required', (selected, testId) => {
      expect(findCredentialInput(selected, testId).props('required')).toStrictEqual(true);
    });

    it.each(credentialFields)('should report the %p %p field as required when empty', (selected, testId, labelKey) => {
      const [rule] = findCredentialInput(selected, testId).props('rules');

      expect(rule('')).toStrictEqual(`validation.required-${ JSON.stringify({ key: labelKey }) }`);
    });

    it.each(credentialFields)('should accept a value in the %p %p field', (selected, testId) => {
      const [rule] = findCredentialInput(selected, testId).props('rules');

      expect(rule('value')).toStrictEqual(undefined);
    });
  });

  describe('GitHub App auth', () => {
    const githubAppSetup = () => mount(SelectOrCreateAuthSecret, {
      ...requiredSetup(),
      props: {
        mode:               _EDIT,
        namespace:          'default',
        value:              {},
        allowGithubApp:     true,
        registerBeforeHook: () => {},
      },
      data() {
        return { selected: AUTH_TYPE._GITHUB_APP } as any;
      }
    });

    // The page mounts the picker again after a workspace change, with what was typed in preSelect
    it('should restore the GitHub App values from preSelect when it loads without a secret', async() => {
      const store = createStore({
        getters: {
          'i18n/t':               () => (key: string) => key,
          'management/schemaFor': () => () => null,
        }
      });
      const wrapper = mount(SelectOrCreateAuthSecret, {
        global: { plugins: [store], mocks: { $fetchState: {} } },
        props:  {
          mode:               _EDIT,
          namespace:          'default',
          value:              undefined,
          inStore:            'management',
          allowGithubApp:     true,
          registerBeforeHook: () => {},
          preSelect:          {
            selected:                AUTH_TYPE._GITHUB_APP,
            githubAppId:             'app-id',
            githubAppInstallationId: 'installation-id',
            githubAppPrivateKey:     'private-key',
          },
        },
      });

      await (SelectOrCreateAuthSecret as any).fetch.call(wrapper.vm);

      expect((wrapper.vm as any).selected).toBe(AUTH_TYPE._GITHUB_APP);
      expect((wrapper.vm as any).githubAppId).toBe('app-id');
      expect((wrapper.vm as any).githubAppInstallationId).toBe('installation-id');
      expect((wrapper.vm as any).githubAppPrivateKey).toBe('private-key');
    });

    it('should render the three GitHub App fields when selected', () => {
      const wrapper = githubAppSetup();

      expect(wrapper.find('[data-testid="auth-secret-github-app-id"]').exists()).toBe(true);
      expect(wrapper.find('[data-testid="auth-secret-github-app-installation-id"]').exists()).toBe(true);
      expect(wrapper.find('[data-testid="auth-secret-github-app-private-key"]').exists()).toBe(true);
      expect(wrapper.find('[data-testid="auth-secret-github-app-private-key-file"]').exists()).toBe(true);
    });

    it('should not narrow the select column for GitHub App (keeps span-6)', () => {
      const wrapper = githubAppSetup();

      expect((wrapper.vm as any).firstCol).toBe('col span-6');
    });

    it('should emit inputauthval with the GitHub App field values', async() => {
      const wrapper = githubAppSetup();

      await wrapper.setData({
        githubAppId:             'app-id',
        githubAppInstallationId: 'installation-id',
        githubAppPrivateKey:     'private-key',
      });

      const emitted = wrapper.emitted('inputauthval') as any[];
      const last = emitted[emitted.length - 1][0];

      expect(last).toStrictEqual({
        selected:                AUTH_TYPE._GITHUB_APP,
        publicKey:               '',
        privateKey:              '',
        githubAppId:             'app-id',
        githubAppInstallationId: 'installation-id',
        githubAppPrivateKey:     'private-key',
      });
    });

    it('should populate the private key when a file is read', async() => {
      const wrapper = githubAppSetup();

      const fileSelector = wrapper.findComponent({ name: 'FileSelector' });

      await fileSelector.vm.$emit('selected', 'key-from-file');

      expect((wrapper.vm as any).githubAppPrivateKey).toBe('key-from-file');
    });

    it.each([
      ['offer', true],
      ['not offer', false],
    ])('should %s the GitHub App create option when allowGithubApp is %p', (_, allowGithubApp) => {
      const wrapper = mount(SelectOrCreateAuthSecret, {
        ...requiredSetup(),
        props: {
          mode:               _EDIT,
          namespace:          'default',
          value:              {},
          allowGithubApp,
          registerBeforeHook: () => {},
        },
      });

      const hasGithubAppOption = (wrapper.vm as any).options
        .some((o: any) => o.value === AUTH_TYPE._GITHUB_APP);

      expect(hasGithubAppOption).toBe(allowGithubApp);
    });

    it('should list existing GitHub App secrets but exclude plain Opaque secrets', () => {
      const githubAppSecret = {
        _type:          'Opaque',
        isGithubApp:    true,
        id:             'default/gh-app',
        dataPreview:    '3 keys',
        subTypeDisplay: 'Opaque',
        metadata:       { name: 'gh-app', namespace: 'default' },
      };
      const plainOpaqueSecret = {
        _type:          'Opaque',
        isGithubApp:    false,
        id:             'default/plain',
        dataPreview:    '1 key',
        subTypeDisplay: 'Opaque',
        metadata:       { name: 'plain', namespace: 'default' },
      };

      const wrapper = mount(SelectOrCreateAuthSecret, {
        ...requiredSetup(),
        props: {
          mode:               _EDIT,
          namespace:          'default',
          value:              {},
          allowGithubApp:     true,
          registerBeforeHook: () => {},
        },
        data() {
          return { allSecrets: [githubAppSecret, plainOpaqueSecret] } as any;
        }
      });

      const optionValues = (wrapper.vm as any).options.map((o: any) => o.value);

      expect(optionValues).toContain('default/gh-app');
      expect(optionValues).not.toContain('default/plain');
    });
  });

  describe('fetching secrets by api', () => {
    const responses: Record<string, unknown> = {
      'cluster/request':    { data: ['own'] },
      'cluster/createMany': ['classified own'],
      'cluster/findPage':   ['store'],
    };

    const fetchSecrets = async(cacheSecrets: boolean) => {
      const { global } = requiredSetup();
      const urlFor = jest.fn((_type: string, _id: string | null, _opt: unknown) => 'secrets-url');
      const dispatch = jest.fn((action: string, _payload?: unknown) => Promise.resolve(responses[action]));
      const $store = { getters: { 'cluster/urlFor': urlFor }, dispatch };

      const wrapper = shallowMount(SelectOrCreateAuthSecret, {
        global: { ...global, mocks: { ...global.mocks, $store } },
        props:  {
          mode:               _EDIT,
          namespace:          'default',
          value:              {},
          allowGithubApp:     true,
          cacheSecrets,
          registerBeforeHook: () => {},
        },
      });

      const secrets = await (wrapper.vm as unknown as { filterSecretsByApi: () => Promise<string[]> }).filterSecretsByApi();

      return {
        secrets, urlFor, dispatch, actions: dispatch.mock.calls.map(([action]) => action)
      };
    };

    const pageOf = (watch: boolean) => ({
      namespaced: 'default',
      pagination: new FilterArgs({
        filters: [
          PaginationParamFilter.createMultipleFields(
            [SECRET_TYPES.SSH, SECRET_TYPES.BASIC, SECRET_TYPES.OPAQUE].map((value) => new PaginationFilterField({ field: 'metadata.fields.1', value }))
          ),
        ],
      }),
      watch,
    });

    it('should use its own response, and leave the store alone, when the secrets are not cached', async() => {
      const {
        secrets, urlFor, dispatch, actions
      } = await fetchSecrets(false);

      expect(secrets).toStrictEqual(['classified own']);
      expect(actions).toStrictEqual(['cluster/request', 'cluster/createMany']);
      expect(urlFor).toHaveBeenCalledWith(SECRET, null, pageOf(false));
      expect(dispatch).toHaveBeenCalledWith('cluster/request', { url: 'secrets-url' });
      expect(dispatch).toHaveBeenCalledWith('cluster/createMany', ['own']);
    });

    it('should go through the store when the secrets are cached', async() => {
      const { secrets, dispatch, actions } = await fetchSecrets(true);

      expect(secrets).toStrictEqual(['store']);
      expect(actions).toStrictEqual(['cluster/findPage']);
      expect(dispatch).toHaveBeenCalledWith('cluster/findPage', { type: SECRET, opt: pageOf(true) });
    });
  });
});
