import { mount, shallowMount } from '@vue/test-utils';
import { _CREATE, _EDIT, _VIEW } from '@shell/config/query-params';
import { AUTH_TYPE } from '@shell/config/types';
import { base64Encode } from '@shell/utils/crypto';
import GitRepo from '@shell/models/fleet.cattle.io.gitrepo';
import GitRepoComponent from '@shell/edit/fleet.cattle.io.gitrepo.vue';
import Checkbox from '@components/Form/Checkbox/Checkbox.vue';
import { RcSection } from '@components/RcSection';
import CruResource from '@shell/components/CruResource';
import FleetTargetSection from '@shell/components/fleet/FleetTargetSection.vue';
import { getFleetPolicyDefaults } from '@shell/utils/fleet-policy';
import { BEFORE_SAVE_HOOKS } from '@shell/mixins/child-hook';

jest.mock('@shell/utils/fleet-policy', () => ({ getFleetPolicyDefaults: jest.fn() }));
const mockPolicyDefaults = getFleetPolicyDefaults as jest.Mock;

const mockStore = {
  dispatch: jest.fn(),
  commit:   jest.fn(),
  getters:  {
    'i18n/t':                  (text: string) => text,
    'i18n/exists':             jest.fn(),
    t:                         (text: string) => text,
    currentStore:              () => 'current_store',
    'current_store/schemaFor': jest.fn(),
    'current_store/all':       jest.fn(),
    workspace:                 '',
  },
  rootGetters: { 'i18n/t': jest.fn() },
};

const mocks = {
  $store:      mockStore,
  $fetchState: { pending: false },
  $route:      {
    query: { AS: '' },
    name:  {
      endsWith: () => {
        return false;
      }
    }
  },
};

const mockRepo = {
  type:       'fleet.cattle.io.gitrepo',
  apiVersion: 'fleet.cattle.io/v1alpha1',
  kind:       'GitRepo',
  metadata:   {
    name:      `test`,
    namespace: 'test',
  },
  spec: {
    targetNamespace: 'custom-namespace-name',
    targets:         [
      { clusterName: `fleet-local` }
    ],
  },
  status:       {},
  currentRoute: () => {},
};

const initGitRepo = (props: any, value?: any) => {
  const initValue = new GitRepo({
    ...mockRepo,
    ...(value || {})
  }, {
    getters:     { schemaFor: () => ({ linkFor: jest.fn() }) },
    dispatch:    jest.fn(),
    rootState:   { $extension: { getPlugins: () => ({}) } },
    rootGetters: { 'i18n/t': jest.fn() },
  });

  return {
    props: {
      value:     initValue,
      liveValue: initValue,
      ...props
    },
    global: {
      mocks,
      // Deploy To reads the matching clusters from the store, which these tests don't load
      stubs: { FleetTargetSection: true },
    },
  };
};

describe('view: fleet.cattle.io.gitrepo, one page - should', () => {
  it.each([
    [_CREATE, false],
    [_EDIT, false],
    [_VIEW, true],
  ])('in %p mode, open the Advanced section: %p', (mode, expanded) => {
    const wrapper = mount(GitRepoComponent, initGitRepo({ mode }));
    const advanced = wrapper.findComponent<typeof RcSection>('[data-testid="gitrepo-advanced-section"]');

    expect(advanced.props('expanded')).toBe(expanded);
  });

  it.each([_CREATE, _EDIT, _VIEW])('in %p mode, show every section on one page, with a table of contents', (mode) => {
    const wrapper = mount(GitRepoComponent, initGitRepo({ mode }));
    const cru = wrapper.findComponent(CruResource);

    expect(cru.props('steps')).toStrictEqual([]);
    expect(cru.props('showToc')).toBe(true);
    expect(wrapper.find('[data-testid="gitrepo-source-section"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="gitrepo-target-section"]').exists()).toBe(true);
    expect(wrapper.findComponent(FleetTargetSection).props('title')).toContain('fleet.gitRepo.target.label');
    expect(wrapper.find('[data-testid="gitrepo-advanced-section"]').exists()).toBe(true);
  });

  it.each([
    ['allow', 'master', true],
    ['block', '', false],
  ])('%p saving when the branch is %p', (descr, branch, passed) => {
    const wrapper = mount(GitRepoComponent, initGitRepo({ mode: _CREATE }, { spec: { repo: 'https://github.com/rancher/fleet-examples', branch } }));
    const cru = wrapper.findComponent(CruResource);

    expect(cru.props('validationPassed')).toBe(passed);
  });
});

