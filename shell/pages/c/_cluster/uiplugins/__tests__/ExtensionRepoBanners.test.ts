import { reactive } from 'vue';
import { shallowMount, VueWrapper } from '@vue/test-utils';
import ExtensionRepoBanners from '@shell/pages/c/_cluster/uiplugins/ExtensionRepoBanners.vue';
import Banner from '@components/Banner/Banner.vue';
import { UI_PLUGINS_REPOS } from '@shell/config/uiplugins';

/**
 * The banners that explain why the extension catalog may be incomplete.
 *
 * Moved here from `index.test.ts` when the banners left `index.vue`; the assertions are
 * unchanged, but they now drive the component directly instead of the whole page.
 */

const t = (key: string, args?: object) => {
  if (args && Object.keys(args).length) {
    return `${ key } with ${ JSON.stringify(args) }`;
  }

  return key;
};

/**
 * Mirrors what Rancher actually puts on a ClusterRepo. Note that `indexConfigMapName` and
 * `downloadTime` are both absent until the backend has published an index for the repository,
 * and that it writes the two together. `indexConfigMapResourceVersion` is deliberately not
 * modelled: the field exists in the Go type but is never persisted, because the controller
 * reads it off a ConfigMap it built in memory rather than the applied one.
 */
const repoOf = (uid: string, indexed = false, url = `https://example.com/${ uid }`) => ({
  _key:        uid,
  id:          uid,
  nameDisplay: uid,
  urlDisplay:  url,
  metadata:    { name: uid } as Record<string, any>,
  isAirgap:    false,
  // Populated by Steve from the status conditions; absent until the backend reports something
  stateObj:    undefined as undefined | { error: boolean, message: string },
  status:      (indexed ? {
    indexConfigMapName: `${ uid }-0-${ uid }`,
    downloadTime:       '2026-11-12T20:37:28Z',
  } : {}) as Record<string, any>,
});

const mountWithRepos = async(repos: any[], loading = false, showAddReposBanner = false): Promise<VueWrapper<any>> => {
  const w = shallowMount(ExtensionRepoBanners, {
    props: {
      repos, loading, showAddReposBanner
    },
    global: { mocks: { t } },
  }) as VueWrapper<any>;

  await w.vm.$nextTick();

  return w;
};

const settle = async(w: VueWrapper<any>) => {
  await w.vm.$nextTick();
};

