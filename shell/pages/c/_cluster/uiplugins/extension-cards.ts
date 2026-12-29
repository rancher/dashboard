import day from 'dayjs';
import { Translation } from '@shell/types/t';
import { isMissingDate } from '@shell/utils/time';
import { CATALOG as CATALOG_ANNOTATIONS } from '@shell/config/labels-annotations';
import { uiPluginHasAnnotation } from '@shell/config/uiplugins';
import { compareChartVersions } from '@shell/utils/chart';
import { ExtensionItem } from './extension-list';

/** An entry in a card's action menu, or a separator between groups of them. */
export interface CardAction {
  label?: string;
  action?: string;
  icon?: string;
  enabled?: boolean;
  divider?: boolean;
}

/** An icon with a tooltip and some text, as the card sub-header and footer render them. */
export interface CardDetail {
  icon: string;
  iconTooltip: { key: string };
  label?: string;
  labels?: string[];
}

/** A badge in the card header. */
export interface CardStatus {
  icon: string;
  color: string;
  tooltip: { text: string };
}

const INSTALLING_LABELS: Record<string, string> = {
  install:   'plugins.labels.installing',
  uninstall: 'plugins.labels.uninstalling',
  upgrade:   'plugins.labels.upgrading',
  downgrade: 'plugins.labels.downgrading',
};

/**
 * What the card offers to do with this extension.
 *
 * A bundle whose next version would collide with a standalone extension cannot be upgraded
 * into - Helm rejects it - so a blocked card offers uninstall but not the upgrade.
 */
export function getPluginActions(plugin: ExtensionItem, t: Translation): CardAction[] {
  const actions: CardAction[] = [];
  const blocked = !!plugin.installConflictMessage;

  if (plugin.installed) {
    if (!!plugin.upgrade && !blocked) {
      actions.push({
        label: t('plugins.upgrade.label'), action: 'upgrade', icon: 'icon-upgrade-alt'
      });
    }

    if (plugin.installableVersions?.some((v) => compareChartVersions(plugin.installedVersion as string, v.version) > 0)) {
      actions.push({
        label: t('plugins.downgrade.label'), action: 'downgrade', icon: 'icon-downgrade-alt'
      });
    }

    if (!plugin.builtin) {
      if (actions.length > 0) {
        actions.push({ divider: true });
      }

      actions.push({
        label: t('plugins.uninstall.label'), action: 'uninstall', icon: 'icon-delete'
      });
    }
  } else if (plugin.installableVersions?.length && !blocked) {
    actions.push({
      label: t('plugins.install.label'), action: 'install', icon: 'icon-plus', enabled: true
    });
  }

  return actions;
}

/** Version, publish date and whatever operation is in flight. */
export function getSubHeaderItems(plugin: ExtensionItem, t: Translation): CardDetail[] {
  const items: CardDetail[] = [{
    icon:        'icon-version-alt',
    iconTooltip: { key: 'tableHeaders.version' },
    label:       plugin.displayVersionLabel,
  }];

  if (!isMissingDate(plugin.created)) {
    items.push({
      icon:        'icon-refresh-alt',
      iconTooltip: { key: 'tableHeaders.lastUpdated' },
      label:       day(plugin.created).format('MMM D, YYYY'),
    });
  }

  if (plugin.installing) {
    items.push({
      icon:        'icon-spinner icon-spin',
      iconTooltip: { key: 'plugins.tooltips.installing' },
      label:       t(INSTALLING_LABELS[plugin.installing as string] || INSTALLING_LABELS.install),
    });
  }

  return items;
}

/** Where the extension came from, and what kind of extension it is. */
export function getFooterItems(plugin: ExtensionItem, t: Translation): CardDetail[] {
  const items: CardDetail[] = [];
  const repoName = plugin?.chart?.repoNameDisplay || plugin?.originalRepoNameDisplay;

  if (repoName) {
    items.push({
      icon:        'repository-alt',
      iconTooltip: { key: 'tableHeaders.repoName' },
      labels:      [repoName],
    });
  }

  const labels: string[] = [];

  if (plugin.isDeveloper) {
    labels.push(t('plugins.labels.isDeveloper'));
  }

  if (plugin.primeOnly) {
    labels.push(t('plugins.labels.primeOnly'));
  }

  if (plugin.builtin) {
    labels.push(t('plugins.labels.builtin'));
  }

  if (!plugin.builtin && !plugin.certified && !plugin.isDeveloper) {
    labels.push(t('plugins.labels.third-party'));
  }

  if (!plugin.builtin && plugin.experimental) {
    labels.push(t('plugins.labels.experimental'));
  }

  if (labels.length) {
    items.push({
      icon: 'tag-alt', iconTooltip: { key: 'generic.tags' }, labels
    });
  }

  return items;
}

/**
 * The badges in the card header. Everything wrong with the extension is collected into one
 * error badge, so a card never carries a row of them.
 */
export function getStatuses(plugin: ExtensionItem, t: Translation): CardStatus[] {
  const statuses: CardStatus[] = [];
  const tooltips: string[] = [];

  if (uiPluginHasAnnotation(plugin?.chart, CATALOG_ANNOTATIONS.DEPRECATED, 'true')) {
    tooltips.push(t('generic.deprecated'));
  }

  const errorMsg = plugin.installedError || (plugin.helmError ? t('plugins.helmError') : null);

  if (errorMsg) {
    tooltips.push(errorMsg);
  } else if (plugin.incompatibilityMessage) {
    tooltips.push(plugin.incompatibilityMessage);
  }

  if (plugin.installConflictMessage) {
    tooltips.push(plugin.installConflictMessage);
  }

  if (tooltips.length) {
    statuses.push({
      icon: 'icon-alert-alt', color: 'error', tooltip: { text: tooltips.join('<br/>') }
    });
  }

  if (plugin.upgrade) {
    statuses.push({
      icon: 'icon-upgrade-alt', color: 'info', tooltip: { text: t('plugins.upgradeableTo', { version: plugin.upgrade }) }
    });
  }

  if (plugin.installed && !plugin.builtin && !plugin.installing) {
    statuses.push({
      icon: 'icon-confirmation-alt', color: 'success', tooltip: { text: `${ t('generic.installed') } (${ plugin.displayVersionLabel })` }
    });
  }

  return statuses;
}