describe.each([
  _CREATE,
  _EDIT,
])('view: fleet.cattle.io.gitrepo, mode: %p - should', (mode) => {
  const wrapper = mount(GitRepoComponent, initGitRepo({ mode }));

  it('have self-healing checkbox and tooltip', () => {
    const correctDriftCheckbox = wrapper.find('[data-testid="gitRepo-correctDrift-checkbox"]');
    const tooltip = wrapper.find('[data-testid="gitRepo-correctDrift-checkbox"]');

    expect(tooltip.element.classList).toContain('has-clean-tooltip');
    expect(correctDriftCheckbox.exists()).toBeTruthy();
    expect(correctDriftCheckbox.attributes().value).toBeFalsy();
  });

  it('have keep-resources checkbox and tooltip', () => {
    const correctDriftCheckbox = wrapper.find('[data-testid="gitRepo-keepResources-checkbox"]');
    const tooltip = wrapper.find('[data-testid="gitRepo-keepResources-checkbox"]');

    expect(tooltip.element.classList).toContain('has-clean-tooltip');
    expect(correctDriftCheckbox.exists()).toBeTruthy();
    expect(correctDriftCheckbox.attributes().value).toBeFalsy();
  });

  it('enable drift if self-healing is checked', async() => {
    const correctDriftCheckbox = wrapper.findComponent<typeof Checkbox>('[data-testid="gitRepo-correctDrift-checkbox"]');
    const correctDriftContainer = wrapper.find('[data-testid="gitRepo-correctDrift-checkbox"] .checkbox-container');

    expect(correctDriftContainer.exists()).toBeTruthy();

    await correctDriftContainer.trigger('click');

    const correctDriftEmits = correctDriftCheckbox.emitted('update:value') as [boolean][];

    expect(correctDriftEmits).toHaveLength(1);
    expect(correctDriftEmits[0][0]).toBe(true);
    expect(correctDriftCheckbox.props().value).toBeTruthy();
  });

  it.each([
    ['show Polling Interval and warnings', 'enabled', undefined, true],
    ['show Polling Interval and warnings', 'enabled', false, true],
    ['hide Polling Interval and warnings', 'disabled', true, false],
  ])('show Enable Polling checkbox and %p if %p, with spec.disablePolling: %p', (
    descr1,
    descr2,
    disablePolling,
    enabled
  ) => {
    const wrapper = mount(GitRepoComponent, initGitRepo({ realMode: mode }, {
      spec: {
        disablePolling,
        pollingInterval: 10
      },
      status: { webhookCommit: 'sha' },
    }));

    const pollingCheckbox = wrapper.findComponent<typeof Checkbox>('[data-testid="gitRepo-enablePolling-checkbox"]');
    const pollingIntervalInput = wrapper.find('[data-testid="gitRepo-pollingInterval-input"]');
    const pollingIntervalMinimumValueWarning = wrapper.find('[data-testid="gitRepo-pollingInterval-minimumValueWarning"]');
    const pollingIntervalWebhookWarning = wrapper.find('[data-testid="gitRepo-pollingInterval-webhookWarning"]');

    expect(pollingIntervalMinimumValueWarning.exists()).toBe(enabled);
    expect(pollingIntervalWebhookWarning.exists()).toBe(enabled);
    expect(pollingCheckbox.exists()).toBeTruthy();
    expect(pollingCheckbox.vm.value).toBe(enabled);
    expect(pollingIntervalInput.exists()).toBe(enabled);
  });

  const defaultPollingInterval = mode === _CREATE ? '60' : '15';

  it.each([
    ['null', `default ${ defaultPollingInterval } seconds`, null, defaultPollingInterval],
    ['0', `default ${ defaultPollingInterval } seconds`, 0, defaultPollingInterval],
    ['1', 'custom 1 second', 1, '1'],
    ['60', 'custom 60 seconds', 60, '60'],
    ['15', 'custom 15 seconds', 15, '15'],
    ['0s', `default ${ defaultPollingInterval } seconds`, 0, defaultPollingInterval],
    ['1s', 'custom 1 second', '1s', '1'],
    ['60s', 'custom 60 seconds', '1m', '60'],
    ['1m3s', 'custom 63 seconds', '1m3s', '63'],
    ['1h2m3s', 'custom 3723 seconds', '1h2m3s', '3723'],
    ['15', 'custom 15 seconds', '15s', '15'],
  ])('show Polling Interval input with source: %p, value: %p', async(
    descr1,
    descr2,
    pollingInterval,
    unitValue,
  ) => {
    const wrapper = mount(GitRepoComponent, initGitRepo({ realMode: mode }, { spec: { pollingInterval } }));

    const pollingIntervalInput = wrapper.find('[data-testid="gitRepo-pollingInterval-input"]').element as any;

    expect(pollingIntervalInput).toBeDefined();
    expect(pollingIntervalInput.value).toBe(unitValue);
  });

  it.each([
    ['hide', 'source: null, value: equal to 60', null, false],
    ['hide', 'source: 0, value: equal to 60', 0, false],
    ['hide', 'source: 15, value: equal to 15', 15, false],
    ['hide', 'source: 60, value: equal to 60', 60, false],
    ['hide', 'source: 16, value: higher than 15', 16, false],
    ['show', 'source: 1, value: lower than 15', 1, true],
  ])('%p Polling Interval warning if %p', async(
    descr1,
    descr2,
    pollingInterval,
    visible,
  ) => {
    const wrapper = mount(GitRepoComponent, initGitRepo({ realMode: mode }, { spec: { pollingInterval } }));

    const pollingIntervalMinimumValueWarning = wrapper.find('[data-testid="gitRepo-pollingInterval-minimumValueWarning"]');

    expect(pollingIntervalMinimumValueWarning.exists()).toBe(visible);
  });

  it.each([
    ['hide', 'disabled', null, false],
    ['hide', 'disabled', false, false],
    ['hide', 'disabled', '', false],
    ['show', 'enabled', 'sha', true],
  ])('%p Webhook configured warning if webhook is %p', (
    descr1,
    descr2,
    webhookCommit,
    visible
  ) => {
    const wrapper = mount(GitRepoComponent, initGitRepo({ realMode: mode }, {
      spec:   { pollingInterval: 60 },
      status: { webhookCommit },
    }));

    const pollingIntervalWebhookWarning = wrapper.find('[data-testid="gitRepo-pollingInterval-webhookWarning"]');

    expect(pollingIntervalWebhookWarning.exists()).toBe(visible);
  });

  it.todo('test paths and subpaths');
});

