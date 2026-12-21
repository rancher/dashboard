import { VueWrapper } from '@vue/test-utils';

/**
 * Characterization tests for the extensions page.
 *
 * These exist to pin the page's current output while its internals are broken up into
 * modules. They assert nothing about what the behaviour *should* be - only that it does
 * not change. A diff here during a refactor means a regression, not a test to update.
 *
 * The fixtures below are one world covering every branch of list building: catalog
 * charts, developer loads, builtins, bundles, conflicts, fallback cards for charts that
 * have gone, load errors, Helm errors and version incompatibility.
 */

// `shell/config/uiplugins` reads this at module scope and webpack only defines it in a real
// build, so under Jest it is undefined and *every* chart version fails compatibility. Without
// it nothing is ever installable and the happy path - install actions, upgrades, the
// incompatibility message - never runs. Set it before the modules that capture it are loaded,
// which is why they are required rather than imported.
//
// It has to sit inside INFERRED_SHELL_VERSION_RANGE ('>= 217.0.0 < 220.0.0'): the same value
// is coerced into the current Shell version, which these fixtures are checked against.
process.env.UI_EXTENSIONS_API_VERSION = '217.0.0';

/* eslint-disable @typescript-eslint/no-var-requires */
const { mount } = require('@vue/test-utils');
const UiPluginsPage = require('@shell/pages/c/_cluster/uiplugins/index.vue').default;
const {
  UI_PLUGIN_NAMESPACE,
  UI_PLUGIN_ANNOTATION,
  UI_PLUGIN_CHART_ANNOTATIONS,
  UI_PLUGIN_METADATA,
  UI_PLUGIN_BUNDLE_MEMBERS_ANNOTATION,
  UI_PLUGINS_REPOS,
} = require('@shell/config/uiplugins');
const { CATALOG: CATALOG_ANNOTATIONS } = require('@shell/config/labels-annotations');
const { CATALOG } = require('@shell/config/types');
const { PLUGIN_DEVELOPER } = require('@shell/store/prefs');
const { installConflict } = require('../extension-conflicts');
/* eslint-enable @typescript-eslint/no-var-requires */

// Satisfied by the API version set above, so a version carrying it clears the gate
const COMPATIBLE_API = { [UI_PLUGIN_CHART_ANNOTATIONS.EXTENSIONS_VERSION]: '>=1.0.0' };

const UI_COMPONENT = { [UI_PLUGIN_ANNOTATION.NAME]: UI_PLUGIN_ANNOTATION.VALUE };

const BUNDLE = 'security-bundle';
const BUNDLE_MEMBERS = ['vulnerability-scanner', 'runtime-enforcer'];

const LONG_DESCRIPTION = `A very wordy extension. ${ 'Lorem ipsum dolor sit amet. '.repeat(12) }`;

/**
 * Mirrors the real helper in `shell/plugins/i18n.js`, which is a plain function reading
 * `this.$store`. Staying `this`-dependent is the point: a caller that hands a bare
 * `this.t` reference to a module outside the component loses the receiver, and that
 * fails here the same way it does in the browser.
 */
function t(this: { $store?: unknown } | void, key: string, args?: object, raw?: boolean) {
  if (!this || !this.$store) {
    throw new Error(`t('${ key }') called without a component receiver - the binding was lost`);
  }

  if (args && Object.keys(args).length) {
    return `${ key } with ${ JSON.stringify(args) }`;
  }

  return key;
}

/** A catalog chart version, as the repo index publishes it. */
const version = (v: string, annotations: Record<string, string> = {}, created = '2024-03-01T00:00:00Z') => ({
  version:     v,
  appVersion:  v,
  created,
  icon:        `${ v }-icon.svg`,
  annotations: {
    ...UI_COMPONENT, ...COMPATIBLE_API, ...annotations
  },
});

/** A chart from `catalog/rawCharts`. */
const chart = (name: string, versions: any[], extra: Record<string, any> = {}) => ({
  chartName:        name,
  chartNameDisplay: name,
  chartDescription: `${ name } description`,
  id:               `${ extra.repoName || 'official' }/${ name }`,
  repoName:         extra.repoName || 'official',
  repoNameDisplay:  extra.repoNameDisplay || 'Official',
  icon:             `${ name }.svg`,
  versions,
  ...extra,
});

