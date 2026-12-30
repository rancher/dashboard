/**
 * The user's Internal API settings, kept in this browser across sessions
 */
export interface ApiUiSettings {
  /** The paths a steve request leaves out (its `exclude` params), unless its url names its own */
  exclude: string[],
}

export const SETTINGS_STORAGE_KEY = 'internal-api-ui';

/** Steve's param for a path to leave out of a resource, or out of each of a list's */
export const EXCLUDE_PARAM = 'exclude';

export const DEFAULT_SETTINGS: ApiUiSettings = { exclude: ['metadata.managedFields'] };

const isPaths = (paths: unknown): paths is string[] => Array.isArray(paths) && paths.every((path) => typeof path === 'string');

/**
 * The stored settings, each one that's missing or isn't valid taken from the defaults
 *
 * @returns the settings
 */
export function readSettings(): ApiUiSettings {
  try {
    const stored = JSON.parse(localStorage.getItem(SETTINGS_STORAGE_KEY) || 'null');

    return { exclude: isPaths(stored?.exclude) ? stored.exclude : [...DEFAULT_SETTINGS.exclude] };
  } catch (e) {
    console.info('internal-api-ui: the stored settings couldn\'t be read, using the defaults', e); // eslint-disable-line no-console

    return { exclude: [...DEFAULT_SETTINGS.exclude] };
  }
}

/**
 * Stores settings, kept with the ones already stored
 *
 * @param changes the settings to change
 */
export function writeSettings(changes: Partial<ApiUiSettings>) {
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify({ ...readSettings(), ...changes }));
  } catch (e) {
    console.info('internal-api-ui: the settings couldn\'t be stored', e); // eslint-disable-line no-console
  }
}