describe('view: fleet.cattle.io.gitrepo, GitHub password banner - should', () => {
  it('show GitHub password banner when GitHub.com repository and basic auth is selected', async() => {
    const wrapper = mount(GitRepoComponent, initGitRepo({ mode: _CREATE }, { spec: { repo: 'https://github.com/rancher/fleet-examples' } }));

    // Check computed properties
    expect(wrapper.vm.isGithubDotComRepository).toBeTruthy();

    // Set basic auth selection in tempCachedValues
    await wrapper.setData({ tempCachedValues: { clientSecretName: { selected: AUTH_TYPE._BASIC } } });

    // Check computed property after setting data
    expect(wrapper.vm.isBasicAuthSelected).toBeTruthy();

    await wrapper.vm.$nextTick();

    const githubBanner = wrapper.find('[data-testid="gitrepo-githubdotcom-password-warning"]');

    expect(githubBanner.exists()).toBeTruthy();

    // Check the banner element
    const bannerElement = wrapper.find('.banner.warning');

    expect(bannerElement.exists()).toBeTruthy();
  });

  it('show GitHub password banner in edit mode when conditions are met', async() => {
    const wrapper = mount(GitRepoComponent, initGitRepo({ mode: _EDIT }, { spec: { repo: 'https://github.com/rancher/fleet-examples' } }));

    await wrapper.setData({ tempCachedValues: { clientSecretName: { selected: AUTH_TYPE._BASIC } } });

    const githubBanner = wrapper.find('[data-testid="gitrepo-githubdotcom-password-warning"]');

    expect(githubBanner.exists()).toBeTruthy();
  });

  it('hide GitHub password banner when not using GitHub.com repository', async() => {
    const wrapper = mount(GitRepoComponent, initGitRepo({ mode: _CREATE }, { spec: { repo: 'https://gitlab.com/user/repo' } }));

    await wrapper.setData({ tempCachedValues: { clientSecretName: { selected: AUTH_TYPE._SSH } } });

    const githubBanner = wrapper.find('[data-testid="gitrepo-githubdotcom-password-warning"]');

    expect(githubBanner.exists()).toBeFalsy();
  });

  it('hide GitHub password banner when not using basic auth', async() => {
    const wrapper = mount(GitRepoComponent, initGitRepo({ mode: _CREATE }, { spec: { repo: 'https://github.com/rancher/fleet-examples' } }));

    await wrapper.setData({ tempCachedValues: { clientSecretName: { selected: AUTH_TYPE._SSH } } });

    const githubBanner = wrapper.find('[data-testid="gitrepo-githubdotcom-password-warning"]');

    expect(githubBanner.exists()).toBeFalsy();
  });

  it('hide GitHub password banner when no auth is selected', async() => {
    const wrapper = mount(GitRepoComponent, initGitRepo({ mode: _CREATE }, { spec: { repo: 'https://github.com/rancher/fleet-examples' } }));

    await wrapper.setData({ tempCachedValues: { clientSecretName: { selected: AUTH_TYPE._NONE } } });

    const githubBanner = wrapper.find('[data-testid="gitrepo-githubdotcom-password-warning"]');

    expect(githubBanner.exists()).toBeFalsy();
  });

  it.each([
    ['https://github.com/user/repo', true],
    ['https://GitHub.com/user/repo', true],
    ['HTTPS://GITHUB.COM/user/repo', true],
    ['https://api.github.com/user/repo', false], // subdomain doesn't match
    ['https://raw.github.com/user/repo', false], // subdomain doesn't match
    ['https://company-github.com/user/repo', false], // doesn't contain exact 'https://github.com'
    ['https://github.company.com/user/repo', true], // contains exact 'https://github.com' at start
    ['https://gitlab.com/user/repo', false],
    ['https://bitbucket.org/user/repo', false],
    ['http://github.com/user/repo', false], // not https
    ['git@github.com:user/repo.git', false], // not https
  ])('correctly detect GitHub.com repository for URL: %s (expected: %s)', async(repoUrl, shouldShowBanner) => {
    const wrapper = mount(GitRepoComponent, initGitRepo({ mode: _CREATE }, { spec: { repo: repoUrl } }));

    await wrapper.setData({ tempCachedValues: { clientSecretName: { selected: AUTH_TYPE._BASIC } } });

    const githubBanner = wrapper.find('[data-testid="gitrepo-githubdotcom-password-warning"]');

    expect(githubBanner.exists()).toBe(shouldShowBanner);
  });
});