/** A UIPlugin CR. `bundle` sets the marker the umbrella chart writes at install time. */
const cr = (name: string, v: string, bundle: string | null = null, extra: Record<string, any> = {}) => ({
  name,
  version:        v,
  description:    `${ name } CR description`,
  isInitialized:  true,
  pluginMetadata: bundle ? { [UI_PLUGIN_METADATA.BUNDLE]: bundle } : {},
  ...extra,
});

/** A Helm release in the extensions namespace. */
const app = (name: string, chartVersion: string, repoName = 'official', annotations: Record<string, string> = {}) => ({
  metadata: {
    name,
    namespace: UI_PLUGIN_NAMESPACE,
    labels:    { [CATALOG_ANNOTATIONS.CLUSTER_REPO_NAME]: repoName },
  },
  spec: {
    chart: {
      metadata: {
        name,
        version:     chartVersion,
        description: `${ name } app description`,
        icon:        `${ name }-app.svg`,
        annotations: { [CATALOG_ANNOTATIONS.SOURCE_REPO_NAME]: repoName, ...annotations },
      },
    },
  },
});

/** An entry from the uiplugins store - built from the extension's own package.json. */
const loaded = (name: string, v: string, extra: Record<string, any> = {}) => ({
  name,
  id:       `${ name }-${ v }`,
  metadata: {
    name,
    version:     v,
    description: `${ name } loaded description`,
    icon:        `${ name }-loaded.svg`,
    rancher:     { annotations: {} },
  },
  ...extra,
});

const rawCharts = () => {
  const charts: Record<string, any> = {};

  const add = (c: any) => {
    charts[c.id] = c;
  };

  // Plain catalog entry, never installed, with a description long enough to be truncated
  add(chart('simple-available', [
    version('2.1.0', { [CATALOG_ANNOTATIONS.CERTIFIED]: CATALOG_ANNOTATIONS._RANCHER }),
    version('2.0.0', { [CATALOG_ANNOTATIONS.CERTIFIED]: CATALOG_ANNOTATIONS._RANCHER }),
  ], { chartDescription: LONG_DESCRIPTION }));

  // Installed standalone, with a newer version on offer
  add(chart('installed-standalone', [
    version('1.5.0'),
    version('1.4.0'),
  ]));

  // Excluded from the page entirely by the hidden annotation
  add(chart('hidden-chart', [version('1.0.0', { [CATALOG_ANNOTATIONS.HIDDEN]: 'true' })]));

  // Carries the deprecated annotation, which shows as a card status
  add(chart('deprecated-ext', [version('3.0.0', { [CATALOG_ANNOTATIONS.DEPRECATED]: 'true' })]));

  // Latest version needs a Rancher this install does not have, so the card explains why
  add(chart('incompatible-latest', [
    version('4.0.0', { [UI_PLUGIN_CHART_ANNOTATIONS.RANCHER_VERSION]: '>= 99.0.0' }),
    version('3.9.0'),
  ]));

  // Marked prime-only, which gates it outside a Prime install
  add(chart('prime-only-ext', [version('1.0.0', { [CATALOG_ANNOTATIONS.PRIME_ONLY]: 'true' })]));

  // Experimental, and not certified by Rancher, so it carries both tags
  add(chart('experimental-ext', [version('0.1.0', { [CATALOG_ANNOTATIONS.EXPERIMENTAL]: 'true' })]));

  // The same extension offered by two repositories, installed from the partner copy
  add(chart('multi-repo-ext', [version('1.2.0')], { repoName: 'official', repoNameDisplay: 'Official' }));
  add(chart('multi-repo-ext', [version('1.2.0')], { repoName: 'partners', repoNameDisplay: 'Partners' }));

  // Chart and app versions disagree, and the CR reports the app version while the Helm
  // release reports the chart version. Which of the two the lookup prefers decides the
  // version on the card, so the entries are arranged to resolve differently either way.
  add(chart('appversion-skew', [
    { ...version('2.0.0'), appVersion: '1.9.0' },
    { ...version('1.0.0'), appVersion: '0.9.0' },
  ]));

  // Installed, but the Helm release reports no chart version, so the CR's app version is
  // all there is left to match the installed chart version on
  add(chart('noversion-app-ext', [
    { ...version('3.0.0'), appVersion: '2.5.0' },
    { ...version('2.0.0'), appVersion: '1.5.0' },
  ]));

  // An umbrella chart naming the extensions it brings in
  add(chart(BUNDLE, [
    version('1.1.0', {
      [UI_PLUGIN_BUNDLE_MEMBERS_ANNOTATION]:      BUNDLE_MEMBERS.join(','),
      [UI_PLUGIN_CHART_ANNOTATIONS.DISPLAY_NAME]: 'SUSE Security',
    }),
    version('1.0.0', { [UI_PLUGIN_BUNDLE_MEMBERS_ANNOTATION]: BUNDLE_MEMBERS.join(',') }),
  ]));

  // A second bundle, not installed, whose members clash with what is already installed
  add(chart('conflicting-bundle', [
    version('2.0.0', { [UI_PLUGIN_BUNDLE_MEMBERS_ANNOTATION]: `${ BUNDLE_MEMBERS[0] },installed-standalone` }),
  ]));

  return charts;
};

