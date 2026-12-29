import { Translation } from '@shell/types/t';
import { ExtensionItem } from './extension-list';

/** Why an extension cannot be installed, and which other extensions are in the way. */
export interface InstallConflict {
  /**
   * `bundle` - this card is a bundle and some of its members are already installed on
   * their own. `member` - this card is a single extension an installed bundle provides.
   */
  type: 'bundle' | 'member';
  /** Chart names of whatever is blocking it. */
  names: string[];
}

/** What is already on the cluster, which is what a conflict is judged against. */
export interface InstalledExtensions {
  /** Every name occupied in the backend index, however it got there. */
  installedExtensionNames: Set<string>;
  /** Installed member name -> the bundle that owns it. */
  bundleMembership: Record<string, string>;
}

/**
 * Why this extension cannot be installed or upgraded right now, or null.
 *
 * An extension can only exist once on a cluster: the backend index is keyed by plugin
 * name, and the loader resolves `window[<name>-<version>]`. So a bundle and a standalone
 * copy of one of its members cannot both be installed - Helm would reject the second with
 * an ownership error on the shared UIPlugin. Catch it here instead, while it can still be
 * explained.
 *
 * Bundles are checked whether installed or not: a later bundle version can add a member
 * the admin already runs standalone, and that upgrade fails the same way.
 */
export function installConflict(plugin: ExtensionItem, installed: InstalledExtensions): InstallConflict | null {
  if (plugin.builtin) {
    return null;
  }

  // A bundle, installed or not, against the members it would bring in. Members this same
  // bundle already owns are not a conflict - that is just the bundle being installed, or a
  // second catalog copy of a bundle that is already installed.
  if (plugin.bundleMemberNames?.length) {
    const conflicting = plugin.bundleMemberNames.filter((name) => {
      return installed.installedExtensionNames.has(name) && installed.bundleMembership[name] !== plugin.name;
    });

    return conflicting.length ? { type: 'bundle', names: conflicting } : null;
  }

  if (plugin.installed) {
    return null;
  }

  // Installing an extension an installed bundle already provides
  const owningBundle = installed.bundleMembership[plugin.name];

  return owningBundle ? { type: 'member', names: [owningBundle] } : null;
}

/**
 * The conflict spelled out for an admin, naming the other cards they have to deal with
 * rather than the chart ids behind them.
 *
 * Whatever a conflict names is installed, and installed things always have a card, so
 * falling back to the chart name only guards against the list changing under us.
 */
export function installConflictMessage(conflict: InstallConflict | null, all: ExtensionItem[], t: Translation): string {
  if (!conflict) {
    return '';
  }

  const names = conflict.names
    .map((name) => all.find((c) => c.name === name)?.label || name)
    .join(', ');

  return conflict.type === 'bundle' ? t('plugins.conflict.bundleBlocked', { names }, true) : t('plugins.conflict.memberBlocked', { name: names }, true);
}
