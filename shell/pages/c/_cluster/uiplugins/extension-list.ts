import { sortBy } from '@shell/utils/sort';
import { Translation } from '@shell/types/t';
import { ChartVersion, Plugin } from '@shell/types/uiplugins';
import { CATALOG as CATALOG_ANNOTATIONS } from '@shell/config/labels-annotations';
import { compareChartVersions } from '@shell/utils/chart';
import { getPluginChartVersionLabel } from '@shell/utils/uiplugins';
import {
  isUIPlugin,
  uiPluginAnnotation,
  uiPluginHasAnnotation,
  isSupportedChartVersion,
  isChartVersionHigher,
  UI_PLUGIN_NAMESPACE,
  UI_PLUGIN_CHART_ANNOTATIONS,
  UI_PLUGIN_BUNDLE_MEMBERS_ANNOTATION,
  EXTENSIONS_INCOMPATIBILITY_TYPES,
} from '@shell/config/uiplugins';
import { installConflict, installConflictMessage } from './extension-conflicts';

/** Descriptions longer than this are cut short on the card. */
const MAX_DESCRIPTION_LENGTH = 200;

const UI_ICON_ANNOTATION = 'catalog.cattle.io/ui-icon';

/**
 * One card's worth of extension on the Extensions page.
 *
 * Widens the shared `Plugin` type with what this page works out for itself - install
 * progress, bundle membership, the errors to show and why an install is blocked. Most
 * members are optional because an item can come from a catalog chart, from an extension
 * already loaded in the browser, or from nothing but a Helm release left behind after its
 * repository went away, and those three know different things.
 */
export interface ExtensionItem extends Partial<Plugin> {
  name: string;
  label: string;
  id: string;
  /** The version shown on the card, as a label (chart version, with app version if they differ). */
  displayVersionLabel?: string;
  /** Latest installable version, when it is newer than the one installed. */
  upgrade?: string;
  /** Which operation is in flight, or false/undefined when none is. */
  installing?: string | boolean;
  /** Publish date of the version on show. */
  created?: string;
  /** Loaded from disk by a developer rather than installed from a chart. */
  isDeveloper?: boolean;
  primeOnly?: boolean;
  /** Repository the extension was installed from, when its chart is no longer in the catalog. */
  originalRepoNameDisplay?: string | null;
  /** This card is an umbrella chart that installs several extensions at once. */
  isBundle?: boolean;
  /** UIPlugin CRs of the extensions a bundle brought in. */
  bundleMembers?: any[];
  /** Members a bundle chart declares, readable before anything is installed. */
  bundleMemberNames?: string[];
  /** The UIPlugin CR backing an installed extension. */
  uiplugin?: any;
  /** Message from a failed extension load, or from a failed member of a bundle. */
  installedError?: string;
  /** Why this cannot be installed or upgraded, already spelled out for the user. */
  installConflictMessage?: string;
}

/** Everything list building reads, gathered so it does not have to reach into a component. */
export interface ExtensionListContext {
  /** Catalog charts, from `catalog/rawCharts`. */
  charts: any[];
  /** Extensions already loaded in the browser, from `uiplugins/plugins`. */
  loadedPlugins: any[];
  /** UIPlugin CRs. */
  pluginCRs: any[];
  /** Helm releases in the extensions namespace. */
  apps: any[];
  /** Operation in flight, by item id. */
  installing: Record<string, any>;
  /** Failed Helm operations, by item id. */
  helmErrors: Record<string, any>;
  /** Extension load failures, by extension name, from `uiplugins/errors`. */
  loadErrors: Record<string, any>;
  /** Repository an extension was installed from this session, by extension name. */
  installedFromRepo: Record<string, string>;
  rancherVersion: string | null;
  kubeVersion: string | null;
  /** Installed member name -> owning bundle, from the CRs. */
  bundleMembership: Record<string, string>;
  /** Members seen this visit, which outlives their CRs being deleted. */
  seenBundleMembers: Record<string, string>;
  t: Translation;
  /** A repository's display name, falling back to its raw name. */
  repoDisplayName: (repoName: string) => string;
}