const uiplugins = () => [
  // Loaded by developer load, so it has no chart behind it
  loaded('dev-loaded', '0.0.1', { isDeveloper: true }),
  // Shipped with the dashboard
  { ...loaded('builtin-ext', '1.0.0'), builtin: true },
  // Shipped with the dashboard but marked hidden, so it never gets a card
  {
    ...loaded('builtin-hidden', '1.0.0'),
    builtin:  true,
    metadata: {
      name:    'builtin-hidden',
      version: '1.0.0',
      rancher: { [UI_PLUGIN_CHART_ANNOTATIONS.HIDDEN_BUILTIN]: true, annotations: {} },
    },
  },
  // Already represented by the bundle's card, so it must not get one of its own
  loaded(BUNDLE_MEMBERS[0], '0.9.0'),
  loaded(BUNDLE_MEMBERS[1], '0.8.0'),
];

const plugins = () => [
  cr('installed-standalone', '1.4.0'),
  cr('multi-repo-ext', '1.2.0'),
  cr(BUNDLE_MEMBERS[0], '0.9.0', BUNDLE),
  cr(BUNDLE_MEMBERS[1], '0.8.0', BUNDLE),
  // Installed, but its chart is no longer in any repository
  cr('orphan-ext', '5.0.0'),
  // Installed from a developer load
  cr('dev-loaded', '0.0.1', null, { isDeveloper: true }),
  // CR reports the app version 0.9.0; the Helm release below reports chart version 2.0.0
  cr('appversion-skew', '0.9.0'),
  // Its Helm release reports no chart version, so this app version is the only way to
  // tell which chart version is running
  cr('noversion-app-ext', '1.5.0'),
];

const apps = () => [
  app('installed-standalone', '1.4.0'),
  app('multi-repo-ext', '1.2.0', 'partners'),
  app(BUNDLE, '1.0.0'),
  app('orphan-ext', '5.0.0', 'gone-repo', { [UI_PLUGIN_CHART_ANNOTATIONS.DISPLAY_NAME]: 'Orphaned Extension' }),
  app('appversion-skew', '2.0.0'),
  // A release that names its repository but not its chart version
  {
    metadata: {
      name:      'noversion-app-ext',
      namespace: UI_PLUGIN_NAMESPACE,
      labels:    { [CATALOG_ANNOTATIONS.CLUSTER_REPO_NAME]: 'official' },
    },
    spec: { chart: { metadata: { name: 'noversion-app-ext', annotations: {} } } },
  },
];

const uiErrors = () => ({
  // Lands on the bundle's card, named after the member that failed
  [BUNDLE_MEMBERS[1]]:    'plugins.error.generic',
  'installed-standalone': 'plugins.error.api',
});

/**
 * A ClusterRepo. Only the official and partner URLs count as extension repositories, so
 * the URL decides whether the page reports on it at all.
 */
const repoOf = (name: string, url: string, { indexed = false, failure = '' } = {}) => ({
  _key:        name,
  id:          name,
  nameDisplay: name,
  urlDisplay:  url,
  isAirgap:    false,
  metadata:    { name, annotations: {} },
  status:      {
    ...(indexed ? { indexConfigMapName: `${ name }-0`, downloadTime: '2026-11-12T20:37:28Z' } : {}),
    ...(failure ? {
      conditions: [{
        type: 'Downloaded', status: 'False', message: failure
      }]
    } : {}),
  },
});

