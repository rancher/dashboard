/**
 * Built-in content of the Prime cards in the welcome modal.
 * Dynamic content can replace it after the release, see shell/utils/dynamic-content/first-run.ts
 */

/**
 * Products listed in the Rancher Prime promotion, shown to Community installations
 */
export const PRIME_PRODUCTS = [
  'releaseWelcome.prime.products.manager',
  'releaseWelcome.prime.products.distributions',
  'releaseWelcome.prime.products.fleet',
  'releaseWelcome.prime.products.security',
  'releaseWelcome.prime.products.storage',
  'releaseWelcome.prime.products.virtualization',
  'releaseWelcome.prime.products.observability',
  'releaseWelcome.prime.products.appCollection',
];

/**
 * Benefits unlocked by registering a Prime installation
 */
export const PRIME_BENEFITS = [
  'releaseWelcome.registration.benefits.support',
  'releaseWelcome.registration.benefits.appCollection',
  'releaseWelcome.registration.benefits.images',
  'releaseWelcome.registration.benefits.academy',
];

export const PRIME_URL = 'https://www.suse.com/products/rancher/';

export const SCC_URL = 'https://scc.suse.com/';

export const SUPPORT_HANDBOOK_URL = 'https://www.suse.com/support/handbook/';

/**
 * Registration page added by the rancher-prime extension (pkg/rancher-prime/config/constants.ts)
 */
export const REGISTRATION_ROUTE = { name: 'c-cluster-settings-registration', params: { cluster: 'local' } };