/** Certification and gating flags, which are read from several different annotation sources. */
export function certificationFlags(annotations?: Record<string, string>) {
  return {
    primeOnly:    annotations?.[CATALOG_ANNOTATIONS.PRIME_ONLY] === 'true',
    experimental: annotations?.[CATALOG_ANNOTATIONS.EXPERIMENTAL] === 'true',
    certified:    annotations?.[CATALOG_ANNOTATIONS.CERTIFIED] === CATALOG_ANNOTATIONS._RANCHER,
  };
}

export function incompatibilityMessage(versionData: any, t: Translation): string {
  const { versionIncompatibilityData, version } = versionData;
  const params: Record<string, any> = { version, required: versionIncompatibilityData?.required };

  if (versionIncompatibilityData?.type === EXTENSIONS_INCOMPATIBILITY_TYPES.HOST) {
    params.mainHost = versionIncompatibilityData?.mainHost;
  }

  return t(versionIncompatibilityData?.cardMessageKey, params, true);
}

/** The Helm release for an extension, and the repository it names. */
function releaseFor(name: string, ctx: ExtensionListContext) {
  const app = ctx.apps.find((a) => a.metadata.name === name && a.metadata.namespace === UI_PLUGIN_NAMESPACE);
  const repoName = app?.spec?.chart?.metadata?.annotations?.[CATALOG_ANNOTATIONS.SOURCE_REPO_NAME] ||
    app?.metadata?.labels?.[CATALOG_ANNOTATIONS.CLUSTER_REPO_NAME];

  return { app, repoName };
}

/**
 * Describe an installed extension from its Helm release alone.
 *
 * Used when the chart has gone from the catalog - its repository was removed, or it was
 * installed from somewhere no longer visible. Without a card the extension stays loaded in
 * the browser with no way to uninstall it.
 */
function releaseOnlyItem(name: string, app: any, repoName: string | undefined, ctx: ExtensionListContext): Omit<ExtensionItem, 'id'> {
  const meta = app?.spec?.chart?.metadata;
  const annotations = meta?.annotations || {};

  return {
    name,
    label:                   annotations[UI_PLUGIN_CHART_ANNOTATIONS.DISPLAY_NAME] || meta?.name || name,
    description:             meta?.description,
    icon:                    meta?.icon || annotations[UI_ICON_ANNOTATION],
    versions:                [],
    displayVersion:          meta?.version,
    displayVersionLabel:     meta?.version || '-',
    installed:               true,
    installedVersion:        meta?.version,
    installing:              false,
    builtin:                 false,
    originalRepoNameDisplay: repoName ? ctx.repoDisplayName(repoName) : null,
    ...certificationFlags(annotations),
  };
}

/**
 * Point an installed extension's card at the version actually running, rather than the
 * latest the repository offers, and work out whether an upgrade is available.
 *
 * `installedVersion` is a chart version throughout. The UIPlugin CR reports the *app*
 * version, so the Helm release is the better source - it knows which chart version it
 * deployed - and matching the CR against `appVersion` is only a fallback for releases that
 * do not record one.
 *
 * A bundle's version is the umbrella chart's, never a member CR's, so for a bundle
 * (`fromBundle`) only the release's chart version is matched, and otherwise the card keeps
 * the version it already had.
 */