const OFFICIAL_REPO = () => repoOf('official', UI_PLUGINS_REPOS.OFFICIAL.URL, { indexed: true });
const PARTNERS_REPO = () => repoOf('partners', UI_PLUGINS_REPOS.PARTNERS.URL, { indexed: true });

/**
 * Mount options are deliberately identical for every case, and must stay identical across
 * the refactor - that is what makes the rendered DOM comparable before and after.
 *
 * `ExtensionRepoBanners` and `ExtensionCardGrid` are opted out of shallow stubbing so that
 * markup moved into them keeps rendering inline here. Naming a component that does not
 * exist yet is harmless, and it means this file does not change when they appear.
 */
const STUBS = {
  ExtensionRepoBanners: false,
  ExtensionCardGrid:    false,
};

interface MountOptions {
  pluginDeveloper?: boolean;
  repos?: any[];
  loading?: boolean;
  hasFeatureFlag?: boolean;
  reloadRequired?: boolean;
  activeTab?: string;
  activeTabButtonId?: string;
  bannerSetting?: string;
  empty?: boolean;
}

const mountPage = ({
  pluginDeveloper = false,
  repos = [],
  loading = false,
  hasFeatureFlag = true,
  reloadRequired = false,
  activeTab = '',
  activeTabButtonId,
  bannerSetting,
  empty = false,
}: MountOptions = {}): VueWrapper<any> => {
  const appList = apps();

  const store = {
    getters: {
      'prefs/get':         (key: string) => (key === PLUGIN_DEVELOPER ? pluginDeveloper : undefined),
      'prefs/theme':       'light',
      'catalog/rawCharts': empty ? {} : rawCharts(),
      'uiplugins/plugins': empty ? [] : uiplugins(),
      'uiplugins/errors':  empty ? {} : uiErrors(),
      'management/all':    (type: string) => (type === CATALOG.CLUSTER_REPO ? repos : appList),
      'i18n/withFallback': (_key: string, _fallback: null, repoName: string) => repoName,
    },
    dispatch: () => Promise.resolve(),
  };

  const w = mount(UiPluginsPage, {
    shallow: true,
    global:  {
      mocks:                 { $store: store, t },
      stubs:                 STUBS,
      renderStubDefaultSlot: true,
    },
  }) as VueWrapper<any>;

  w.vm.rancherVersion = '2.12.0';
  w.vm.kubeVersion = '1.31.0';
  w.vm.plugins = empty ? [] : plugins();
  w.vm.installing = empty ? {} : { 'official/deprecated-ext': 'install' };
  w.vm.errors = empty ? {} : { 'partners/multi-repo-ext': 'helm blew up' };
  w.vm.loading = loading;
  w.vm.hasFeatureFlag = hasFeatureFlag;
  w.vm.reloadRequired = reloadRequired;
  w.vm.activeTab = activeTab;
  w.vm.activeTabButtonId = activeTabButtonId;

  if (bannerSetting !== undefined) {
    w.vm.addExtensionReposBannerSetting = { value: bannerSetting };
  }

  return w;
};

/**
 * Chart, CR and member objects are fixtures echoed straight back, so record which one is
 * attached rather than its whole body. Everything else is derived and kept verbatim.
 */
const projectItem = (item: any) => ({
  ...item,
  chart:         item.chart ? `chart:${ item.chart.id }` : item.chart,
  uiplugin:      item.uiplugin ? `cr:${ item.uiplugin.name }` : item.uiplugin,
  bundleMembers: item.bundleMembers?.map((m: any) => m.name),
});