describe('view: fleet.cattle.io.gitrepo, GitHub App auth - should', () => {
  const originalDispatch = mockStore.dispatch;

  afterEach(() => {
    mockStore.dispatch = originalDispatch;
  });

  it('create an Opaque secret with the GitHub App data keys on doCreate', async() => {
    const fakeSecret: any = {
      metadata: { name: 'gitrepo-auth-abc' },
      save:     jest.fn().mockResolvedValue(undefined),
    };

    mockStore.dispatch = jest.fn().mockResolvedValue(fakeSecret);

    const wrapper = mount(GitRepoComponent, initGitRepo({ mode: _CREATE }));

    await (wrapper.vm as any).doCreate('clientSecretName', {
      selected:                AUTH_TYPE._GITHUB_APP,
      githubAppId:             'app-id',
      githubAppInstallationId: 'install-id',
      githubAppPrivateKey:     'private-key',
    });

    expect(fakeSecret._type).toBe('Opaque');
    expect(fakeSecret.data).toStrictEqual({
      github_app_id:              base64Encode('app-id'),
      github_app_installation_id: base64Encode('install-id'),
      github_app_private_key:     base64Encode('private-key'),
    });
    expect(fakeSecret.save).toHaveBeenCalledWith();
  });
});

describe('view: fleet.cattle.io.gitrepo, the credential a policy defaults to - should', () => {
  beforeEach(() => mockPolicyDefaults.mockReset());

  const applyDefaults = async(mode: string, spec = {}) => {
    mockPolicyDefaults.mockResolvedValue({ clientSecretName: 'tenant-1-git-credentials', helmSecretName: '' });

    const wrapper = mount(GitRepoComponent, initGitRepo({ mode }, { spec: { ...spec } }));

    await wrapper.vm.applyPolicyDefaults();

    return wrapper.vm.value.spec.clientSecretName;
  };

  it('fill an empty field while creating', async() => {
    expect(await applyDefaults(_CREATE)).toBe('tenant-1-git-credentials');
  });

  it('leave a credential the user already named alone', async() => {
    expect(await applyDefaults(_CREATE, { clientSecretName: 'chosen-by-hand' })).toBe('chosen-by-hand');
  });

  it('leave an existing repo alone', async() => {
    expect(await applyDefaults(_EDIT)).toBeUndefined();
    expect(mockPolicyDefaults).not.toHaveBeenCalled();
  });

  it('leave the field empty where no policy names one', async() => {
    mockPolicyDefaults.mockResolvedValue({ clientSecretName: '', helmSecretName: '' });

    const wrapper = mount(GitRepoComponent, initGitRepo({ mode: _CREATE }, { spec: {} }));

    await wrapper.vm.applyPolicyDefaults();

    expect(wrapper.vm.value.spec.clientSecretName).toBeFalsy();
  });
});

