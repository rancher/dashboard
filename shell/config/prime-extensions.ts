/**
 * The Rancher Prime extensions collection (rancher/ui-plugin-charts, every chart `catalog.cattle.io/prime-only`).
 *
 * Built in, like the welcome modal's content (shell/config/release-welcome.ts), so the collection and its value
 * copy can be shown before the Prime repository is added (or while it downloads). Dynamic content can replace the
 * list and the copy after a release. Once the repository is indexed, its charts should win over this list (versions,
 * icons, details): NOT implemented in the prototype (rancher/ux#589 QA F4, decision pending).
 *
 * Value copy: i18n `primeExtensions.items.<name>.{label,gives,needs,description}` (a proposal, see rancher/ux#589).
 */

/**
 * Something in the user's environment that makes an extension relevant, shown as the reason it is "Recommended".
 * Each is cheap to detect from data the UI already has, or from the dynamic-content usage data (`knownInstalled`).
 */
export type PrimeSignal =
  | 'any' // useful on any installation
  | 'aws' // Amazon EKS clusters, or the Amazon EC2 node driver in use
  | 'alibaba' // Alibaba Cloud ACK clusters
  | 'harvester' // Harvester clusters imported, or Virtualization Management in use
  | 'edge' // the Elemental operator installed, or machine inventories found
  | 'neuvector' // NeuVector (SUSE Security) installed on a cluster
  | 'kubewarden' // Kubewarden installed on a cluster
  | 'observability' // the SUSE Observability agent installed on a cluster
  | 'tenancy' // many projects or namespaces shared between teams
  | 'language'; // the browser's language isn't English

export interface PrimeExtension {
  /**
   * Chart name in rancher/ui-plugin-charts
   */
  name: string;
  /**
   * Lowest Rancher version the latest chart supports
   */
  minRancher: string;
  experimental?: boolean;
  /**
   * Icon (rancher/icons) until the chart's own icon is known, i.e. before the Prime repository is indexed
   */
  icon: string;
  /**
   * Signals that make it "Recommended" for this environment
   */
  recommendWhen: PrimeSignal[];
}

/**
 * Order is the catalogue's; the UI sorts recommended ones first
 */
export const PRIME_EXTENSIONS: PrimeExtension[] = [
  {
    name: 'rancher-ai-ui', icon: 'ai', minRancher: '2.13', recommendWhen: ['any']
  },
  {
    name: 'observability', icon: 'monitoring', minRancher: '2.10', recommendWhen: ['observability']
  },
  {
    name: 'neuvector-ui-ext', icon: 'extension', minRancher: '2.10', recommendWhen: ['neuvector']
  },
  {
    name: 'vulnerability-scanner', icon: 'extension', minRancher: '2.11', recommendWhen: ['neuvector']
  },
  {
    name: 'runtime-enforcer', icon: 'extension', minRancher: '2.11', recommendWhen: ['neuvector']
  },
  {
    name: 'kubewarden', icon: 'extension', minRancher: '2.11', recommendWhen: ['kubewarden']
  },
  {
    name: 'harvester', icon: 'harvester', minRancher: '2.15', recommendWhen: ['harvester']
  },
  {
    name: 'elemental', icon: 'elemental', minRancher: '2.10', recommendWhen: ['edge']
  },
  {
    name: 'virtual-clusters', icon: 'extension', minRancher: '2.13', recommendWhen: ['tenancy']
  },
  {
    name: 'capa', icon: 'extension', minRancher: '2.15', experimental: true, recommendWhen: ['aws']
  },
  {
    name: 'ali', icon: 'extension', minRancher: '2.14', recommendWhen: ['alibaba']
  },
  {
    name: 'supportability-review-app', icon: 'extension', minRancher: '2.10', recommendWhen: ['any']
  },
  {
    name: 'locales', icon: 'extension', minRancher: '2.10', experimental: true, recommendWhen: ['language']
  },
];

export const PRIME_EXTENSIONS_DOCS_URL = 'https://extensions.rancher.io/extensions/next/catalog';
