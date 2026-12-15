/**
 * State that Rancher fills in as it starts and that every copy of the shell has to agree on.
 *
 * An extension bundles its own copy of each `@shell` module it imports, so a module-level variable
 * in the extension's copy is never the one Rancher writes to. State kept here lives on `globalThis`
 * instead: Rancher sets it once and the copy an extension bundles reads the same values, in the
 * same spirit as the shell sharing its vue-router and CodeMirror (see `core/plugins-loader.js`).
 *
 * On a Rancher from before this existed nothing is ever written, so each copy falls back to the
 * defaults it was built with, which is how it behaved before.
 */

/**
 * Version data from the backend `/rancherversion` API.
 *
 * The fields are required because `@shell/config/version` always falls back to a default that has
 * all three, which is the shape callers have always been given
 */
export interface VersionData {
  Version: string;
  RancherPrime: string;
  GitCommit: string;
}

/** The state shared between Rancher and the copies of the shell that extensions bundle */
export interface SharedState {
  /** Private label mode - see `@shell/config/private-label` */
  mode: number;
  /** Private label vendor, from the `ui-pl` setting - see `@shell/config/private-label` */
  vendor: string;
  /** Private label product - see `@shell/config/private-label` */
  product: string;
  /** Private label brand, from the `ui-brand` setting - see `@shell/config/private-label` */
  brand: string | null;
  /** Version data from `/rancherversion` - see `@shell/config/version` */
  versionData: VersionData;
  /** Kubernetes version data from `/version` - see `@shell/config/version` */
  kubeVersionData: { [key: string]: string };
}

/** `globalThis`, with the slot the shared state is kept in */
interface SharedStateHost {
  __rancherSharedState?: Partial<SharedState>;
}

// `declare global` would be the natural way to type the slot, but `scripts/typegen.sh` wraps each
// module in `declare module` when it builds the published types, and a global augmentation nested
// in one of those isn't valid TypeScript
const host = globalThis as SharedStateHost;

/**
 * The value shared under `name`, or `defaultValue` when nothing has set it
 *
 * @param name - Slot to read
 * @param defaultValue - Returned when no copy of the shell has set the slot
 * @returns The shared value, or `defaultValue`
 */
export function getSharedState<K extends keyof SharedState>(name: K, defaultValue: SharedState[K]): SharedState[K] {
  const shared = host.__rancherSharedState?.[name];

  return shared === undefined ? defaultValue : shared;
}

/**
 * Share `value` under `name` with every copy of the shell, including the copies extensions bundle
 *
 * @param name - Slot to write
 * @param value - Value every copy should read
 */
export function setSharedState<K extends keyof SharedState>(name: K, value: SharedState[K]): void {
  host.__rancherSharedState = host.__rancherSharedState || {};
  host.__rancherSharedState[name] = value;
}
