import { computed, getCurrentInstance, inject, ref } from 'vue';
import semver from 'semver';
import { CATALOG, MANAGEMENT } from '@shell/config/types';
import { UI_PLUGINS_REPOS } from '@shell/config/uiplugins';
import { isRancherPrime, getVersionData } from '@shell/config/version';
import { PRIME_EXTENSIONS, PrimeSignal } from '@shell/config/prime-extensions';
import { isAdminUser } from '@shell/store/type-map';
import { repoDownloadState } from '@shell/utils/uiplugins-repos';
import { devMock } from '@shell/utils/prime-extensions-dev-mock';
import PluginInfoPanel from '@shell/pages/c/_cluster/uiplugins/PluginInfoPanel.vue';

/**
 * Where the Rancher Prime extensions repository is up to:
 * - `none`: not added (auto-add off or failed, or an admin removed it)
 * - `downloading`: added, Rancher is still building its index (about a minute)
 * - `failed`: added, but Rancher couldn't download it
 * - `ready`: added and indexed, the extensions can be installed
 * - `unknown`: the user can't read repositories (non-admins)
 */
export type PrimeRepoState = 'none' | 'downloading' | 'failed' | 'ready' | 'unknown';

export interface PrimeExtensionItem {
  name: string;
  label: string;
  /**
   * Latest version and when it was released (the card's subtitle); from the chart once the repository is indexed
   */
  version: string;
  updated: string;
  /**
   * rancher/icons name, until the chart's icon is known
   */
  icon: string;
  /**
   * What it gives, in one sentence (welcome modal rows)
   */
  gives: string;
  /**
   * What it needs (the "Ask your admin" message)
   */
  needs: string;
  /**
   * Short flowing prose for cards: what it gives, what it needs, who it's for (at most 5 lines)
   */
  description: string;
  experimental: boolean;
  installed: boolean;
  /**
   * Fits this environment, isn't installed, wasn't dismissed and is compatible
   */
  recommended: boolean;
  /**
   * Fits a specific signal of this environment, not only "works anywhere": ranks it higher
   */
  specific: boolean;
  /**
   * Why it's recommended, e.g. "You manage Amazon EKS clusters"
   */
  reason: string;
  /**
   * The user said it isn't for them: it loses "Recommended" but stays in the list
   */
  dismissed: boolean;
  /**
   * The running Rancher is too old for it
   */
  incompatible: boolean;
}

// In the design this is a user preference (it follows the user across browsers). The prototype keeps it in
// localStorage so that viewing it never writes to the backend.
const DISMISSED_KEY = 'prime-extensions-dismissed';

const readList = (key: string): string[] => {
  try {
    return JSON.parse(window.localStorage.getItem(key) || '[]');
  } catch {
    return [];
  }
};

// Shared by every surface, so dismissing on one updates the others
const dismissed = ref<string[]>(readList(DISMISSED_KEY));

const save = (key: string, list: string[]) => window.localStorage.setItem(key, JSON.stringify(list));

// DEV-ONLY MOCK (design-pipeline rancher/ux#589): latest version and release date per extension, until the Prime
// repository's charts provide them
const MOCK_RELEASES: Record<string, { version: string, updated: string }> = {
  'rancher-ai-ui':             { version: '1.1.0', updated: '2026-11-20' },
  observability:               { version: '2.4.1', updated: '2026-11-05' },
  'neuvector-ui-ext':          { version: '2.1.3', updated: '2026-10-28' },
  'vulnerability-scanner':     { version: '0.6.0', updated: '2026-11-12' },
  'runtime-enforcer':          { version: '0.3.1', updated: '2026-11-18' },
  kubewarden:                  { version: '3.2.0', updated: '2026-09-30' },
  harvester:                   { version: '1.6.2', updated: '2026-10-14' },
  elemental:                   { version: '3.1.0', updated: '2026-08-22' },
  'virtual-clusters':          { version: '0.9.2', updated: '2026-11-25' },
  capa:                        { version: '0.5.0', updated: '2026-11-02' },
  ali:                         { version: '1.4.1', updated: '2026-07-16' },
  'supportability-review-app': { version: '1.0.4', updated: '2026-10-09' },
  locales:                     { version: '0.2.0', updated: '2026-09-03' },
};

const CLUSTER_SIGNALS: Record<string, PrimeSignal> = {
  eks:       'aws',
  amazonec2: 'aws',
  aliyun:    'alibaba',
  ali:       'alibaba',
  harvester: 'harvester',
  elemental: 'edge',
};