function applyInstalledVersion(item: ExtensionItem, appChartVersion: string | undefined, crVersion: string | undefined, fromBundle: boolean) {
  const installedVersion = item.versions?.find((v) => v.version === appChartVersion) ||
    (fromBundle ? undefined : item.versions?.find((v) => (v.appVersion ?? v.version) === crVersion));

  item.installedVersion = installedVersion?.version ?? appChartVersion ?? (fromBundle ? item.installedVersion : crVersion);
  item.displayVersion = item.installedVersion;
  item.displayVersionLabel = installedVersion ? getPluginChartVersionLabel(installedVersion) : item.installedVersion;

  if (installedVersion) {
    item.created = installedVersion.created;
    item.icon = installedVersion.icon || item.icon;

    Object.assign(item, certificationFlags(installedVersion.annotations));
  }

  const latestInstallable = item.installableVersions?.[0];

  // A bundle is skipped when its installed version is unknown, as the page always did.
  // A standalone extension compares regardless, which comes to the same thing:
  // `compareChartVersions` never ranks a missing installed version as older.
  const comparable = fromBundle ? !!item.installedVersion : true;

  if (latestInstallable && comparable && compareChartVersions(latestInstallable.version, item.installedVersion as string) > 0) {
    item.upgrade = getPluginChartVersionLabel(latestInstallable);
  }
}

/** A catalog chart, as a card. */
export function chartItem(chart: any, ctx: ExtensionListContext): ExtensionItem {
  const item: ExtensionItem = {
    name:                   chart.chartName,
    label:                  uiPluginAnnotation(chart, UI_PLUGIN_CHART_ANNOTATIONS.DISPLAY_NAME) || chart.chartNameDisplay,
    description:            chart.chartDescription,
    id:                     chart.id,
    versions:               [...chart.versions],
    installed:              false,
    builtin:                false,
    chart,
    incompatibilityMessage: '',
    // From the chart annotation rather than any CR, so a conflict can be spotted before
    // the bundle is installed. Empty for a regular extension.
    bundleMemberNames:      (uiPluginAnnotation(chart, UI_PLUGIN_BUNDLE_MEMBERS_ANNOTATION) || '')
      .split(',')
      .map((n: string) => n.trim())
      .filter((n: string) => !!n),
  };

  const compatibility = { rancherVersion: ctx.rancherVersion, kubeVersion: ctx.kubeVersion };

  item.installableVersions = item.versions?.filter((version) => isSupportedChartVersion({ version, ...compatibility }));
  item.versions = item.versions?.map((version) => isSupportedChartVersion({ version, ...compatibility }, true));

  const latestCompatible = item.installableVersions?.[0];
  const latestNotCompatible = item.versions?.find((version) => !version.isVersionCompatible);

  if (latestCompatible) {
    Object.assign(item, {
      ...certificationFlags(latestCompatible.annotations),
      displayVersion:      latestCompatible.version,
      displayVersionLabel: getPluginChartVersionLabel(latestCompatible),
      icon:                latestCompatible.icon,
      created:             latestCompatible.created,
    });
  } else {
    Object.assign(item, {
      primeOnly:           uiPluginHasAnnotation(chart, CATALOG_ANNOTATIONS.PRIME_ONLY, 'true'),
      experimental:        uiPluginHasAnnotation(chart, CATALOG_ANNOTATIONS.EXPERIMENTAL, 'true'),
      certified:           uiPluginHasAnnotation(chart, CATALOG_ANNOTATIONS.CERTIFIED, CATALOG_ANNOTATIONS._RANCHER),
      displayVersion:      item.versions?.[0]?.version,
      displayVersionLabel: getPluginChartVersionLabel(item.versions?.[0] as ChartVersion),
      icon:                chart.icon,
      created:             item.versions?.[0]?.created,
    });
  }

  if (latestNotCompatible && item.installableVersions?.length && isChartVersionHigher(latestNotCompatible.version, item.installableVersions[0].version)) {
    item.incompatibilityMessage = incompatibilityMessage(latestNotCompatible, ctx.t);
  }

  if (ctx.installing[item.id]) {
    item.installing = ctx.installing[item.id];
  }

  return item;
}