describe('page: UI plugins/Extensions [characterization]', () => {
  describe('available', () => {
    it('should build the same extension list from a full world', () => {
      const w = mountPage();

      expect(w.vm.available.map(projectItem)).toMatchSnapshot();
    });

    it('should build the same extension list for an extension developer', () => {
      const w = mountPage({ pluginDeveloper: true });

      expect(w.vm.available.map(projectItem)).toMatchSnapshot();
    });
  });

  describe('pluginCards', () => {
    it.each([
      ['installed'],
      ['available'],
    ])('should build the same cards for the %s tab', (tab) => {
      const w = mountPage();

      w.vm.activeTab = tab;

      expect(w.vm.pluginCards.map((card: any) => ({ ...card, plugin: `item:${ card.plugin.id }` }))).toMatchSnapshot();
    });

    it('should build the same cards for the builtin tab', () => {
      const w = mountPage({ pluginDeveloper: true });

      w.vm.activeTab = 'builtin';

      expect(w.vm.pluginCards.map((card: any) => ({ ...card, plugin: `item:${ card.plugin.id }` }))).toMatchSnapshot();
    });
  });

  describe('derived state', () => {
    /** What `installConflict` judges against, which the page assembles for the list builder. */
    const installedState = (w: VueWrapper<any>) => ({
      installedExtensionNames: new Set<string>(w.vm.plugins.map((cr: any) => cr.name)),
      bundleMembership:        w.vm.bundleMembership,
    });

    const memberNames = (w: VueWrapper<any>) => new Set<string>([
      ...Object.keys(w.vm.bundleMembership),
      ...Object.keys(w.vm.seenBundleMembers),
    ]);

    it('should keep the same installed list and bundle bookkeeping', () => {
      const w = mountPage();

      expect({
        installed:          w.vm.installed.map((p: any) => p.id),
        bundleMembership:   w.vm.bundleMembership,
        bundledMemberNames: [...memberNames(w)].sort(),
        installedNames:     [...installedState(w).installedExtensionNames].sort(),
      }).toMatchSnapshot();
    });

    it('should keep the same conflicts', () => {
      const w = mountPage();
      const installed = installedState(w);

      expect(w.vm.available.map((p: any) => ({
        id:       p.id,
        conflict: installConflict(p, installed),
        message:  p.installConflictMessage,
      }))).toMatchSnapshot();
    });
  });

  /**
   * Pins the markup the page itself renders. Child components are stubbed, so what is
   * compared is this page's own structure - its wrappers, ids, classes, ARIA wiring,
   * conditionals and the props it hands each child.
   *
   * Moving markup into a new component must leave these byte-identical: the new component
   * is opted out of stubbing in STUBS, so its template renders inline exactly where the
   * markup used to be.
   */
  describe('rendered DOM', () => {
    it.each([
      ['the feature flag is off and the page is still loading', { hasFeatureFlag: false, loading: true }],
      ['the feature flag is off', { hasFeatureFlag: false }],
      ['the page is loading', { loading: true }],
      ['no extension matches the active tab', { empty: true, activeTab: 'installed' }],
      ['the installed tab is showing', { activeTab: 'installed', repos: [OFFICIAL_REPO(), PARTNERS_REPO()] }],
      ['the available tab is showing', { activeTab: 'available', repos: [OFFICIAL_REPO(), PARTNERS_REPO()] }],
      ['the builtin tab is showing', {
        activeTab: 'builtin', pluginDeveloper: true, repos: [OFFICIAL_REPO(), PARTNERS_REPO()]
      }],
      ['a reload is required', {
        activeTab: 'installed', reloadRequired: true, repos: [OFFICIAL_REPO(), PARTNERS_REPO()]
      }],
      ['a tab has been selected, so the panel is labelled by its button', {
        activeTab: 'installed', activeTabButtonId: 'installed-tab-button', repos: [OFFICIAL_REPO(), PARTNERS_REPO()]
      }],
      ['the partners repository is missing', { activeTab: 'available', repos: [OFFICIAL_REPO()] }],
      ['the add repositories banner has been dismissed', {
        activeTab: 'available', repos: [], bannerSetting: 'false'
      }],
      ['a repository failed to download', {
        activeTab: 'available',
        repos:     [OFFICIAL_REPO(), repoOf('partners', UI_PLUGINS_REPOS.PARTNERS.URL, { failure: 'dial tcp: lookup failed. Will retry after 5m' })],
      }],
      ['a repository is still downloading', {
        activeTab: 'available',
        repos:     [OFFICIAL_REPO(), repoOf('partners', UI_PLUGINS_REPOS.PARTNERS.URL)],
      }],
    ])('should render the same markup when %s', async(_case, options) => {
      const w = mountPage(options as MountOptions);

      // The state above is applied after mount, so the DOM only catches up on the next tick
      await w.vm.$nextTick();

      // Seeding `plugins` makes the CR watcher ask for a reload, which would otherwise show
      // the reload banner in every case and make this state impossible to vary
      w.vm.reloadRequired = !!(options as MountOptions).reloadRequired;
      await w.vm.$nextTick();

      expect(w.html()).toMatchSnapshot();
    });
  });

  /**
   * The watchers are the only part of the page that carries state between renders, and the
   * `installing` map they write feeds straight back into `available`. None of it is covered
   * by the data snapshots above, which read a settled component.
   */
  describe('watchers', () => {
    const helmOp = (releaseName: string, action: string, { transitioning = false, error = false } = {}) => ({
      namespace: UI_PLUGIN_NAMESPACE,
      metadata:  { creationTimestamp: '2026-01-01T00:00:00Z', state: { transitioning, error } },
      status:    { releaseName, action },
    });

    const settle = async(w: VueWrapper<any>) => {
      await w.vm.$nextTick();
      await w.vm.$nextTick();
    };

    it.each([
      ['an install is in flight', [helmOp('installed-standalone', 'install', { transitioning: true })]],
      ['an upgrade is in flight', [helmOp('installed-standalone', 'upgrade', { transitioning: true })]],
      ['an uninstall has finished', [helmOp('installed-standalone', 'uninstall')]],
      ['an operation failed', [helmOp('installed-standalone', 'install', { error: true })]],
      ['a bundle is being installed', [helmOp(BUNDLE, 'install', { transitioning: true })]],
      ['two extensions are busy at once', [
        helmOp('installed-standalone', 'upgrade', { transitioning: true }),
        helmOp('multi-repo-ext', 'install', { transitioning: true }),
      ]],
      ['nothing is happening', []],
    ])('should settle to the same install state when %s', async(_case, ops) => {
      const w = mountPage({ activeTab: 'installed' });

      w.vm.installing = {};
      w.vm.errors = {};
      w.vm.helmOps = ops;

      await settle(w);

      expect({ installing: w.vm.installing, errors: w.vm.errors }).toMatchSnapshot();
    });

    /**
     * Records what actually happens today, which is NOT that the downgrade label survives.
     *
     * The `plugins` watcher runs first and clears the marker, because the CR's version
     * matches no loaded extension while the downgrade is in flight - that is the whole
     * point of a downgrade. By the time the `helmOps` watcher looks, `installing` no
     * longer says 'downgrade', so its guard does not fire and the card is relabelled as
     * upgrading. The guard only holds when nothing touches the CR list, which is what the
     * isolated test in `index.test.ts` sets up.
     *
     * Pinned rather than fixed: this is pre-existing behaviour and changing it is not a
     * refactor. See the note in the review write-up.
     */
    it('should settle the same way when a downgrade and a Helm upgrade race', async() => {
      const w = mountPage({ activeTab: 'installed' });
      const target = w.vm.available.find((p: any) => p.name === 'installed-standalone');

      w.vm.installing = { [target.id]: 'downgrade' };
      w.vm.helmOps = [helmOp('installed-standalone', 'upgrade', { transitioning: true })];

      await settle(w);

      expect(w.vm.installing).toMatchSnapshot();
    });

    it('should ask for a reload once an extension has been removed', async() => {
      const w = mountPage({ activeTab: 'installed' });

      expect(w.vm.reloadRequired).toBe(false);

      w.vm.plugins = plugins().slice(0, 2);

      await settle(w);

      expect(w.vm.reloadRequired).toBe(true);
    });

    it('should keep recognising bundle members after their CRs are removed', async() => {
      const w = mountPage({ activeTab: 'installed' });

      await settle(w);

      const before = Object.keys(w.vm.seenBundleMembers).sort();

      expect(before.length).toBeGreaterThan(0);

      w.vm.plugins = [];

      await settle(w);

      // The CRs are gone, so membership is empty, but what was seen this visit is remembered
      expect(w.vm.bundleMembership).toStrictEqual({});
      expect(Object.keys(w.vm.seenBundleMembers).sort()).toStrictEqual(before);
    });
  });
});
