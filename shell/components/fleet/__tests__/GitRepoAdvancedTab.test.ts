import { shallowMount } from '@vue/test-utils';
import { createStore } from 'vuex';
import { _EDIT } from '@shell/config/query-params';
import { AUTH_TYPE } from '@shell/config/types';
import GitRepoAdvancedTab from '@shell/components/fleet/GitRepoAdvancedTab.vue';
import SelectOrCreateAuthSecret from '@shell/components/form/SelectOrCreateAuthSecret.vue';

const mountTab = (gitAuthTypes: string[] | null) => {
  const store = createStore({ getters: { 'i18n/t': () => (key: string) => key } });

  return shallowMount(GitRepoAdvancedTab, {
    global: { plugins: [store] },
    props:  {
      value:                      { metadata: { namespace: 'fleet-default' }, spec: {} },
      mode:                       _EDIT,
      workspace:                  'fleet-default',
      tlsMode:                    'verify',
      tlsOptions:                 [],
      caBundle:                   '',
      isTls:                      true,
      displayHelmRepoUrlRegex:    false,
      tempCachedValues:           {},
      correctDriftEnabled:        false,
      pollingInterval:            60,
      showPollingIntervalWarning: false,
      specifyOption:              'specify',
      registerBeforeHook:         () => {},
      isGithubDotComRepository:   false,
      isBasicAuthSelected:        false,
      gitAuthTypes:               gitAuthTypes ?? undefined,
    },
  });
};

const authSelects = (gitAuthTypes: string[] | null) => mountTab(gitAuthTypes).findAllComponents(SelectOrCreateAuthSecret);

describe('component: GitRepoAdvancedTab', () => {
  it.each([
    [[AUTH_TYPE._SSH]],
    [null],
  ])('should offer git authentication of the auth types %p, warning on a mismatch', (gitAuthTypes) => {
    const gitAuth = authSelects(gitAuthTypes).find((c) => c.attributes('data-testid') === 'gitrepo-git-auth')!;

    expect(gitAuth.props('matchingAuthTypes')).toStrictEqual(gitAuthTypes);
    expect(gitAuth.props('mismatchWarningKey')).toStrictEqual('fleet.gitRepo.auth.gitUrlMismatch');
  });

  it('should not narrow helm authentication', () => {
    const helmAuth = authSelects([AUTH_TYPE._SSH]).find((c) => c.attributes('data-testid') === 'gitrepo-helm-auth')!;

    expect(helmAuth.props('matchingAuthTypes')).toBeNull();
    expect(helmAuth.props('mismatchWarningKey')).toBeNull();
  });

  it.each([
    ['git', 'gitrepo-git-auth'],
    ['helm', 'gitrepo-helm-auth'],
  ])('should not cache the %s secrets, as the selects on this tab would replace each other\'s list', (_, testId) => {
    const select = authSelects(null).find((c) => c.attributes('data-testid') === testId);

    expect(select?.props('cacheSecrets')).toBe(false);
  });
});