describe('view: fleet.cattle.io.gitrepo, auth secrets - should', () => {
  it.each([
    ['git', 'gitrepo-git-auth'],
    ['helm', 'gitrepo-helm-auth'],
  ])('not cache the %s secrets, as the selects on the page would replace each other\'s list', (_, testId) => {
    const wrapper = mount(GitRepoComponent, initGitRepo({ mode: _CREATE }));

    const select = wrapper.findAllComponents({ name: 'SelectOrCreateAuthSecret' }).find((c) => c.attributes('data-testid') === testId);

    expect(select?.props('cacheSecrets')).toBe(false);
  });
});

describe('view: fleet.cattle.io.gitrepo, Helm Repos URL regex - should', () => {
  const regex = 'https://charts.example.com/.*';

  const mountWithRegex = (selected: string) => {
    const wrapper = mount(GitRepoComponent, initGitRepo({ mode: _CREATE }, { spec: { helmRepoURLRegex: regex } }));

    wrapper.vm.updateCachedAuthVal({ selected }, 'helmSecretName');

    return wrapper;
  };

  it.each([
    AUTH_TYPE._BASIC,
    AUTH_TYPE._SSH,
  ])('keep the regex when the %s secret created in the form is selected again', (selected) => {
    const wrapper = mountWithRegex(selected);

    wrapper.vm.updateAuth(null, 'helmSecretName');
    wrapper.vm.updateCachedAuthVal({ selected }, 'helmSecretName');

    expect(wrapper.vm.value.spec.helmRepoURLRegex).toStrictEqual(regex);
    expect(wrapper.vm.displayHelmRepoUrlRegex).toStrictEqual(true);
    expect(wrapper.vm.tempCachedValues).toHaveProperty('helmSecretName', { selected });
  });

  it('remove the regex when Helm authentication is set to None', () => {
    const wrapper = mountWithRegex(AUTH_TYPE._BASIC);

    wrapper.vm.updateAuth(null, 'helmSecretName');
    wrapper.vm.updateCachedAuthVal({ selected: AUTH_TYPE._NONE }, 'helmSecretName');

    expect(wrapper.vm.value.spec.helmRepoURLRegex).toBeUndefined();
    expect(wrapper.vm.displayHelmRepoUrlRegex).toStrictEqual(false);
  });
});

describe('view: fleet.cattle.io.gitrepo, doCreate - should', () => {
  const originalDispatch = mockStore.dispatch;

  afterEach(() => {
    mockStore.dispatch = originalDispatch;
  });

  it('not create the secret again on a second save', async() => {
    const fakeSecret: any = {
      metadata: { name: 'helmrepo-auth-abc' },
      save:     jest.fn().mockResolvedValue(undefined),
    };

    mockStore.dispatch = jest.fn().mockResolvedValue(fakeSecret);

    const wrapper = shallowMount(GitRepoComponent, initGitRepo({ mode: _CREATE }));

    wrapper.vm.updateCachedAuthVal({
      selected: AUTH_TYPE._BASIC, publicKey: 'user', privateKey: 'pass'
    }, 'helmSecretName');

    await wrapper.vm.doCreateSecrets();
    await wrapper.vm.doCreateSecrets();

    expect(fakeSecret.save).toHaveBeenCalledTimes(1);
    expect(wrapper.vm.value.spec.helmSecretName).toStrictEqual('helmrepo-auth-abc');
  });
});

describe('view: fleet.cattle.io.gitrepo, options without a field - should', () => {
  it('keep them when the form is saved', async() => {
    const yamlOnly = {
      deleteNamespace:        true,
      helmSecretNameForPaths: 'per-path-creds',
      webhookSecret:          'webhook-creds',
      imageScanInterval:      '5m',
      imageScanCommit:        {
        authorName: 'fleet', authorEmail: 'fleet@example.com', messageTemplate: 'update images'
      },
    };
    const wrapper = mount(GitRepoComponent, initGitRepo({ mode: _EDIT, realMode: _EDIT }, {
      spec: {
        ...mockRepo.spec, repo: 'https://github.com/rancher/fleet-examples', branch: 'master', ...yamlOnly
      }
    }));

    await (wrapper.vm as any).applyHooks(BEFORE_SAVE_HOOKS);

    expect(wrapper.vm.value.spec).toStrictEqual(expect.objectContaining(yamlOnly));
  });
});
