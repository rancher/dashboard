import type { RouteLocationRaw } from 'vue-router';
import type { StateColor } from '@shell/utils/style';

/** The colours an app bundle's state comes in, worst first */
export type FleetDashboardColor = Exclude<StateColor, 'disabled'>;

export const FLEET_DASHBOARD_COLORS: FleetDashboardColor[] = ['error', 'warning', 'info', 'success'];

export const FLEET_DASHBOARD_LAYOUT = {
  CARDS: 'cards',
  LIST:  'list',
} as const;

export type FleetDashboardLayout = typeof FLEET_DASHBOARD_LAYOUT[keyof typeof FLEET_DASHBOARD_LAYOUT];

/** Group By, besides none */
export const FLEET_DASHBOARD_GROUP = {
  ATTENTION: 'attention',
  STATE:     'state',
  CLUSTER:   'cluster',
} as const;

/** What the page reads of a GitRepo or HelmOp model */
export interface FleetDashboardAppBundle {
  id: string;
  type: string;
  kind: string;
  nameDisplay: string;
  namespace: string;
  metadata: { name: string, namespace: string, labels?: Record<string, string> };
  state: string;
  stateDisplay: string;
  stateBackground: string;
  stateSort: string;
  stateDescription: string;
  dashboardColor: FleetDashboardColor;
  dashboardIcon: string;
  needsAttention: boolean;
  targetClusterIds: string[];
  notReadyClusterIds: string[];
  lastUpdateTime?: string;
  isSuseAppCollectionFromUI?: boolean;
  source: { value: string, display: string, showLink: boolean };
  status?: {
    resourceCounts?: Record<string, number> | null,
    readyClusters?: number,
    desiredReadyClusters?: number,
  };
  detailLocation: RouteLocationRaw;
  goToEdit: () => void;
}

/** What the page reads of a Fleet cluster model */
export interface FleetDashboardCluster {
  id: string;
  nameDisplay: string;
  metadata: { name: string, namespace: string };
  isNotReporting: boolean;
  detailLocation: RouteLocationRaw;
}

/** What the page reads of a Fleet cluster group model */
export interface FleetDashboardClusterGroup {
  id: string;
  metadata: { name: string, namespace: string };
  status?: { clusterCount?: number, nonReadyClusterCount?: number, nonReadyClusters?: string[] };
}

export interface FleetDashboardBucket {
  id: string;
  /** None when the page isn't grouped: the app bundles then sit straight under the workspace */
  label: string | null;
  color?: FleetDashboardColor;
  appBundles: FleetDashboardAppBundle[];
  openByDefault: boolean;
}

export interface FleetDashboardBadge {
  color: FleetDashboardColor;
  count: number;
  /** The page's query that shows them: this workspace and their states */
  query: string;
}

export interface FleetDashboardCount {
  count: number;
  total: number;
  to: RouteLocationRaw | null;
}

/** A cluster that has stopped reporting while app bundles wait on it */
export interface FleetDashboardNotice {
  clusterId: string;
  clusterName: string;
  to: RouteLocationRaw;
  appBundles: number;
}

export interface FleetDashboardWorkspace {
  id: string;
  label: string;
  /** Its app bundles, before the query */
  total: number;
  /** Its app bundles the query lets through */
  appBundles: FleetDashboardAppBundle[];
  needsAttention: boolean;
  badges: FleetDashboardBadge[];
  /** The clusters the app bundles that need attention are not ready on; when none do, the clusters they are on */
  clusters: FleetDashboardCount;
  clusterGroups: FleetDashboardCount;
  buckets: FleetDashboardBucket[];
  notices: FleetDashboardNotice[];
}
