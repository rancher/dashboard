import { DESCRIPTION, NODE_ROLES, UI_PROJECT_SECRET_COPY } from '@shell/config/labels-annotations';
import { PaginationFilterField, PaginationParamFilter } from '@shell/types/store/pagination.types';
import {
  STATE, NAME as NAME_COL, NAMESPACE as NAMESPACE_COL, AGE, OBJECT,
  EVENT_LAST_SEEN_TIME,
  EVENT_TYPE,
  SECRET_ORIGIN,
  EVENT_FIRST_SEEN_TIME,
  WORKLOAD_HEALTH_SCALE,
  MGMT_CLUSTER_PROVIDER,
  MGMT_CLUSTER_KUBE_VERSION,
  MGMT_CLUSTER_CPU,
  MGMT_CLUSTER_MACHINES,
  DESCRIPTION_ANNOTATION_COL,
  MGMT_CLUSTER_MEMORY,
  MGMT_CLUSTER_PODS,
  AUTOSCALER_ENABLED,
  NODE_CONTROL_PLANE,
  NODE_ETCD,
  NODE_WORKER
} from '@shell/config/table-headers';

// This file contains table headers
// These table headers are used for server side pagination
// They MUST contain sort and search values that are paths to raw properties (not computed properties in models)
// They SHOULD avoid formatters that change the value from the same used by sort and search (user will see an order that doesn't match what they see)

export const STEVE_NAME_COL = {
  ...NAME_COL,
  defaultSort: true,
  value:       'metadata.name',
  sort:        ['metadata.name'],
  search:      'metadata.name',
};

export const STEVE_ID_COL = {
  name:     'steve-id',
  labelKey: 'tableHeaders.id',
  value:    'id',
  sort:     ['id'],
  search:   'id',
};

export const STEVE_STATE_COL = {
  ...STATE,
  // Note, we're show the 'state' as per model, not the 'metadata.state.name' that's available in the model to remotely sort/filter
  // Need to investigate whether we should 'dumb down' the state we show to the native one (tracked via https://github.com/rancher/dashboard/issues/8527)
  // This means we'll show something different to what we sort and filter on.
  sort:   ['metadata.state.name', 'metadata.name'],
  search: 'metadata.state.name',
};

export const STEVE_AGE_COL = {
  ...AGE,
  value:  'metadata.creationTimestamp',
  sort:   'metadata.creationTimestamp',
  search: false,
};

export const STEVE_NAMESPACE_COL = {
  ...NAMESPACE_COL,
  value:  'metadata.namespace',
  sort:   'metadata.namespace',
  search: 'metadata.namespace',
};

export const STEVE_EVENT_OBJECT = {
  ...OBJECT,
  sort:   'involvedObject.kind',
  search: 'involvedObject.kind',
};

export const STEVE_EVENT_FIRST_SEEN = {
  ...EVENT_FIRST_SEEN_TIME,

  value: 'metadata.fields.7',
  sort:  'metadata.fields.7:desc',
};

export const STEVE_EVENT_LAST_SEEN = {
  ...EVENT_LAST_SEEN_TIME,
  value: 'metadata.fields.0',
  sort:  'metadata.fields.0:desc',
};

export const STEVE_EVENT_TYPE = {
  ...EVENT_TYPE,
  value: '_type',
  sort:  '_type',
};

export const STEVE_LIST_GROUPS = [{
  tooltipKey: 'resourceTable.groupBy.none',
  icon:       'icon-list-flat',
  value:      'none',
}, {
  icon:          'icon-folder',
  value:         'metadata.namespace',
  field:         'metadata.namespace', // Default groupByLabel field in models is NS based
  hideColumn:    NAMESPACE_COL.name,
  tooltipKey:    'resourceTable.groupBy.namespace',
  groupLabelKey: 'groupByLabel',
}];

export const STEVE_SECRET_ORIGIN = {
  ...SECRET_ORIGIN,
  // We would like to sort on
  // 1. if this is a project scoped secret copy
  // 2. if this is a project scoped secret on it's clusters mgmt id
  //   - field not shown in response but allowed to sort/filter via vai
  // 3. if this is a project scoped secret on it's project's human name
  //   - field not shown in response but allowed to sort/filter via vai
  sort: [
    `metadata.annotations[${ UI_PROJECT_SECRET_COPY }]:desc`,
    `spec.clusterName:desc`,
    `spec.displayName`,
  ],
};