describe('component: ExtensionRepoBanners', () => {
  describe('pending repositories banner', () => {
    const failedBanner = (w: VueWrapper<any>) => w.find('[data-testid="extensions-failed-repos-banner"]');
    const downloadingBanner = (w: VueWrapper<any>) => w.find('[data-testid="extensions-downloading-repos-banner"]');

    /** How Rancher reports a repository it could not download: the real error on the condition. */
    const failRepo = (repo: any, message = 'head failure: context deadline exceeded') => {
      repo.status.conditions = [{
        type: 'Downloaded', status: 'False', message
      }];
    };

    it('should report a repository with no index as downloading', async() => {
      const repos = reactive([repoOf('repo-1', false, UI_PLUGINS_REPOS.OFFICIAL.URL)]);
      const w = await mountWithRepos(repos);

      expect(downloadingBanner(w).exists()).toBe(true);
      expect(failedBanner(w).exists()).toBe(false);
      expect(w.vm.downloadingRepoNames).toBe('repo-1');
    });

    it.each([
      // 2.16+ parks this placeholder on the condition with SetError, so it reads as a failure
      // even though the clone is simply still running
      ['the 2.16 downloading placeholder', [{
        type: 'Downloaded', status: 'False', message: 'downloading'
      }]],
      // Older Rancher sets no condition at all until the download finishes
      ['no conditions at all', []],
      ['a successful previous condition', [{ type: 'Downloaded', status: 'True' }]],
    ])('should treat %s as still downloading, not failed', async(_label, conditions) => {
      const repo = repoOf('repo-1', false, UI_PLUGINS_REPOS.OFFICIAL.URL);

      repo.status.conditions = conditions;
      const w = await mountWithRepos(reactive([repo]));

      expect(w.vm.failedRepos).toStrictEqual([]);
      expect(downloadingBanner(w).exists()).toBe(true);
    });

    it.each([
      ['Downloaded', 'Downloaded'],
      ['OCIDownloaded', 'OCIDownloaded'],
    ])('should report a %s failure even though Rancher cleared nextRetryAt', async(_label, type) => {
      // Rancher clears nextRetryAt once the retry budget is spent and for non-retriable errors,
      // so a permanently broken repository has no retry scheduled
      const repo = repoOf('repo-1', false, UI_PLUGINS_REPOS.OFFICIAL.URL);

      repo.status.conditions = [{
        type, status: 'False', message: 'repository not found'
      }];
      const w = await mountWithRepos(reactive([repo]));

      expect(w.vm.failedRepos).toStrictEqual([{
        id: 'repo-1', name: 'repo-1', state: 'failed', message: 'repository not found'
      }]);
      expect(failedBanner(w).exists()).toBe(true);
      expect(downloadingBanner(w).exists()).toBe(false);
    });

    it('should not call a repository broken just because another one is', async() => {
      const broken = repoOf('repo-1', false, UI_PLUGINS_REPOS.OFFICIAL.URL);
      const slow = repoOf('repo-2', false, UI_PLUGINS_REPOS.PARTNERS.URL);

      failRepo(broken);
      const w = await mountWithRepos(reactive([broken, slow]));

      expect(w.vm.failedRepos.map((r: any) => r.id)).toStrictEqual(['repo-1']);
      expect(w.vm.downloadingRepos.map((r: any) => r.id)).toStrictEqual(['repo-2']);
      expect(failedBanner(w).exists()).toBe(true);
      expect(downloadingBanner(w).exists()).toBe(true);
    });

    it('should drop a repository from the banner once its index arrives', async() => {
      const repos = reactive([repoOf('repo-1', false, UI_PLUGINS_REPOS.OFFICIAL.URL)]);
      const w = await mountWithRepos(repos);

      expect(downloadingBanner(w).exists()).toBe(true);

      Object.assign(repos[0].status, { indexConfigMapName: 'repo-1-0-abc', downloadTime: '2026-11-12T20:37:28Z' });
      await settle(w);

      expect(downloadingBanner(w).exists()).toBe(false);
      expect(failedBanner(w).exists()).toBe(false);
    });

    it('should not show either banner when every repository has an index', async() => {
      const repos = reactive([
        repoOf('repo-1', true, UI_PLUGINS_REPOS.OFFICIAL.URL),
        repoOf('repo-2', true, UI_PLUGINS_REPOS.PARTNERS.URL)
      ]);
      const w = await mountWithRepos(repos);

      expect(downloadingBanner(w).exists()).toBe(false);
      expect(failedBanner(w).exists()).toBe(false);
    });

    it('should not let either banner be dismissed', async() => {
      // Both states resolve on their own - Rancher retries a failure without being asked - so
      // neither is the user's to silence
      const broken = repoOf('repo-1', false, UI_PLUGINS_REPOS.OFFICIAL.URL);
      const slow = repoOf('repo-2', false, UI_PLUGINS_REPOS.PARTNERS.URL);

      failRepo(broken);
      const w = await mountWithRepos(reactive([broken, slow]));

      expect(failedBanner(w).attributes('closable')).toBe('false');
      expect(downloadingBanner(w).attributes('closable')).toBe('false');
    });

    it('should pass Rancher\'s message through with the retry it already contains', async() => {
      // Rancher appends ". Will retry after <duration>" itself, so the banner must not work the
      // retry out a second time from nextRetryAt and end up saying it twice
      const message = 'fetch: couldn\'t find remote ref "nope". Will retry after 5m55s';
      const broken = repoOf('repo-1', false, UI_PLUGINS_REPOS.OFFICIAL.URL);

      failRepo(broken, message);
      broken.status.nextRetryAt = '2026-11-19T14:32:10Z';
      const w = await mountWithRepos(reactive([broken]));

      expect((w.vm as any).failedRepos).toStrictEqual([{
        id: 'repo-1', name: 'repo-1', state: 'failed', message
      }]);
    });

    it('should report a repository that fails again after recovering', async() => {
      const repos = reactive([repoOf('repo-1', false, UI_PLUGINS_REPOS.OFFICIAL.URL)]);

      failRepo(repos[0]);
      const w = await mountWithRepos(repos);

      expect(failedBanner(w).exists()).toBe(true);

      // The retry succeeds, so the repository drops out of the pending list entirely
      repos[0].status = { indexConfigMapName: 'repo-1-0-abc', downloadTime: '2026-11-12T21:00:00Z' };
      await settle(w);
      expect(failedBanner(w).exists()).toBe(false);

      // ...and then it breaks again
      repos[0].status = {};
      failRepo(repos[0], 'fetch: unexpected client error');
      await settle(w);

      expect(failedBanner(w).exists()).toBe(true);
      expect(w.vm.failedRepos[0].message).toBe('fetch: unexpected client error');
    });

    describe('airgap', () => {
      // Mirrored internally, so the URL no longer points at github.com/rancher
      const MIRROR_URL = 'https://git.internal.example.com/mirror/ui-plugin-charts';

      const mirrorOf = (name: string, isAirgap: boolean) => ({
        ...repoOf('repo-1', false, MIRROR_URL), isAirgap, metadata: { name }
      });

      it.each([
        ['official', UI_PLUGINS_REPOS.OFFICIAL.NAME],
        ['partners', UI_PLUGINS_REPOS.PARTNERS.NAME],
      ])('should report the mirrored %s repository by name', async(_label, name) => {
        const repos = reactive([mirrorOf(name, true)]);
        const w = await mountWithRepos(repos);

        expect(w.vm.pendingRepos).toHaveLength(1);
        expect(downloadingBanner(w).exists()).toBe(true);
      });

      it('should not let a repository claim the official name outside an airgapped install', async() => {
        const repos = reactive([mirrorOf(UI_PLUGINS_REPOS.OFFICIAL.NAME, false)]);
        const w = await mountWithRepos(repos);

        expect(w.vm.pendingRepos).toStrictEqual([]);
        expect(downloadingBanner(w).exists()).toBe(false);
      });

      it('should ignore an unrelated mirrored repository', async() => {
        const repos = reactive([mirrorOf('my-internal-charts', true)]);
        const w = await mountWithRepos(repos);

        expect(w.vm.pendingRepos).toStrictEqual([]);
        expect(downloadingBanner(w).exists()).toBe(false);
      });
    });

    it.each([
      ['an unrelated chart repository', 'https://example.com/my-charts'],
      ['the community extensions repository', UI_PLUGINS_REPOS.COMMUNITY.URL],
    ])('should stay silent about %s that has no index', async(_label, url) => {
      const repos = reactive([repoOf('repo-1', false, url)]);
      const w = await mountWithRepos(repos);

      expect(w.vm.pendingRepos).toStrictEqual([]);
      expect(downloadingBanner(w).exists()).toBe(false);
    });

    it('should report the official and partners repositories', async() => {
      const repos = reactive([
        repoOf('repo-1', false, UI_PLUGINS_REPOS.OFFICIAL.URL),
        repoOf('repo-2', false, UI_PLUGINS_REPOS.PARTNERS.URL),
        repoOf('repo-3', false, 'https://example.com/my-charts'),
      ]);
      const w = await mountWithRepos(repos);

      expect(w.vm.downloadingRepoNames).toBe('repo-1, repo-2');
    });

    it.each([
      ['disabled', { _isClusterRepoDisabled: true }],
      ['hidden', { metadata: { annotations: { 'clusterrepo.cattle.io/hidden': 'true' } } }],
    ])('should ignore a %s repository that has no index', async(_label, overrides) => {
      const repos = reactive([{ ...repoOf('repo-1', false, UI_PLUGINS_REPOS.OFFICIAL.URL), ...overrides }]);
      const w = await mountWithRepos(repos);

      expect(w.vm.pendingRepos).toStrictEqual([]);
      expect(downloadingBanner(w).exists()).toBe(false);
    });
  });

  describe('while the page is loading', () => {
    it.each([
      ['failed', 'extensions-failed-repos-banner'],
      ['downloading', 'extensions-downloading-repos-banner'],
      ['add repositories', 'extensions-new-repos-banner'],
    ])('should not show the %s banner', async(_label, testId) => {
      const broken = repoOf('repo-1', false, UI_PLUGINS_REPOS.OFFICIAL.URL);
      const slow = repoOf('repo-2', false, UI_PLUGINS_REPOS.PARTNERS.URL);

      broken.status.conditions = [{
        type: 'Downloaded', status: 'False', message: 'repository not found'
      }];
      const w = await mountWithRepos(reactive([broken, slow]), true, true);

      expect(w.find(`[data-testid="${ testId }"]`).exists()).toBe(false);
    });
  });

  describe('add repositories banner', () => {
    it('should ask the page to add the repositories when its button is clicked', async() => {
      const w = shallowMount(ExtensionRepoBanners, {
        props:  { repos: [], showAddReposBanner: true },
        global: { mocks: { t }, renderStubDefaultSlot: true },
      });

      await w.find('[data-testid="extensions-new-repos-banner-action-btn"]').trigger('click');

      expect(w.emitted('add-repos')).toStrictEqual([[]]);
    });

    it.each([
      ['not be closable by default', {}, false],
      ['be closable when the page says it can be dismissed', { addReposBannerDismissable: true }, true],
    ])('should %s', (_label, props, closable) => {
      const w = shallowMount(ExtensionRepoBanners, {
        props: {
          repos: [], showAddReposBanner: true, ...props
        },
        global: { mocks: { t } },
      });

      expect(w.findComponent(Banner).props('closable')).toStrictEqual(closable);
    });

    it('should ask the page to dismiss the banner when it is closed', () => {
      const w = shallowMount(ExtensionRepoBanners, {
        props: {
          repos: [], showAddReposBanner: true, addReposBannerDismissable: true
        },
        global: { mocks: { t } },
      });

      w.findComponent(Banner).vm.$emit('close');

      expect(w.emitted('dismiss-add-repos')).toStrictEqual([[]]);
    });
  });
});
