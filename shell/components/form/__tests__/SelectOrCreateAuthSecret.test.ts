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

  describe('matching auth types', () => {
    const secret = (type: string, name: string, extra = {}) => ({
      _type:          type,
      id:             `default/${ name }`,
      dataPreview:    'preview',
      subTypeDisplay: 'type',
      metadata:       { name, namespace: 'default' },
      ...extra,
    });
    const sshSecret = secret('kubernetes.io/ssh-auth', 'ssh');
    const basicSecret = secret('kubernetes.io/basic-auth', 'basic');
    const githubAppSecret = secret('Opaque', 'gh-app', { isGithubApp: true });
    const rkeSecret = secret('rke.cattle.io/auth-config', 'rke');

    const dockerSecret = secret('kubernetes.io/dockerconfigjson', 'docker');
    const s3Credential = {
      id: 'cattle-global-data:cc-s3', provider: 's3', nameDisplay: 's3', providerDisplay: 'S3'
    };
    const otherS3Credential = { ...s3Credential, id: 'cattle-global-data:cc-other' };

    const matchingSetup = (props: any, selected: any = AUTH_TYPE._NONE, secrets: any = { allSecrets: [sshSecret, basicSecret, githubAppSecret] }) => mount(SelectOrCreateAuthSecret, {
      ...requiredSetup(),
      props: {
        mode:               _EDIT,
        namespace:          'default',
        value:              {},
        allowGithubApp:     true,
        registerBeforeHook: () => {},
        ...props,
      },
      data() {
        return { ...secrets, selected } as any;
      }
    });

    const optionValues = (wrapper: any) => wrapper.vm.options.map((o: any) => o.value).filter((v: any) => v);

    it.each([
      [[AUTH_TYPE._SSH], [AUTH_TYPE._SSH, AUTH_TYPE._NONE, 'default/ssh']],
      [[AUTH_TYPE._BASIC, AUTH_TYPE._GITHUB_APP], [AUTH_TYPE._BASIC, AUTH_TYPE._GITHUB_APP, AUTH_TYPE._NONE, 'default/basic', 'default/gh-app']],
      [null, [AUTH_TYPE._BASIC, AUTH_TYPE._SSH, AUTH_TYPE._GITHUB_APP, AUTH_TYPE._NONE, 'default/ssh', 'default/basic', 'default/gh-app']],
    ])('should, for matchingAuthTypes %p, offer and list only %p', (matchingAuthTypes, expected) => {
      expect(optionValues(matchingSetup({ matchingAuthTypes }))).toStrictEqual(expected);
    });

    it.each([
      ['allSecrets'],
      ['filteredSecrets'],
    ])('should filter secrets from %p by matching auth type', (source) => {
      const wrapper = matchingSetup({ matchingAuthTypes: [AUTH_TYPE._SSH] }, AUTH_TYPE._NONE, { [source]: [sshSecret, basicSecret] });

      expect(optionValues(wrapper)).toStrictEqual([AUTH_TYPE._SSH, AUTH_TYPE._NONE, 'default/ssh']);
    });

    it.each([
      ['S3', { allowS3: true }, AUTH_TYPE._S3],
      ['RKE', { allowRke: true }, AUTH_TYPE._RKE],
      ['image pull secret', { fixedImagePullSecret: true }, AUTH_TYPE._IMAGE_PULL_SECRET],
    ])('should not offer the %p create option when it is not a matching auth type', (_, props, authType) => {
      const wrapper = matchingSetup({ ...props, matchingAuthTypes: [AUTH_TYPE._SSH] });

      expect(optionValues(wrapper)).not.toContain(authType);
    });

    it.each([
      ['S3', { allowS3: true }, AUTH_TYPE._S3],
      ['RKE', { allowRke: true }, AUTH_TYPE._RKE],
      ['image pull secret', { fixedImagePullSecret: true }, AUTH_TYPE._IMAGE_PULL_SECRET],
    ])('should offer the %p create option when it is a matching auth type', (_, props, authType) => {
      const wrapper = matchingSetup({ ...props, matchingAuthTypes: [authType] });

      expect(optionValues(wrapper)).toContain(authType);
    });

    it.each([
      [[AUTH_TYPE._S3], true],
      [[AUTH_TYPE._SSH], false],
    ])('should list S3 cloud credentials for matchingAuthTypes %p: %p', (matchingAuthTypes, listed) => {
      const wrapper = matchingSetup({ allowS3: true, matchingAuthTypes }, AUTH_TYPE._NONE, {
        allSecrets:    [],
        allCloudCreds: [s3Credential]
      });

      expect(optionValues(wrapper).includes('cattle-global-data:cc-s3')).toBe(listed);
    });

    it('should keep a selected secret of another type, with its usual label', () => {
      const wrapper = matchingSetup({ matchingAuthTypes: [AUTH_TYPE._SSH] }, 'default/basic');

      expect(optionValues(wrapper)).toStrictEqual([AUTH_TYPE._SSH, AUTH_TYPE._NONE, 'default/ssh', 'default/basic']);
      expect((wrapper.vm as any).options.find((o: any) => o.value === 'default/basic').label).toStrictEqual('basic (type: preview)');
    });

    it('should keep only the selected S3 cloud credential when S3 is not a matching auth type', () => {
      const wrapper = matchingSetup({ allowS3: true, matchingAuthTypes: [AUTH_TYPE._SSH] }, s3Credential.id, { allSecrets: [sshSecret], allCloudCreds: [s3Credential, otherS3Credential] });

      expect(optionValues(wrapper)).toStrictEqual([AUTH_TYPE._SSH, AUTH_TYPE._NONE, 'default/ssh', s3Credential.id]);
    });

    it('should list every S3 cloud credential without matching auth types', () => {
      const wrapper = matchingSetup({ allowS3: true }, AUTH_TYPE._NONE, { allSecrets: [], allCloudCreds: [s3Credential, otherS3Credential] });

      expect(optionValues(wrapper)).toStrictEqual(expect.arrayContaining([s3Credential.id, otherS3Credential.id]));
    });

    it.each([
      [[AUTH_TYPE._SSH], true],
      [[AUTH_TYPE._S3], false],
    ])('should show the mismatch warning for a selected S3 cloud credential with matchingAuthTypes %p: %p', (matchingAuthTypes, shown) => {
      const wrapper = matchingSetup({
        allowS3: true, matchingAuthTypes, mismatchWarningKey: 'some.warning'
      }, s3Credential.id, { allSecrets: [sshSecret], allCloudCreds: [s3Credential] });

      expect(wrapper.find('[data-testid="auth-secret-mismatch-warning"]').exists()).toBe(shown);
    });

    it('should not show the mismatch warning for a matching secret when S3 cloud credentials are loaded', () => {
      const wrapper = matchingSetup({
        allowS3: true, matchingAuthTypes: [AUTH_TYPE._SSH], mismatchWarningKey: 'some.warning'
      }, 'default/ssh', { allSecrets: [sshSecret], allCloudCreds: [s3Credential] });

      expect(wrapper.find('[data-testid="auth-secret-mismatch-warning"]').exists()).toBe(false);
    });

    it('should not list cloud credentials of other providers', () => {
      const wrapper = matchingSetup({ allowS3: true }, AUTH_TYPE._NONE, { allSecrets: [], allCloudCreds: [{ ...s3Credential, provider: 'azure' }] });

      expect(optionValues(wrapper)).not.toContain(s3Credential.id);
    });

    it.each([
      ['no create option is offered', [], false],
      ['a create option is offered', [AUTH_TYPE._SSH], true],
    ])('should, when %s (matchingAuthTypes %p), show the divider: %p', (_, matchingAuthTypes, shown) => {
      const wrapper = matchingSetup({ matchingAuthTypes });

      expect((wrapper.vm as any).options.some((o: any) => o.kind === 'divider')).toBe(shown);
    });

    it('should list image pull secrets when they are the matching auth type', () => {
      const wrapper = matchingSetup({ fixedImagePullSecret: true, matchingAuthTypes: [AUTH_TYPE._IMAGE_PULL_SECRET] }, AUTH_TYPE._NONE, { allSecrets: [dockerSecret] });

      expect(optionValues(wrapper)).toStrictEqual([AUTH_TYPE._IMAGE_PULL_SECRET, AUTH_TYPE._NONE, 'default/docker']);
    });

    it('should keep a selected create option of another type', () => {
      const wrapper = matchingSetup({ matchingAuthTypes: [AUTH_TYPE._SSH] }, AUTH_TYPE._BASIC);

      expect(optionValues(wrapper)).toStrictEqual([AUTH_TYPE._BASIC, AUTH_TYPE._SSH, AUTH_TYPE._NONE, 'default/ssh']);
    });

    it.each([
      ['a secret of another type', 'default/basic', [AUTH_TYPE._SSH], 'some.warning', true],
      ['a GitHub App secret on an SSH URL', 'default/gh-app', [AUTH_TYPE._SSH], 'some.warning', true],
      ['an RKE secret', 'default/rke', [AUTH_TYPE._SSH], 'some.warning', true],
      ['a create option of another type', AUTH_TYPE._GITHUB_APP, [AUTH_TYPE._SSH], 'some.warning', true],
      ['a matching secret', 'default/ssh', [AUTH_TYPE._SSH], 'some.warning', false],
      ['a matching create option', AUTH_TYPE._SSH, [AUTH_TYPE._SSH], 'some.warning', false],
      ['none', AUTH_TYPE._NONE, [AUTH_TYPE._SSH], 'some.warning', false],
      ['a secret that is not loaded', 'default/missing', [AUTH_TYPE._SSH], 'some.warning', false],
      ['an Opaque secret that is not a GitHub App', 'default/plain', [AUTH_TYPE._SSH], 'some.warning', false],
      ['an image pull secret', 'default/docker', [AUTH_TYPE._SSH], 'some.warning', true],
      ['a secret of a type with no auth type', 'default/tls', [AUTH_TYPE._SSH], 'some.warning', false],
      ['a secret of another type without a warning key', 'default/basic', [AUTH_TYPE._SSH], null, false],
      ['a secret without matching types', 'default/basic', null, 'some.warning', false],
    ])('should show the mismatch warning for %s: %p', (_, selected, matchingAuthTypes, mismatchWarningKey, shown) => {
      const plainSecret = secret('Opaque', 'plain', { isGithubApp: false });
      const tlsSecret = secret('kubernetes.io/tls', 'tls');
      const wrapper = matchingSetup({ matchingAuthTypes, mismatchWarningKey }, selected, { allSecrets: [sshSecret, basicSecret, githubAppSecret, rkeSecret, plainSecret, dockerSecret, tlsSecret] });

      expect(wrapper.find('[data-testid="auth-secret-mismatch-warning"]').exists()).toBe(shown);
    });

    it('should show the mismatch warning with the given label key', () => {
      const wrapper = matchingSetup({ matchingAuthTypes: [AUTH_TYPE._SSH], mismatchWarningKey: 'some.warning' }, 'default/basic');

      expect(wrapper.findComponent({ name: 'Banner' }).props('labelKey')).toStrictEqual('some.warning');
    });

    it('should announce the mismatch warning as a status', () => {
      const wrapper = matchingSetup({ matchingAuthTypes: [AUTH_TYPE._SSH], mismatchWarningKey: 'some.warning' }, 'default/basic');

      expect(wrapper.find('[data-testid="auth-secret-mismatch-warning"]').attributes('role')).toStrictEqual('status');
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
