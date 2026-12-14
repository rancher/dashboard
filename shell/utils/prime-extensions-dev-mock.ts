/**
 * ============================================================================================
 * DEV-ONLY MOCK - design-pipeline rancher/ux#589 (Prime extensions discoverability) prototype.
 * DO NOT SHIP. Remove this file and every `devMock…` call before opening a real PR.
 * ============================================================================================
 *
 * The local backend is Rancher Community without the Prime extensions repository, so the states
 * the design needs (Prime, repository added / not added / downloading / failed, environment
 * signals, installed extensions) are simulated here. Only active in a dev build (`yarn dev`).
 *
 * Turn it on with a query parameter on any page, it is then kept in localStorage:
 *   ?dp589=repo:none;env:aws,harvester;installed:observability
 *   ?dp589=off                      - turn the mock off again
 *
 * Keys (all optional):
 *   repo:      none | downloading | failed | ready      (default none)
 *   env:       comma list of environment signals, see PrimeSignal in shell/config/prime-extensions.ts
 *   installed: comma list of Prime extension chart names to treat as installed
 *   welcome:   open - open the welcome modal on load (it is never marked as read while mocking)
 *   notify:    on - post the Prime extensions announcement to the Notification Center again
 */

export type DevMockRepoState = 'none' | 'downloading' | 'failed' | 'ready';

export interface DevMock {
  repo: DevMockRepoState;
  env: string[];
  installed: string[];
  welcome?: string;
  notify?: string;
}

const STORAGE_KEY = 'dp589-mock';
const PARAM = 'dp589';

function isDev(): boolean {
  return !!process.env.dev;
}

function parse(raw: string): DevMock {
  const mock: DevMock = {
    repo: 'none', env: [], installed: []
  };

  raw.split(';').map((part) => part.trim()).filter(Boolean).forEach((part) => {
    const [key, value = ''] = part.split(':');
    const list = value.split(',').map((v) => v.trim()).filter(Boolean);

    switch (key) {
    case 'repo':
      mock.repo = (value as DevMockRepoState) || 'none';
      break;
    case 'env':
      mock.env = list;
      break;
    case 'installed':
      mock.installed = list;
      break;
    case 'welcome':
      mock.welcome = value;
      break;
    case 'notify':
      mock.notify = value;
      break;
    }
  });

  return mock;
}

let cached: DevMock | null | undefined;

/**
 * The active mock, or null when the mock is off (always null outside a dev build)
 */
export function devMock(): DevMock | null {
  if (!isDev() || typeof window === 'undefined') {
    return null;
  }

  if (cached !== undefined) {
    return cached;
  }

  const fromUrl = new URLSearchParams(window.location.search).get(PARAM);

  if (fromUrl === 'off') {
    window.localStorage.removeItem(STORAGE_KEY);
  } else if (fromUrl !== null) {
    window.localStorage.setItem(STORAGE_KEY, fromUrl);
  }

  const raw = window.localStorage.getItem(STORAGE_KEY);

  cached = raw !== null ? parse(raw) : null;

  return cached;
}

/**
 * Pretend the installation is Rancher Prime
 */
export function devMockPrime(): boolean {
  return !!devMock();
}