/** An extension already loaded in the browser but with no chart behind it. */
export function loadedPluginItem(plugin: any): ExtensionItem | null {
  const rancher = typeof plugin.metadata?.rancher === 'object' ? plugin.metadata.rancher : {};

  if (plugin.builtin && rancher[UI_PLUGIN_CHART_ANNOTATIONS.HIDDEN_BUILTIN]) {
    return null;
  }

  return {
    name:                plugin.name,
    label:               rancher.annotations?.[UI_PLUGIN_CHART_ANNOTATIONS.DISPLAY_NAME] || plugin.name,
    description:         plugin.metadata?.description,
    icon:                plugin.metadata?.icon,
    id:                  plugin.id,
    versions:            [],
    displayVersion:      plugin.metadata?.version,
    displayVersionLabel: plugin.metadata?.version || '-',
    installed:           true,
    installedVersion:    plugin.metadata?.version,
    builtin:             !!plugin.builtin,
    ...certificationFlags(rancher?.annotations),
  };
}

/**
 * Wire a member of a bundle onto the bundle's own card.
 *
 * A bundle is a single Helm release whose subcharts each create their own UIPlugin CR, so
 * the CR name never matches the chart name and the standard lookup would spawn one orphan
 * card per member. Resolve against the bundle instead, and never push more than one card -
 * the bundle has exactly one by definition.
 */
function wireBundleMember(cr: any, bundleName: string, all: ExtensionItem[], ctx: ExtensionListContext) {
  const { app, repoName } = releaseFor(bundleName, ctx);

  // Two repos can offer the same bundle - a repository's own gh-pages and ui-plugin-charts
  // both carry it - so mark the copy it was actually installed from, otherwise Upgrade on
  // the wrong card pulls from the wrong repo
  const item = (repoName && all.find((c) => c.name === bundleName && c.chart?.repoName === repoName)) ||
    all.find((c) => c.name === bundleName);

  if (!item) {
    // Nothing to describe the bundle with, and a card per member is what this whole path
    // exists to avoid, so leave it out rather than guess. Only the first member reaches
    // here - the card it pushes is what the lookup above finds for the rest.
    if (app) {
      all.push({
        ...releaseOnlyItem(bundleName, app, repoName, ctx),
        description:   app.spec?.chart?.metadata?.description || '-',
        id:            `${ bundleName }-${ app.spec?.chart?.metadata?.version }`,
        isDeveloper:   false,
        isBundle:      true,
        bundleMembers: [cr],
        uiplugin:      cr,
      });
    }

    return;
  }

  item.installed = true;
  item.isBundle = true;
  item.uiplugin = item.uiplugin || cr;

  // Rebuilt from scratch on every call, so this accumulates cleanly across the one call
  // made per member CR.
  item.bundleMembers = [...(item.bundleMembers || []), cr];
  item.installing = ctx.installing[item.id];

  applyInstalledVersion(item, app?.spec?.chart?.metadata?.version, undefined, true);
}

/** Mark the card for an installed extension, or add one if its chart has gone. */
export function wirePluginCR(cr: any, all: ExtensionItem[], ctx: ExtensionListContext) {
  const bundleName = ctx.bundleMembership[cr.name];

  if (bundleName) {
    return wireBundleMember(cr, bundleName, all, ctx);
  }

  const { app, repoName } = releaseFor(cr.name, ctx);

  // Falling back to the repo recorded at install time guards against a race where the app
  // is not readable yet - see https://github.com/rancher/dashboard/issues/17956
  const fallbackRepoName = ctx.installedFromRepo?.[cr.name];
  const item = (repoName && all.find((c) => c.name === cr.name && c.chart?.repoName === repoName)) ||
    (fallbackRepoName && all.find((c) => c.name === cr.name && c.chart?.repoName === fallbackRepoName)) ||
    null;

  if (!item) {
    all.push({
      ...releaseOnlyItem(cr.name, app, repoName, ctx),
      description:         app?.spec?.chart?.metadata?.description || cr.description || '-',
      id:                  `${ cr.name }-${ cr.version }`,
      displayVersion:      cr.version,
      displayVersionLabel: cr.version || '-',
      installedVersion:    cr.version,
      isDeveloper:         cr.isDeveloper,
      uiplugin:            cr,
    });

    return;
  }

  item.installed = true;
  item.uiplugin = cr;
  item.installing = ctx.installing[item.id];

  applyInstalledVersion(item, app?.spec?.chart?.metadata?.version, cr.version, false);
}