export function usePrimeExtensions(store: any, t: (key: string, args?: any, raw?: boolean) => string) {
  const mock = devMock();
  // The shell API (slide-in panels) can only be injected during a component's setup; the notification helper uses
  // this composable outside one, and never opens the details drawer
  const shell: any = getCurrentInstance() ? inject('$shell', null) : null;

  const isPrime = computed(() => isRancherPrime());
  // With extension support off, the Extensions page only says it isn't enabled: recommending anything would be a dead
  // end (QA F5), so every Prime surface hides
  const extensionsEnabled = computed(() => {
    try {
      return !!store.getters['features/get']('uiextension');
    } catch {
      return false;
    }
  });
  const isAdmin = computed(() => isAdminUser(store.getters));

  const repoState = computed<PrimeRepoState>(() => {
    if (mock) {
      return isAdmin.value ? mock.repo : 'unknown';
    }

    if (!isAdmin.value) {
      return 'unknown';
    }

    const repo = store.getters['management/all'](CATALOG.CLUSTER_REPO)
      .find((r: any) => r.urlDisplay === UI_PLUGINS_REPOS.OFFICIAL.URL);

    return repo ? repoDownloadState(repo).state : 'none';
  });

  /**
   * Loads the repositories for admins, when nothing else has (cheap, a handful of resources)
   */
  const loadRepos = async() => {
    if (!mock && isAdmin.value && store.getters['management/schemaFor'](CATALOG.CLUSTER_REPO)) {
      await store.dispatch('management/findAll', { type: CATALOG.CLUSTER_REPO });
    }
  };

  const installedNames = computed<string[]>(() => {
    const loaded = (store.getters['uiplugins/plugins'] || []).map((p: any) => p.name);

    return mock ? [...mock.installed, ...loaded] : loaded;
  });

  /**
   * Environment signals, from data already loaded (clusters in the store, the browser language). The rest
   * (products installed on downstream clusters) would come from the usage data, so the prototype mocks them.
   */
  const signals = computed<PrimeSignal[]>(() => {
    const found = new Set<PrimeSignal>(['any']);
    const clusters = store.getters['management/all'](MANAGEMENT.CLUSTER) || [];

    clusters.forEach((c: any) => {
      const provider = `${ c.provisioner || c.status?.provider || '' }`.toLowerCase();
      const signal = CLUSTER_SIGNALS[provider];

      if (signal) {
        found.add(signal);
      }
    });

    if (!`${ window.navigator?.language || 'en' }`.toLowerCase().startsWith('en')) {
      found.add('language');
    }

    (mock?.env || []).forEach((s) => found.add(s as PrimeSignal));

    return [...found];
  });

  const rancherVersion = computed(() => semver.coerce(getVersionData()?.Version || '')?.version);

  const items = computed<PrimeExtensionItem[]>(() => {
    const list = PRIME_EXTENSIONS.map((ext) => {
      const key = `primeExtensions.items.${ ext.name }`;
      const installed = installedNames.value.includes(ext.name);
      const isDismissed = dismissed.value.includes(ext.name);
      const signal = ext.recommendWhen.find((s) => signals.value.includes(s));
      const incompatible = !!rancherVersion.value && semver.lt(rancherVersion.value, semver.coerce(ext.minRancher)?.version || '0.0.0');

      return {
        name:         ext.name,
        icon:         ext.icon,
        label:        t(`${ key }.label`, {}, true),
        gives:        t(`${ key }.gives`, {}, true),
        needs:        t(`${ key }.needs`, {}, true),
        description:  t(`${ key }.description`, {}, true),
        experimental: !!ext.experimental,
        version:      MOCK_RELEASES[ext.name]?.version || '1.0.0',
        updated:      MOCK_RELEASES[ext.name]?.updated || '',
        installed,
        recommended:  !!signal && !installed && !isDismissed && !incompatible,
        specific:     !!signal && signal !== 'any',
        reason:       signal ? t(`primeExtensions.reasons.${ signal }`, {}, true) : '',
        dismissed:    isDismissed,
        incompatible,
      };
    });

    // Recommended first (those that fit a specific signal before the "works anywhere" ones), then the rest by name;
    // installed ones last
    const rank = (i: PrimeExtensionItem) => (i.recommended ? (i.specific ? 0 : 1) : i.installed ? 3 : 2);

    return list.sort((a, b) => rank(a) - rank(b) || a.label.localeCompare(b.label));
  });

  const recommended = computed(() => (extensionsEnabled.value ? items.value.filter((i) => i.recommended) : []));
  const notInstalled = computed(() => items.value.filter((i) => !i.installed));

  const dismiss = (name: string) => {
    if (!dismissed.value.includes(name)) {
      dismissed.value = [...dismissed.value, name];
      save(DISMISSED_KEY, dismissed.value);

      // Say what happened and offer the way back, where it happened (QA F1)
      const label = items.value.find((i) => i.name === name)?.label || name;

      store.dispatch('growl/info', {
        title:  t('primeExtensions.dismissed.title', { name: label }, true),
        action: { label: t('primeExtensions.dismissed.undo', {}, true), run: () => restore(name) }
      });
    }
  };

  const restore = (name: string) => {
    dismissed.value = dismissed.value.filter((n) => n !== name);
    save(DISMISSED_KEY, dismissed.value);
  };

  /**
   * DEV-ONLY MOCK (design-pipeline rancher/ux#589): what the extension details drawer (PluginInfoPanel) is given for
   * a Prime extension. The real data comes from the Prime repository's chart once it's added and indexed.
   */
  const mockPanelInfo = (item: PrimeExtensionItem) => {
    // The latest is the card's version; two older minors under it
    const latest = semver.parse(item.version) || semver.parse('1.0.0');
    const older = [1, 2].map((n) => (latest.minor >= n ? `${ latest.major }.${ latest.minor - n }.0` : '')).filter(Boolean);
    const versions = [latest.version, ...older].map((version) => ({
      name: item.name, version, appVersion: version, isVersionCompatible: !item.incompatible, versionIncompatibilityData: {}
    }));
    const repoNote: Record<string, string> = {
      none:        t('primeExtensions.install.addsRepo', { name: item.label }, true),
      failed:      t('primeExtensions.install.retriesRepo', { name: item.label }, true),
      downloading: t('primeExtensions.install.waitsRepo', { name: item.label }, true),
    };

    return {
      id:                     `prime-${ item.name }`,
      name:                   item.name,
      label:                  item.label,
      description:            item.description,
      displayVersion:         versions[0].version,
      versions,
      installableVersions:    item.incompatible ? [] : versions,
      installed:              item.installed,
      installedVersion:       item.installed ? versions[0].version : undefined,
      incompatibilityMessage: item.incompatible ? t('primeExtensions.labels.incompatible', {}, true) : undefined,
      tags:                   item.experimental ? [{
        icon: 'tag-alt', iconTooltip: { key: 'generic.tags' }, labels: [t('primeExtensions.labels.experimental', {}, true)]
      }] : [],
      mockNotice:      repoNote[repoState.value],
      mockVersionInfo: {
        readme: [
          `## ${ item.label }`,
          item.gives,
          `**${ t('primeExtensions.details.needs', {}, true) }** ${ item.needs }`,
          t('primeExtensions.install.everyone', {}, true),
          `_${ t('primeExtensions.details.devMock', {}, true) }_`,
        ].join('\n\n')
      },
    };
  };

  /**
   * Install (admins): opens the extension details drawer, the same one the other extension cards open, where the
   * admin picks a version and installs. `onDismiss` runs when that drawer closes without an install (✕, Close, Escape,
   * a click outside), as long as the user is still on the same page: the welcome modal uses it to come back.
   */
  const openDetails = (item: PrimeExtensionItem, opts: { onDismiss?: () => void } = {}) => {
    if (!shell) {
      return;
    }

    // The store wraps the props in a reactive proxy, so the drawer is recognised by a token rather than by identity
    const info = { ...mockPanelInfo(item), mockOpenToken: `${ item.name }-${ Date.now() }` };
    const page = window.location.pathname;
    let installed = false;

    shell.slideIn.open(PluginInfoPanel, {
      props: {
        info,
        // PROTOTYPE: never installs. The real flow adds the Prime repository when needed (AddExtensionReposDialog's
        // doAddRepos + notifyRepoDownload), installs the chosen version and reports it in the Notification Center.
        onAction: () => (installed = true) && store.dispatch('growl/info', { title: t('primeExtensions.install.title', { name: item.label }, true), message: t('primeExtensions.install.devMock', {}, true) })
      },
      width:              'medium',
      height:             'full',
      closeOnRouteChange: ['name', 'params'],
    });

    if (opts.onDismiss) {
      // Open while this drawer (not another one) is showing
      const stop = store.watch(
        (state: any) => state.slideInPanel.isOpen && state.slideInPanel.componentProps?.info?.mockOpenToken === info.mockOpenToken,
        (open: boolean) => {
          if (open) {
            return;
          }

          stop();

          if (!installed && window.location.pathname === page) {
            opts.onDismiss?.();
          }
        }
      );
    }
  };

  /**
   * Where every "see all" goes: the Extensions page, Prime Extensions tab (`/c/_/` so standard users can open it)
   */
  const primeTabRoute = {
    name: 'c-cluster-uiplugins', params: { cluster: '_' }, hash: '#prime'
  };

  const askAdmin = (item: PrimeExtensionItem) => {
    store.dispatch('management/promptModal', {
      component:      'PrimeExtensionAskAdminDialog',
      ownsModal:      true,
      componentProps: { item }
    });
  };

  return {
    isPrime,
    isAdmin,
    repoState,
    loadRepos,
    items,
    recommended,
    notInstalled,
    dismiss,
    restore,
    openDetails,
    askAdmin,
    primeTabRoute,
  };
}
