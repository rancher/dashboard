import FleetApplication from '@shell/models/fleet-application.js';

describe('class FleetApplication', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('applicationType', () => {
    it('should return the kind property', () => {
      const instance = new FleetApplication({ kind: 'GitRepo' });

      expect(instance.applicationType).toStrictEqual('GitRepo');
    });
  });

  describe('targetClusters', () => {
    function createFleetApplication(targets: any[] | undefined, clusters: any[], workspaceId = 'fleet-default', groups: any[] = []) {
      const workspace = {
        id:            workspaceId,
        clusters,
        clusterGroups: groups,
      };

      jest.spyOn(FleetApplication.prototype, '$getters', 'get').mockReturnValue({
        byId: () => workspace,
        all:  () => [],
      });

      return new FleetApplication({
        metadata: { namespace: workspaceId },
        spec:     { targets },
      });
    }

    it.each([
      [
        'metadata.name',
        [{ clusterName: 'c-m-abc123' }],
        [{
          id: 'fleet-default/c-m-abc123', metadata: { name: 'c-m-abc123' }, nameDisplay: 'my-cluster'
        }],
        [{
          id: 'fleet-default/c-m-abc123', metadata: { name: 'c-m-abc123' }, nameDisplay: 'my-cluster'
        }],
      ],
      [
        'nameDisplay when metadata.name does not match',
        [{ clusterName: 'my-display-name' }],
        [{
          id: 'fleet-default/c-m-abc123', metadata: { name: 'c-m-abc123' }, nameDisplay: 'my-display-name'
        }],
        [{
          id: 'fleet-default/c-m-abc123', metadata: { name: 'c-m-abc123' }, nameDisplay: 'my-display-name'
        }],
      ],
    ])('should find cluster by %s', (_label, targets, clusters, expected) => {
      const app = createFleetApplication(targets, clusters);

      expect(app.targetClusters).toStrictEqual(expected);
    });

    it('should prefer metadata.name match over nameDisplay match', () => {
      const clusters = [
        {
          id:          'fleet-default/exact-match',
          metadata:    { name: 'exact-match' },
          nameDisplay: 'display-a',
        },
        {
          id:          'fleet-default/c-m-other',
          metadata:    { name: 'c-m-other' },
          nameDisplay: 'exact-match',
        }
      ];

      const app = createFleetApplication([{ clusterName: 'exact-match' }], clusters);

      expect(app.targetClusters).toStrictEqual([clusters[0]]);
    });

    it('should return empty array when no cluster matches by name or nameDisplay', () => {
      const clusters = [
        {
          id:          'fleet-default/c-m-abc123',
          metadata:    { name: 'c-m-abc123' },
          nameDisplay: 'my-cluster',
        }
      ];

      const app = createFleetApplication([{ clusterName: 'non-existent' }], clusters);

      expect(app.targetClusters).toStrictEqual([]);
    });

    it('should handle multiple targets with mixed name and nameDisplay matches', () => {
      const clusters = [
        {
          id:          'fleet-default/c-m-abc123',
          metadata:    { name: 'c-m-abc123' },
          nameDisplay: 'cluster-alpha',
        },
        {
          id:          'fleet-default/c-m-def456',
          metadata:    { name: 'c-m-def456' },
          nameDisplay: 'cluster-beta',
        }
      ];

      const targets = [
        { clusterName: 'c-m-abc123' },
        { clusterName: 'cluster-beta' },
      ];

      const app = createFleetApplication(targets, clusters);

      expect(app.targetClusters).toStrictEqual([clusters[0], clusters[1]]);
    });

    it('should return empty array when targets is empty', () => {
      const app = createFleetApplication([], []);

      expect(app.targetClusters).toStrictEqual([]);
    });

    it('should return empty array when targets is undefined', () => {
      const app = createFleetApplication(undefined, []);

      expect(app.targetClusters).toStrictEqual([]);
    });

    it('should return empty array when workspace has no clusters', () => {
      const app = createFleetApplication([{ clusterName: 'any-name' }], []);

      expect(app.targetClusters).toStrictEqual([]);
    });

    it('should handle cluster with undefined nameDisplay gracefully', () => {
      const clusters = [
        {
          id:          'fleet-default/c-m-abc123',
          metadata:    { name: 'c-m-abc123' },
          nameDisplay: undefined,
        }
      ];

      const app = createFleetApplication([{ clusterName: 'c-m-abc123' }], clusters);

      expect(app.targetClusters).toStrictEqual([clusters[0]]);
    });

    it('should return local cluster targets when workspace is fleet-local', () => {
      const localTargetClusters = [
        {
          id:          'fleet-local/local',
          metadata:    { name: 'local' },
          nameDisplay: 'local',
        }
      ];

      const groups = [
        {
          id:             'fleet-local/default',
          targetClusters: localTargetClusters,
        }
      ];

      const app = createFleetApplication([], [], 'fleet-local', groups);

      expect(app.targetClusters).toStrictEqual(localTargetClusters);
    });

    it('should return empty array when workspace is fleet-local and default group is missing', () => {
      const app = createFleetApplication([], [], 'fleet-local', []);

      expect(app.targetClusters).toStrictEqual([]);
    });
  });

  describe('state', () => {
    // Fleet sets `status.display.error` for every state that is not Ready, and Steve passes it through
    // as `metadata.state.error`, so it cannot decide the colour on its own.
    function createFleetApplication(stateName: string) {
      return new FleetApplication({
        kind:     'HelmOp',
        metadata: { namespace: 'fleet-local', state: { name: stateName, error: true } },
        spec:     {},
      });
    }

    it.each([
      ['waitingfordependency', 'Waiting for Dependency', 'text-info'],
      ['waitapplied', 'Wait Applied', 'text-info'],
      ['modified', 'Modified', 'text-warning'],
    ])('should colour %s from the state, not from the error flag', (stateName, display, color) => {
      const app = createFleetApplication(stateName);

      expect(app.stateDisplay).toBe(display);
      expect(app.stateColor).toBe(color);
    });

    it('should still colour a state the UI classifies as an error as an error', () => {
      const app = createFleetApplication('errapplied');

      expect(app.stateColor).toBe('text-error');
    });

    it('should still describe a state whose error flag was dropped', () => {
      const app = new FleetApplication({
        kind:     'HelmOp',
        metadata: {
          namespace: 'fleet-local',
          state:     {
            name: 'waitingfordependency', error: true, message: 'waiting for dependent bundle(s)'
          }
        },
        spec: {},
      });

      expect(app.stateDescription).toBe('Waiting for dependent bundle(s)');
    });
  });

  describe('validateNameAndWorkspace', () => {
    const placeholderSpec = { repo: 'https://example.com/placeholder' };
    const policyDenial = 'gitrepos.fleet.cattle.io "my-repo" is forbidden: ValidatingAdmissionPolicy \'repo-boundary\' with binding \'repo-boundary\' denied request: GitRepos must use a repository under https://github.com/rancher/';

    function apiError(status: number, message: string) {
      return { _status: status, message };
    }

    function createApp(dispatch = jest.fn()) {
      const t = jest.fn((key: string) => key);
      const app = new FleetApplication({
        type:     'fleet.cattle.io.gitrepo',
        metadata: { name: 'my-repo', namespace: 'fleet-default' },
        spec:     {},
      }, { dispatch, rootGetters: { 'i18n/t': t } });

      return {
        app, dispatch, t
      };
    }

    it('should send a dry-run with the name, the workspace and the placeholder spec', async() => {
      const { app, dispatch } = createApp();
      const dryRunCreate = jest.spyOn(app, 'dryRunCreate').mockResolvedValue({});

      await expect(app.validateNameAndWorkspace(placeholderSpec)).resolves.toBeUndefined();

      expect(dryRunCreate).toHaveBeenCalledWith({
        type:     'fleet.cattle.io.gitrepo',
        metadata: { name: 'my-repo', namespace: 'fleet-default' },
        spec:     placeholderSpec,
      });
      expect(dispatch).not.toHaveBeenCalled();
    });

    it.each([
      ['the name is invalid', apiError(422, 'GitRepo.fleet.cattle.io "AAA" is invalid: metadata.name: Invalid value: "AAA": a lowercase RFC 1123 subdomain must consist of lower case alphanumeric characters')],
      ['the name is too long', apiError(422, 'GitRepo.fleet.cattle.io "aaa" is invalid: metadata.name: Invalid value: "aaa": must be no more than 253 characters')],
      ['the workspace does not exist', apiError(404, 'namespaces "gone" not found')],
      ['the user cannot create in the workspace', apiError(403, 'gitrepos.fleet.cattle.io is forbidden: User "u-abc" cannot create resource "gitrepos" in API group "fleet.cattle.io" in the namespace "fleet-default"')],
      ['the workspace is being deleted', apiError(403, 'gitrepos.fleet.cattle.io "my-repo" is forbidden: unable to create new content in namespace fleet-default because it is being terminated')],
    ])('should stop when %s', async(_label, error) => {
      const { app, dispatch } = createApp();

      jest.spyOn(app, 'dryRunCreate').mockRejectedValue(error);

      await expect(app.validateNameAndWorkspace(placeholderSpec)).rejects.toStrictEqual(error);
      expect(dispatch).not.toHaveBeenCalled();
    });

    it.each([
      ['a ValidatingAdmissionPolicy denies the spec', apiError(422, policyDenial)],
      ['a ValidatingAdmissionPolicy with reason Forbidden denies the spec', apiError(403, policyDenial)],
      ['an admission webhook denies the spec', apiError(400, 'admission webhook "validate.kyverno.svc-fail" denied the request: the repository is not allowed')],
      ['an admission webhook forbids the spec', apiError(403, 'admission webhook "validation.gatekeeper.sh" denied the request: [repo-allowed] the repository is not allowed')],
      ['the spec fails the schema', apiError(422, 'GitRepo.fleet.cattle.io "my-repo" is invalid: spec.repo: Required value')],
      ['the server fails', apiError(500, 'Internal error occurred')],
      ['the request fails without a response', new Error('Network Error')],
    ])('should go on when %s and the name is free', async(_label, error) => {
      const { app, dispatch } = createApp(jest.fn().mockRejectedValue(apiError(404, 'gitrepos.fleet.cattle.io "my-repo" not found')));

      jest.spyOn(app, 'dryRunCreate').mockRejectedValue(error);

      await expect(app.validateNameAndWorkspace(placeholderSpec)).resolves.toBeUndefined();
      expect(dispatch).toHaveBeenCalledWith('find', {
        type: 'fleet.cattle.io.gitrepo',
        id:   'fleet-default/my-repo',
        opt:  { force: true, transient: true },
      });
    });

    it('should say the name is used when the API says it already exists', async() => {
      const { app, dispatch, t } = createApp();

      jest.spyOn(app, 'dryRunCreate').mockRejectedValue(apiError(409, 'gitrepos.fleet.cattle.io "my-repo" already exists'));

      await expect(app.validateNameAndWorkspace(placeholderSpec)).rejects.toStrictEqual('fleet.application.nameTaken');
      expect(t).toHaveBeenCalledWith('fleet.application.nameTaken', { name: 'my-repo', workspace: 'fleet-default' });
      expect(dispatch).not.toHaveBeenCalled();
    });

    it('should stop when an admission policy denies the spec and the name is taken', async() => {
      const { app, t } = createApp(jest.fn().mockResolvedValue({ id: 'fleet-default/my-repo' }));

      jest.spyOn(app, 'dryRunCreate').mockRejectedValue(apiError(422, policyDenial));

      await expect(app.validateNameAndWorkspace(placeholderSpec)).rejects.toStrictEqual('fleet.application.nameTaken');
      expect(t).toHaveBeenCalledWith('fleet.application.nameTaken', { name: 'my-repo', workspace: 'fleet-default' });
    });

    it('should go on when an admission policy denies the spec and the name cannot be looked up', async() => {
      const { app } = createApp(jest.fn().mockRejectedValue(apiError(403, 'gitrepos.fleet.cattle.io "my-repo" is forbidden: User "u-abc" cannot get resource "gitrepos"')));

      jest.spyOn(app, 'dryRunCreate').mockRejectedValue(apiError(422, policyDenial));

      await expect(app.validateNameAndWorkspace(placeholderSpec)).resolves.toBeUndefined();
    });
  });

  describe('the dashboard\'s reading of it', () => {
    const app = (status: Record<string, unknown> = {}, stateName = 'active', metadata: Record<string, unknown> = {}) => new FleetApplication({
      kind:     'GitRepo',
      metadata: {
        namespace: 'fleet-default', name: 'web', state: { name: stateName }, ...metadata
      },
      spec: {},
      status,
    });

    it.each([
      ['errapplied', 'error', true],
      ['modified', 'warning', true],
      ['waitapplied', 'info', true],
      ['active', 'success', false],
    ])('should colour %s as %s, needing attention unless it is a success', (stateName, color, needsAttention) => {
      const instance = app({}, stateName);

      expect(instance.dashboardColor).toBe(color);
      expect(instance.needsAttention).toBe(needsAttention);
    });

    it('should name the clusters it is on from its status', () => {
      const instance = app({ perClusterResourceCounts: { 'fleet-default/c-1': { desiredReady: 1, ready: 1 }, 'fleet-default/c-2': { desiredReady: 1 } } });

      expect(instance.targetClusterIds).toStrictEqual(['fleet-default/c-1', 'fleet-default/c-2']);
    });

    it('should be on no cluster when its status names none', () => {
      expect(app().targetClusterIds).toStrictEqual([]);
    });

    describe('notReadyClusterIds', () => {
      const perClusterResourceCounts = {
        'fleet-default/ready':      { desiredReady: 2, ready: 2 },
        'fleet-default/behind':     { desiredReady: 2, ready: 1 },
        'fleet-default/none-yet':   { desiredReady: 2 },
        'fleet-default/undeployed': { desiredReady: 0, ready: 0 },
      };

      it('should name the clusters with fewer resources ready than it wants, or none wanted at all', () => {
        expect(app({ perClusterResourceCounts }, 'modified').notReadyClusterIds).toStrictEqual(['fleet-default/behind', 'fleet-default/none-yet', 'fleet-default/undeployed']);
      });

      it('should name none when it is ready', () => {
        expect(app({ perClusterResourceCounts }, 'active').notReadyClusterIds).toStrictEqual([]);
      });

      it('should name none when its status names no cluster', () => {
        expect(app({}, 'errapplied').notReadyClusterIds).toStrictEqual([]);
      });
    });

    describe('lastUpdateTime', () => {
      const conditions = (ready: Record<string, string>) => [{ type: 'Accepted', lastUpdateTime: '2026-01-01T00:00:00Z' }, { type: 'Ready', ...ready }];
      const created = { creationTimestamp: '2025-12-01T00:00:00Z' };

      it.each([
        ['when its Ready condition was last updated', conditions({ lastUpdateTime: '2026-03-01T00:00:00Z', lastTransitionTime: '2026-02-01T00:00:00Z' }), '2026-03-01T00:00:00Z'],
        ['when its Ready condition last changed, when it has no update time', conditions({ lastTransitionTime: '2026-02-01T00:00:00Z' }), '2026-02-01T00:00:00Z'],
        ['when it was created, with no Ready condition', [{ type: 'Accepted', lastUpdateTime: '2026-01-01T00:00:00Z' }], '2025-12-01T00:00:00Z'],
        ['when it was created, with no conditions', undefined, '2025-12-01T00:00:00Z'],
      ])('should be %s', (_, readyConditions, expected) => {
        expect(app({ conditions: readyConditions }, 'active', created).lastUpdateTime).toBe(expected);
      });
    });

    describe('resourcesStatusesFor', () => {
      const clusterOf = (id: string, nameDisplay: string) => ({
        id, nameDisplay, metadata: { labels: { 'management.cattle.io/cluster-name': `c-m-${ nameDisplay }` } }
      });
      const prod = clusterOf('fleet-default/c-1', 'prod');
      const beta = clusterOf('fleet-default/c-2', 'beta');
      const deployment = {
        apiVersion: 'apps/v1', kind: 'Deployment', namespace: 'default', name: 'web', state: 'Ready'
      };
      const row = (cluster: typeof prod, state: string) => ({
        key:            `${ cluster.id }-apps.deployment-default-web`,
        id:             'default/web',
        type:           'apps.deployment',
        clusterId:      cluster.id,
        state,
        clusterName:    cluster.nameDisplay,
        apiVersion:     'apps/v1',
        kind:           'Deployment',
        name:           'web',
        namespace:      'default',
        detailLocation: {
          name:   'c-cluster-product-resource-namespace-id',
          params: {
            product: 'explorer', cluster: cluster.metadata.labels['management.cattle.io/cluster-name'], resource: 'apps.deployment', namespace: 'default', id: 'web'
          },
        },
      });

      it('should give a resource on each of the clusters given, in its state there', () => {
        const instance = app({ resources: [{ ...deployment, perClusterState: { ready: ['fleet-default/c-1'], modified: ['fleet-default/c-2', 'fleet-default/c-9'] } }] });

        expect(instance.resourcesStatusesFor([prod, beta])).toStrictEqual([row(prod, 'ready'), row(beta, 'modified')]);
      });

      it('should leave out the clusters not given', () => {
        const instance = app({ resources: [{ ...deployment, perClusterState: { ready: ['fleet-default/c-1', 'fleet-default/c-2'] } }] });

        expect(instance.resourcesStatusesFor([beta])).toStrictEqual([row(beta, 'ready')]);
      });

      it.each([
        ['no states by cluster', {}],
        ['none at all', undefined],
      ])('should put a resource with %s on every cluster given, in its own state', (_, perClusterState) => {
        const instance = app({ resources: [{ ...deployment, perClusterState }] });

        expect(instance.resourcesStatusesFor([prod, beta])).toStrictEqual([row(prod, 'ready'), row(beta, 'ready')]);
      });

      it('should give none when it has no resources', () => {
        expect(app().resourcesStatusesFor([prod])).toStrictEqual([]);
      });

      it('should read its target clusters for resourcesStatuses', () => {
        const instance = app({ resources: [{ ...deployment, perClusterState: { ready: ['fleet-default/c-1'] } }] });

        jest.spyOn(instance, 'targetClusters', 'get').mockReturnValue([prod]);

        expect(instance.resourcesStatuses).toStrictEqual([row(prod, 'ready')]);
      });
    });
  });
});