/**
 * Attach load and Helm failures to the cards that should report them.
 *
 * A bundle member has no card of its own, so its load error has to land on the bundle's
 * card - otherwise a broken member leaves no sign on the page at all. Several members can
 * fail against the same card, so collect before assigning, and name the member, since the
 * card's own title says nothing about which broke.
 */
export function mergeErrors(all: ExtensionItem[], ctx: ExtensionListContext) {
  const errorsByCard: Record<string, string[]> = {};

  Object.keys(ctx.loadErrors).forEach((errorName) => {
    const cardName = ctx.bundleMembership[errorName] || ctx.seenBundleMembers[errorName] || errorName;
    const error = ctx.loadErrors[errorName];
    const message = (error && typeof error === 'string') ? ctx.t(error, undefined, true) : '';

    errorsByCard[cardName] = errorsByCard[cardName] || [];

    if (message) {
      errorsByCard[cardName].push(cardName === errorName ? message : `${ errorName }: ${ message }`);
    }
  });

  Object.keys(errorsByCard).forEach((cardName) => {
    const item = all.find((c) => c.name === cardName);

    if (item) {
      item.installedError = errorsByCard[cardName].join(' ');
    }
  });

  Object.keys(ctx.helmErrors).forEach((errorId) => {
    const item = all.find((c) => c.id === errorId);

    if (item) {
      item.helmError = !!ctx.helmErrors[errorId];
    }
  });
}

/**
 * Every extension the page can show, from the catalog, from what is loaded in the browser
 * and from what is installed, merged into one card each and sorted by name.
 */
export function buildExtensionList(ctx: ExtensionListContext): ExtensionItem[] {
  let all = ctx.charts
    .filter((c) => isUIPlugin(c))
    .filter((c) => !uiPluginHasAnnotation(c, CATALOG_ANNOTATIONS.HIDDEN, 'true'))
    .map((chart) => chartItem(chart, ctx))
    .filter((c) => (c.versions?.length || 0) > 0);

  // Extensions installed as part of a bundle are represented by the bundle's own card, so
  // they must not get one of their own. The marker lives on the CR, which is why this is
  // sourced from the CRs rather than from the loaded extension - a loaded entry carries the
  // extension's own package.json, not CR data.
  const bundledMemberNames = new Set([
    ...Object.keys(ctx.bundleMembership),
    ...Object.keys(ctx.seenBundleMembers),
  ]);

  ctx.loadedPlugins.forEach((p) => {
    if (bundledMemberNames.has(p.name) || all.find((c) => c.name === p.name)) {
      return;
    }

    const item = loadedPluginItem(p);

    if (item) {
      all.push(item);
    }
  });

  ctx.pluginCRs.forEach((cr) => wirePluginCR(cr, all, ctx));

  mergeErrors(all, ctx);

  // Keep one card per installed extension, preferring the one that knows its CR
  const installedByName: Record<string, ExtensionItem> = {};

  all.forEach((item) => {
    if (item.description && item.description.length > MAX_DESCRIPTION_LENGTH) {
      item.description = `${ item.description.substr(0, MAX_DESCRIPTION_LENGTH) } ...`;
    }

    if (item.installed && (!installedByName[item.name] || item.uiplugin)) {
      installedByName[item.name] = item;
    }
  });

  all = all.filter((item) => !item.installed || installedByName[item.name] === item);

  // Resolved last, because the message names the other card the admin has to deal with and
  // that card's title is only known once the whole list exists. Stored on the item so the
  // card's tooltip and the info panel's banner read the same answer.
  const installed = {
    installedExtensionNames: new Set<string>(ctx.pluginCRs.map((cr) => cr.name)),
    bundleMembership:        ctx.bundleMembership,
  };

  all.forEach((item) => {
    item.installConflictMessage = installConflictMessage(installConflict(item, installed), all, ctx.t);
  });

  return sortBy(all, 'name', false);
}
