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

export interface FleetDashboardCluster {
  id: string;
  nameDisplay: string;
  metadata: { name: string, namespace: string };
  isNotReporting: boolean;
  detailLocation: RouteLocationRaw;
  status?: { agent?: { lastSeen?: string } };
}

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
  /** The query picking it gives the page: the rest of the query with this workspace and these states, or, when pressed, without them */
  query: string;
  /** The query already picks this workspace and these states */
  pressed: boolean;
}

export interface FleetDashboardCount {
  count: number;
  total: number;
  to: RouteLocationRaw | null;
  /** The clusters it counts, by id */
  clusterIds?: string[];
}

/** A cluster that has stopped reporting while app bundles wait on it */
export interface FleetDashboardNotice {
  clusterId: string;
  clusterName: string;
  to: RouteLocationRaw;
  appBundles: number;
  /** When its agent last reported */
  lastSeen: string;
}

export interface FleetDashboardWorkspace {
  id: string;
  label: string;
  total: number;
  /** Its app bundles that the query lets through; `total` counts them all */
  appBundles: FleetDashboardAppBundle[];
  needsAttention: boolean;
  badges: FleetDashboardBadge[];
  /** The clusters the app bundles that need attention are not ready on; when none do, the clusters they are on */
  clusters: FleetDashboardCount;
  clusterGroups: FleetDashboardCount;
  /** The names of the clusters a cluster filter matches, or null without one */
  onClusters: string[] | null;
  buckets: FleetDashboardBucket[];
  notices: FleetDashboardNotice[];
}
