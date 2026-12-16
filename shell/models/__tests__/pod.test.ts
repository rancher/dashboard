import Pod from '@shell/models/pod';
import { NODE, WORKLOAD_TYPES } from '@shell/config/types';

const workloadRef = {
  type: WORKLOAD_TYPES.REPLICA_SET, name: 'frontend-57b8b59b77', namespace: 'default'
};

const createPod = (data: any = {}, { schema = { id: WORKLOAD_TYPES.REPLICA_SET } as any } = {}): any => {
  return new Pod({
    metadata: { name: 'frontend-57b8b59b77-abcde', namespace: 'default' },
    ...data,
  }, {
    getters:     { schemaFor: jest.fn(() => schema) },
    dispatch:    jest.fn(),
    rootGetters: {
      'i18n/t':            (key: string) => key,
      'type-map/labelFor': jest.fn(() => 'ReplicaSet'),
    },
  });
};

const stubBaseGlance = (pod: any) => {
  Object.defineProperty(pod, '_glance', {
    get: () => [
      { name: 'state' },
      { name: 'type' },
      { name: 'namespace' },
      { name: 'age' },
    ]
  });
};

const runningStatus = (ready: boolean) => ({
  name: 'app', ready, restartCount: 0, state: { running: {} }
});

describe('class Pod', () => {
  describe('containerReadiness', () => {
    it.each([
      ['no containers or statuses', {}, {}, { ready: 0, total: 0 }],
      ['all containers ready', { containers: [{ name: 'a' }, { name: 'b' }] }, { containerStatuses: [runningStatus(true), runningStatus(true)] }, { ready: 2, total: 2 }],
      ['one container not ready', { containers: [{ name: 'a' }, { name: 'b' }] }, { containerStatuses: [runningStatus(true), runningStatus(false)] }, { ready: 1, total: 2 }],
      ['statuses not reported yet', { containers: [{ name: 'a' }] }, {}, { ready: 0, total: 1 }],
      [
        'a ready container that is not running',
        { containers: [{ name: 'a' }] },
        {
          containerStatuses: [{
            name: 'a', ready: true, state: { terminated: {} }
          }]
        },
        { ready: 0, total: 1 }
      ],
    ])('should count %p', (_, spec, status, expected) => {
      const pod = createPod({ spec, status });

      expect(pod.containerReadiness).toStrictEqual(expected);
    });

    it('should count a started and ready sidecar init container', () => {
      const pod = createPod({
        spec: {
          containers:     [{ name: 'app' }],
          initContainers: [{ name: 'setup' }, { name: 'proxy', restartPolicy: 'Always' }],
        },
        status: {
          containerStatuses:     [runningStatus(true)],
          initContainerStatuses: [
            {
              name: 'setup', ready: true, started: true, state: { terminated: { exitCode: 0 } }
            },
            {
              name: 'proxy', ready: true, started: true, state: { running: {} }
            },
          ],
        },
      });

      expect(pod.containerReadiness).toStrictEqual({ ready: 2, total: 2 });
    });

    it('should not count the app containers while a regular init container is running', () => {
      const pod = createPod({
        spec: {
          containers:     [{ name: 'app' }],
          initContainers: [{ name: 'setup' }],
        },
        status: {
          containerStatuses:     [runningStatus(true)],
          initContainerStatuses: [{
            name: 'setup', ready: false, state: { running: {} }
          }]
        },
      });

      expect(pod.containerReadiness).toStrictEqual({ ready: 0, total: 1 });
    });

    it('should count a sidecar that has not started as not ready', () => {
      const pod = createPod({
        spec: {
          containers:     [{ name: 'app' }],
          initContainers: [{ name: 'proxy', restartPolicy: 'Always' }],
        },
        status: {
          initContainerStatuses: [{
            name: 'proxy', ready: false, started: false, state: { waiting: {} }
          }]
        },
      });

      expect(pod.containerReadiness).toStrictEqual({ ready: 0, total: 2 });
    });
  });

  describe('totalRestartCount', () => {
    it('should add up the app container and sidecar restarts once the pod has initialised', () => {
      const pod = createPod({
        spec: {
          containers:     [{ name: 'app' }, { name: 'worker' }],
          initContainers: [{ name: 'setup' }, { name: 'proxy', restartPolicy: 'Always' }],
        },
        status: {
          containerStatuses:     [{ name: 'app', restartCount: 2 }, { name: 'worker', restartCount: 3 }],
          initContainerStatuses: [
            {
              name: 'setup', restartCount: 5, state: { terminated: { exitCode: 0 } }
            },
            {
              name: 'proxy', restartCount: 1, started: true, state: { running: {} }
            },
          ],
        }
      });

      expect(pod.totalRestartCount).toStrictEqual(6);
    });

    it('should only add up the init container restarts while the pod is initialising', () => {
      const pod = createPod({
        spec: {
          containers:     [{ name: 'app' }],
          initContainers: [{ name: 'setup' }],
        },
        status: {
          containerStatuses:     [{ name: 'app', restartCount: 2 }],
          initContainerStatuses: [{
            name: 'setup', restartCount: 4, state: { waiting: { reason: 'CrashLoopBackOff' } }
          }],
        }
      });

      expect(pod.totalRestartCount).toStrictEqual(4);
    });

    it('should add up the app container restarts when the pod reports it has initialised', () => {
      const pod = createPod({
        spec: {
          containers:     [{ name: 'app' }],
          initContainers: [{ name: 'setup' }],
        },
        status: {
          conditions:            [{ type: 'Initialized', status: 'True' }],
          containerStatuses:     [{ name: 'app', restartCount: 2 }],
          initContainerStatuses: [{
            name: 'setup', restartCount: 4, state: { waiting: {} }
          }],
        }
      });

      expect(pod.totalRestartCount).toStrictEqual(2);
    });

    it('should be 0 when no container statuses are reported', () => {
      const pod = createPod({ status: {} });

      expect(pod.totalRestartCount).toStrictEqual(0);
    });
  });

  describe('restartsCountSort', () => {
    it.each([
      ['a restarted pod', '12 (3h38m ago)', 12],
      ['a pod that has not restarted', '0', 0],
      ['no restarts field', undefined, 0],
    ])('should be a number for %s', (_, restarts, expected) => {
      const pod = createPod({ metadata: { fields: ['name', '1/1', 'Running', restarts] } });

      expect(pod.restartsCountSort).toStrictEqual(expected);
    });

    it('should sort 2 before 12', () => {
      const twelve = createPod({ metadata: { fields: ['a', '1/1', 'Running', '12 (5m ago)'] } });
      const two = createPod({ metadata: { fields: ['b', '1/1', 'Running', '2 (5m ago)'] } });

      expect(two.restartsCountSort).toBeLessThan(twelve.restartsCountSort);
    });
  });

  describe('restartsLastSort', () => {
    it.each([
      ['seconds', '4 (45s ago)', 45 * 1000],
      ['hours and minutes', '4 (3h38m ago)', ((3 * 60) + 38) * 60 * 1000],
      ['days and hours', '4 (2d5h ago)', ((2 * 24) + 5) * 60 * 60 * 1000],
    ])('should be how long ago the pod last restarted in ms, given %s', (_, restarts, expected) => {
      const pod = createPod({ metadata: { fields: ['name', '1/1', 'Running', restarts] } });

      expect(pod.restartsLastSort).toStrictEqual(expected);
    });

    it.each([
      ['a pod that has not restarted', '0'],
      ['no restarts field', undefined],
    ])('should sort %s after every restarted pod', (_, restarts) => {
      const pod = createPod({ metadata: { fields: ['name', '1/1', 'Running', restarts] } });

      expect(pod.restartsLastSort).toStrictEqual(Infinity);
    });

    it('should sort a recent restart before an older one', () => {
      const recent = createPod({ metadata: { fields: ['a', '1/1', 'Running', '1 (90s ago)'] } });
      const older = createPod({ metadata: { fields: ['b', '1/1', 'Running', '1 (5m ago)'] } });

      expect(recent.restartsLastSort).toBeLessThan(older.restartsLastSort);
    });
  });

  describe('node row in details', () => {
    const nodeName = 'ip-172-31-13-111';

    const createPodOnNode = (typesWithSchema: string[] = [NODE]): any => new Pod({
      metadata: { name: 'frontend-57b8b59b77-abcde', namespace: 'default' },
      spec:     { nodeName },
      status:   { podIP: '10.42.0.1' },
    }, {
      getters:     { schemaFor: jest.fn((type: string) => (typesWithSchema.includes(type) ? { id: type } : null)) },
      dispatch:    jest.fn(),
      rootGetters: {
        'i18n/t': (key: string) => key, productId: 'explorer', clusterId: 'local'
      },
    });

    const nodeRow = (pod: any) => pod.details.find((detail: any) => detail.label === 'Node');

    it('should keep the LinkName formatter for views of the details that do not use the popover', () => {
      const row = nodeRow(createPodOnNode());

      expect([row.formatter, row.formatterOpts, row.content]).toStrictEqual(['LinkName', { type: NODE, value: nodeName }, nodeName]);
    });

    it('should show a popover of the node in the masthead, with its state like the namespace row', () => {
      const { valueOverride } = nodeRow(createPodOnNode());

      expect(valueOverride.props).toStrictEqual({
        type:           NODE,
        id:             nodeName,
        detailLocation: {
          name:   'c-cluster-product-resource-id',
          params: {
            product: 'explorer', cluster: 'local', resource: NODE, id: nodeName
          }
        }
      });
    });

    it('should show the node with the ResourcePopover component', async() => {
      const { default: ResourcePopover } = await import('@shell/components/Resource/Detail/ResourcePopover/index.vue');
      const { valueOverride } = nodeRow(createPodOnNode());

      expect(await valueOverride.component.__asyncLoader()).toBe(ResourcePopover);
    });

    it('should fall back to the LinkName formatter when the user can not see nodes', () => {
      const pod = createPodOnNode([]);
      const row = nodeRow(pod);

      expect(pod.$getters.schemaFor).toHaveBeenCalledWith(NODE);
      expect([row.valueOverride, row.formatter]).toStrictEqual([undefined, 'LinkName']);
    });

    it('should use the same popover component every time the details are worked out', () => {
      const pod = createPodOnNode();

      expect(nodeRow(pod).valueOverride.component).toBe(nodeRow(pod).valueOverride.component);
    });

    it('should not have a node row when the pod has not been scheduled', () => {
      const pod = createPodOnNode();

      pod.spec = {};

      expect(nodeRow(pod)).toBeUndefined();
    });
  });

  describe('workloadTypeLabel', () => {
    it('should use the label of the owning workload type', () => {
      const pod = createPod();

      jest.spyOn(pod, 'workloadRef', 'get').mockReturnValue(workloadRef);

      expect(pod.workloadTypeLabel).toStrictEqual('ReplicaSet');
      expect(pod.$rootGetters['type-map/labelFor']).toHaveBeenCalledWith({ id: WORKLOAD_TYPES.REPLICA_SET });
    });

    it('should fall back to a generic label when the workload type has no schema', () => {
      const pod = createPod({}, { schema: null });

      jest.spyOn(pod, 'workloadRef', 'get').mockReturnValue(workloadRef);

      expect(pod.workloadTypeLabel).toStrictEqual('component.resource.detail.glance.workload');
    });

    it('should fall back to a generic label when nothing owns the pod', () => {
      const pod = createPod();

      expect(pod.workloadTypeLabel).toStrictEqual('component.resource.detail.glance.workload');
    });
  });

  describe('workloadRef', () => {
    const owner = (type: string, id: string) => ({
      fromType: type, fromId: id, rel: 'owner', state: 'active'
    });
    const createPodOwnedBy = (...owners: any[]) => createPod({
      metadata: {
        name: 'frontend-57b8b59b77-abcde', namespace: 'default', relationships: owners
      }
    });

    it('should be the workload that owns the pod', () => {
      const pod = createPodOwnedBy(owner(WORKLOAD_TYPES.REPLICA_SET, 'default/frontend-57b8b59b77'));

      expect(pod.workloadRef).toStrictEqual({
        type: WORKLOAD_TYPES.REPLICA_SET, namespace: 'default', name: 'frontend-57b8b59b77', id: 'default/frontend-57b8b59b77'
      });
    });

    it('should prefer the higher level workload when more than one owns the pod', () => {
      const pod = createPodOwnedBy(
        owner(WORKLOAD_TYPES.REPLICA_SET, 'default/frontend-57b8b59b77'),
        owner(WORKLOAD_TYPES.DEPLOYMENT, 'default/frontend'),
      );

      expect(pod.workloadRef.type).toStrictEqual(WORKLOAD_TYPES.DEPLOYMENT);
    });

    it('should ignore owners that are not workloads, e.g. the node of a static pod', () => {
      const pod = createPodOwnedBy(owner(NODE, 'node-1'));

      expect([pod.workloadRef, pod.ownedByWorkload]).toStrictEqual([undefined, false]);
    });
  });

  describe('details', () => {
    it('should label the workload row with the type of the workload', () => {
      const pod = createPod({ spec: {}, status: { podIP: '10.42.0.1' } });

      jest.spyOn(pod, 'workloadRef', 'get').mockReturnValue(workloadRef);

      const workloadRow = pod.details.find((detail: any) => detail.content === workloadRef.name);

      expect(workloadRow.label).toStrictEqual('ReplicaSet');
    });

    const replicaSetRef = { ...workloadRef, id: `${ workloadRef.namespace }/${ workloadRef.name }` };
    const everyTypeButReplicaSets = [NODE, ...Object.values(WORKLOAD_TYPES).filter((type) => type !== WORKLOAD_TYPES.REPLICA_SET)];

    // Only the given types have a schema, so checking the wrong type finds none
    const createPodOwnedBy = (ref: any, typesWithSchema: string[] = [WORKLOAD_TYPES.REPLICA_SET]): any => {
      const pod = new Pod({
        metadata: { name: 'frontend-57b8b59b77-abcde', namespace: 'default' },
        spec:     {},
        status:   { podIP: '10.42.0.1' },
      }, {
        getters:     { schemaFor: jest.fn((type: string) => (typesWithSchema.includes(type) ? { id: type } : null)) },
        dispatch:    jest.fn(),
        rootGetters: {
          'i18n/t':            (key: string) => key,
          'type-map/labelFor': jest.fn(() => 'ReplicaSet'),
          productId:           'explorer',
          clusterId:           'local',
        },
      });

      jest.spyOn(pod, 'workloadRef', 'get').mockReturnValue(ref);

      return pod;
    };

    const ownerRow = (pod: any) => pod.details.find((detail: any) => detail.content === pod.workloadRef.name);

    it('should show a popover for a ReplicaSet owner, with its state like the namespace row', () => {
      const { valueOverride } = ownerRow(createPodOwnedBy(replicaSetRef));

      expect(valueOverride.props).toStrictEqual({
        type:           WORKLOAD_TYPES.REPLICA_SET,
        id:             'default/frontend-57b8b59b77',
        name:           'frontend-57b8b59b77',
        detailLocation: {
          name:   'c-cluster-product-resource-namespace-id',
          params: {
            product: 'explorer', cluster: 'local', resource: WORKLOAD_TYPES.REPLICA_SET, namespace: 'default', id: 'frontend-57b8b59b77'
          }
        }
      });
    });

    it('should show the ReplicaSet with the ResourcePopover component', async() => {
      const { default: ResourcePopover } = await import('@shell/components/Resource/Detail/ResourcePopover/index.vue');
      const { valueOverride } = ownerRow(createPodOwnedBy(replicaSetRef));

      expect(await valueOverride.component.__asyncLoader()).toBe(ResourcePopover);
    });

    it('should check that the user can see ReplicaSets before showing the popover', () => {
      const pod = createPodOwnedBy(replicaSetRef);

      ownerRow(pod);

      expect(pod.$getters.schemaFor).toHaveBeenCalledWith(WORKLOAD_TYPES.REPLICA_SET);
    });

    it('should reuse the same popover component every time the details are built', () => {
      const pod = createPodOwnedBy(replicaSetRef);

      const first = ownerRow(pod);
      const second = ownerRow(pod);

      expect(first.valueOverride.component).toBeDefined();
      expect(second.valueOverride.component).toBe(first.valueOverride.component);
    });

    it('should keep the plain link on a ReplicaSet row for consumers that ignore the popover', () => {
      const row = ownerRow(createPodOwnedBy(replicaSetRef));

      expect(row.formatter).toStrictEqual('LinkName');
      expect(row.formatterOpts).toStrictEqual({
        value: 'frontend-57b8b59b77', type: WORKLOAD_TYPES.REPLICA_SET, namespace: 'default'
      });
    });

    it.each([
      WORKLOAD_TYPES.DEPLOYMENT,
      WORKLOAD_TYPES.JOB,
      WORKLOAD_TYPES.STATEFUL_SET,
      WORKLOAD_TYPES.DAEMON_SET,
      WORKLOAD_TYPES.REPLICATION_CONTROLLER,
    ])('should show a plain link rather than a popover for a %p owner', (type) => {
      // Every type has a schema, so only the type of the owner rules out the popover
      const row = ownerRow(createPodOwnedBy({
        type, name: 'owner', namespace: 'default', id: 'default/owner'
      }, [WORKLOAD_TYPES.REPLICA_SET, type]));

      expect(row.valueOverride).toBeUndefined();
      expect(row.formatter).toStrictEqual('LinkName');
    });

    it('should show a plain link when the user can see every type but ReplicaSets', () => {
      const row = ownerRow(createPodOwnedBy(replicaSetRef, everyTypeButReplicaSets));

      expect(row.valueOverride).toBeUndefined();
      expect(row.formatter).toStrictEqual('LinkName');
    });
  });

  describe('glance', () => {
    const podData = {
      spec: {
        nodeName:   'ip-172-31-13-111',
        containers: [{ name: 'app' }],
      },
      status: {
        phase:             'Running',
        podIP:             '10.42.112.167',
        containerStatuses: [{ ...runningStatus(true), restartCount: 4 }],
      },
    };

    it('should add the pod rows between the namespace and age rows', () => {
      const pod = createPod(podData);

      jest.spyOn(pod, 'workloadRef', 'get').mockReturnValue(workloadRef);
      stubBaseGlance(pod);

      expect(pod.glance.map((item: any) => item.name)).toStrictEqual(['state', 'type', 'namespace', 'ready', 'restarts', 'podIp', 'workload', 'node', 'age']);
    });

    it('should add the pod rows at the end when there is no age row', () => {
      const pod = createPod(podData);

      Object.defineProperty(pod, '_glance', { get: () => [{ name: 'state' }, { name: 'type' }] });

      expect(pod.glance.map((item: any) => item.name)).toStrictEqual(['state', 'type', 'ready', 'restarts', 'podIp', 'node']);
    });

    it('should show the ready count with a status coloured by readiness', () => {
      const pod = createPod(podData);

      stubBaseGlance(pod);

      const ready = pod.glance.find((item: any) => item.name === 'ready');

      expect(ready).toStrictEqual({
        name:          'ready',
        label:         'component.resource.detail.glance.ready',
        formatter:     'ReadyIndicator',
        formatterOpts: {
          ready: 1, total: 1, status: undefined
        },
        content: '1/1'
      });
    });

    it.each(['Succeeded', 'Failed'])('should show a neutral ready status when the pod has %p', (phase) => {
      const pod = createPod({ ...podData, status: { ...podData.status, phase } });

      stubBaseGlance(pod);

      const ready = pod.glance.find((item: any) => item.name === 'ready');

      expect(ready.formatterOpts.status).toStrictEqual('none');
    });

    it('should show the restarts of all containers', () => {
      const pod = createPod(podData);

      stubBaseGlance(pod);

      const restarts = pod.glance.find((item: any) => item.name === 'restarts');

      expect(restarts.content).toStrictEqual(4);
    });

    it('should show the pod IP with a copy button', () => {
      const pod = createPod(podData);

      stubBaseGlance(pod);

      const podIp = pod.glance.find((item: any) => item.name === 'podIp');

      expect(podIp).toStrictEqual({
        name:          'podIp',
        label:         'component.resource.detail.glance.podIp',
        formatter:     'CopyToClipboard',
        formatterOpts: { plain: true },
        content:       '10.42.112.167'
      });
    });

    it('should show a dash and no copy button when the pod has no IP', () => {
      const pod = createPod({ ...podData, status: { phase: 'Pending' } });

      stubBaseGlance(pod);

      const podIp = pod.glance.find((item: any) => item.name === 'podIp');

      expect(podIp.formatter).toBeUndefined();
      expect(podIp.content).toStrictEqual('—');
    });

    it('should link to the owning workload, labelled with its type', () => {
      const pod = createPod(podData);

      jest.spyOn(pod, 'workloadRef', 'get').mockReturnValue(workloadRef);
      stubBaseGlance(pod);

      const workload = pod.glance.find((item: any) => item.name === 'workload');

      expect(workload).toStrictEqual({
        name:          'workload',
        label:         'ReplicaSet',
        formatter:     'LinkName',
        formatterOpts: {
          value: workloadRef.name, type: workloadRef.type, namespace: workloadRef.namespace
        },
        content: workloadRef.name
      });
    });

    it('should link to the node the pod is scheduled on', () => {
      const pod = createPod(podData);

      stubBaseGlance(pod);

      const node = pod.glance.find((item: any) => item.name === 'node');

      expect(node).toStrictEqual({
        name:          'node',
        label:         'component.resource.detail.glance.node',
        formatter:     'LinkName',
        formatterOpts: { type: NODE, value: 'ip-172-31-13-111' },
        content:       'ip-172-31-13-111'
      });
    });

    it('should leave out the workload and node rows when the pod has no owner and is not scheduled', () => {
      const pod = createPod({ spec: { containers: [{ name: 'app' }] }, status: { phase: 'Pending' } });

      jest.spyOn(pod, 'workloadRef', 'get').mockReturnValue(undefined);
      stubBaseGlance(pod);

      const names = pod.glance.map((item: any) => item.name);

      expect(names).toStrictEqual(['state', 'type', 'namespace', 'ready', 'restarts', 'podIp', 'age']);
    });
  });
});
