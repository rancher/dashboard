import { CYPRESS_SAFE_RESOURCE_REVISION } from '@/cypress/e2e/blueprints/blueprint.utils';

export const ROLE_LABELS = {
  CONTROL_PLANE: 'node-role.kubernetes.io/control-plane',
  ETCD:          'node-role.kubernetes.io/etcd',
  WORKER:        'node-role.kubernetes.io/worker',
};

function node(name: string, labels: Record<string, string>, ip: string) {
  return {
    id:    name,
    type:  'node',
    links: {
      self:   `https://localhost:8005/v1/nodes/${ name }`,
      update: `https://localhost:8005/v1/nodes/${ name }`,
      view:   `https://localhost:8005/api/v1/nodes/${ name }`
    },
    apiVersion: 'v1',
    kind:       'Node',
    metadata:   {
      annotations:       {},
      creationTimestamp: '2026-12-01T10:00:00Z',
      labels:            { 'kubernetes.io/hostname': name, ...labels },
      name,
      resourceVersion:   '1000',
      state:             {
        error: false, message: '', name: 'active', transitioning: false
      },
      uid: `00000000-0000-0000-0000-${ name.padStart(12, '0').slice(-12) }`
    },
    spec:   {},
    status: {
      addresses:   [{ type: 'InternalIP', address: ip }],
      allocatable: {
        cpu: '4', memory: '8Gi', pods: '110'
      },
      capacity: {
        cpu: '4', memory: '8Gi', pods: '110'
      },
      conditions: [{ type: 'Ready', status: 'True' }],
      nodeInfo:   { kubeletVersion: 'v1.35.1+k3s1', operatingSystem: 'linux' }
    }
  };
}

export type StubNode = ReturnType<typeof node>;

/**
 * One of each kind of node the role columns tell apart, in name order
 */
export const NODES_WITH_ROLES = {
  controlPlaneEtcd: node('e2e-node-cp-etcd', { [ROLE_LABELS.CONTROL_PLANE]: 'true', [ROLE_LABELS.ETCD]: 'true' }, '10.0.0.1'),
  // No role labels, so a worker
  unlabelled:       node('e2e-node-unlabelled', {}, '10.0.0.2'),
  worker:           node('e2e-node-worker', { [ROLE_LABELS.WORKER]: 'true' }, '10.0.0.3'),
};

/**
 * A cluster whose nodes have no etcd or worker label, e.g. kubeadm or a hosted cluster
 */
export const NODES_WITHOUT_ETCD_OR_WORKER = {
  controlPlane: node('e2e-node-cp', { [ROLE_LABELS.CONTROL_PLANE]: '' }, '10.0.0.1'),
  unlabelled:   NODES_WITH_ROLES.unlabelled,
};

/**
 * The value a steve field path points at on a node, or undefined when it isn't there
 */
function fieldValue(n: StubNode, path: string): string | undefined {
  const label = path.match(/^metadata\.labels\[(.+)\]$/);

  if (label) {
    return n.metadata.labels[label[1] as keyof typeof n.metadata.labels];
  }

  if (path === 'metadata.name') {
    return n.metadata.name;
  }

  throw new Error(`nodes stub: unsupported field ${ path }`);
}

/**
 * One `filter` param's terms are OR'd: `<path>` exists, `!<path>` doesn't, `<path>=<value>` equals
 */
function matchesFilter(n: StubNode, filter: string) {
  return filter.split(',').some((term) => {
    const equals = term.match(/^([^=!]+)=(.*)$/);

    if (equals) {
      return fieldValue(n, equals[1]) === equals[2];
    }

    if (term.startsWith('!')) {
      return fieldValue(n, term.slice(1)) === undefined;
    }

    return fieldValue(n, term) !== undefined;
  });
}

/**
 * Like steve, a missing value sorts last ascending and first descending
 */
function compare(a: StubNode, b: StubNode, sort: string[]) {
  for (const entry of sort) {
    const desc = entry.startsWith('-');
    const path = desc ? entry.slice(1) : entry;
    const [x, y] = [fieldValue(a, path), fieldValue(b, path)];

    if (x === y) {
      continue;
    }

    const order = x === undefined ? 1 : y === undefined ? -1 : x.localeCompare(y);

    return desc ? -order : order;
  }

  return 0;
}

/**
 * Answers a steve `/v1/nodes` list request from `nodes`: its `filter` params (AND'd), `sort` and `pagesize`. Anything else it
 * can't answer fails the request, so a stub never stands in for a query it doesn't understand
 */
export function nodesListResponse(nodes: StubNode[], url: string) {
  const params = new URL(url).searchParams;
  const sort = (params.get('sort') || '').split(',').filter(Boolean);
  const pageSize = Number(params.get('pagesize') || nodes.length);
  const matching = params.getAll('filter').reduce((rows, filter) => rows.filter((n) => matchesFilter(n, filter)), nodes);
  const sorted = [...matching].sort((a, b) => compare(a, b, sort));

  return {
    type:         'collection',
    links:        { self: 'https://localhost:8005/v1/nodes' },
    actions:      {},
    resourceType: 'node',
    revision:     CYPRESS_SAFE_RESOURCE_REVISION,
    count:        sorted.length,
    data:         sorted.slice(0, pageSize)
  };
}