export const STEVE_WORKLOAD_HEALTH_SCALE = {
  ...WORKLOAD_HEALTH_SCALE,
  sort:   false,
  search: false,
};

export const STEVE_MGMT_CLUSTER_PROVIDER = { ...MGMT_CLUSTER_PROVIDER };

export const STEVE_MGMT_CLUSTER_KUBE_VERSION = {
  ...MGMT_CLUSTER_KUBE_VERSION,
  sort:   'status.info.kubernetesVersion',
  search: 'status.info.kubernetesVersion',
};

export const STEVE_MGMT_CLUSTER_CPU = { ...MGMT_CLUSTER_CPU };

export const STEVE_MGMT_CLUSTER_MACHINES = { ...MGMT_CLUSTER_MACHINES, sort: 'status.info.nodeCount' };

export const STEVE_DESCRIPTION_ANNOTATION_COL = {
  ...DESCRIPTION_ANNOTATION_COL,
  sort:   `metadata.annotations[${ DESCRIPTION }]`,
  search: `metadata.annotations[${ DESCRIPTION }]`,
};

export const STEVE_MGMT_CLUSTER_MEMORY = { ...MGMT_CLUSTER_MEMORY };

export const STEVE_MGMT_CLUSTER_PODS = { ...MGMT_CLUSTER_PODS };

export const STEVE_AUTOSCALER_ENABLED = {
  ...AUTOSCALER_ENABLED,
  sort:   false,
  search: false,
};

export const STEVE_MGMT_STATE_COL = {
  ...STEVE_STATE_COL,
  sort: ['metadata.state.name', 'spec.displayName']
};

// A node's roles come from its role labels, each counting whatever its value, as in the sort
const roleLabel = (role, exists = true) => new PaginationFilterField({
  field: `metadata.labels[${ role }]`, exists, notExists: !exists
});
const anyOf = (...fields) => new PaginationParamFilter({ fields });
const roleFilter = (byValue) => ({ values: ['true', 'false'], filters: (value) => byValue[value] });

// Steve sorts a missing label last ascending and first descending. Worker also covers nodes without a control plane or etcd
// label, so those labels sort the other way to put such nodes next to the labelled workers
const NODE_WORKER_SORT = [
  `metadata.labels[${ NODE_ROLES.WORKER }]`,
  `metadata.labels[${ NODE_ROLES.CONTROL_PLANE }]:desc`,
  `metadata.labels[${ NODE_ROLES.ETCD }]:desc`,
];

export const STEVE_NODE_CONTROL_PLANE = {
  ...NODE_CONTROL_PLANE,
  sort:             [`metadata.labels[${ NODE_ROLES.CONTROL_PLANE }]`],
  tableViewsFilter: roleFilter({
    true:  [anyOf(roleLabel(NODE_ROLES.CONTROL_PLANE))],
    false: [anyOf(roleLabel(NODE_ROLES.CONTROL_PLANE, false))],
  }),
};

export const STEVE_NODE_ETCD = {
  ...NODE_ETCD,
  sort:             [`metadata.labels[${ NODE_ROLES.ETCD }]`],
  tableViewsFilter: roleFilter({
    true:  [anyOf(roleLabel(NODE_ROLES.ETCD))],
    false: [anyOf(roleLabel(NODE_ROLES.ETCD, false))],
  }),
};

export const STEVE_NODE_WORKER = {
  ...NODE_WORKER,
  sort:             NODE_WORKER_SORT,
  // Every path decides whether a node is a worker, so all of them order the groups
  groupSortFields:  NODE_WORKER_SORT,
  // The worker label, or none of the others
  tableViewsFilter: roleFilter({
    true: [
      anyOf(roleLabel(NODE_ROLES.WORKER), roleLabel(NODE_ROLES.CONTROL_PLANE, false)),
      anyOf(roleLabel(NODE_ROLES.WORKER), roleLabel(NODE_ROLES.ETCD, false)),
    ],
    false: [
      anyOf(roleLabel(NODE_ROLES.WORKER, false)),
      anyOf(roleLabel(NODE_ROLES.CONTROL_PLANE), roleLabel(NODE_ROLES.ETCD)),
    ],
  }),
};
