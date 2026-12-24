import GitRepo from '@shell/models/fleet.cattle.io.gitrepo.js';

const secretLocation = (name: string) => ({
  name:   'c-cluster-product-fleetsecret-namespace-id',
  params: {
    product: 'fleet', cluster: '_', namespace: 'fleet-default', resource: 'fleetsecret', id: name
  }
});

const status = {
  commit:     'foo',
  conditions: [
    {
      error:          true,
      lastUpdateTime: '2025-02-28T15:39:52Z',
      message:        'Modified(1) [Cluster fleet-local/local]; configmap.v1 lots-a/test-config-one missing',
      status:         'False',
      transitioning:  true,
      type:           'Ready'
    },
    {
      error:          false,
      lastUpdateTime: '2025-02-28T15:36:25Z',
      status:         'True',
      transitioning:  false,
      type:           'GitPolling'
    },
    {
      error:          false,
      lastUpdateTime: '2025-02-28T15:36:25Z',
      status:         'False',
      transitioning:  false,
      type:           'Reconciling'
    },
    {
      error:          false,
      lastUpdateTime: '2025-02-28T15:36:25Z',
      status:         'False',
      transitioning:  false,
      type:           'Stalled'
    },
    {
      error:          false,
      lastUpdateTime: '2025-02-28T15:36:25Z',
      status:         'True',
      transitioning:  false,
      type:           'Accepted'
    }
  ],
  desiredReadyClusters: 1,
  display:              {
    readyBundleDeployments: '1/2',
    state:                  'Modified'
  },
  gitJobStatus:             'Current',
  lastPollingTriggered:     '2025-02-28T16:08:39Z',
  observedGeneration:       1,
  perClusterResourceCounts: {
    'fleet-local/local': {
      desiredReady: 2,
      missing:      1,
      modified:     0,
      notReady:     0,
      orphaned:     0,
      ready:        2,
      unknown:      0,
      waitApplied:  0
    }
  },
  readyClusters:  0,
  resourceCounts: {
    desiredReady: 2,
    missing:      1,
    modified:     0,
    notReady:     0,
    orphaned:     0,
    ready:        2,
    unknown:      0,
    waitApplied:  0
  },
  resources: [
    {
      apiVersion:      'v1',
      id:              'lots-a/test-config-one',
      kind:            'ConfigMap',
      name:            'test-config-one',
      namespace:       'lots-a',
      perClusterState: {
        missing: [
          'fleet-local/local'
        ]
      },
      state: 'Missing',
      type:  'configmap'
    },
    {
      apiVersion:      'v1',
      id:              'lots-a/test-config-two',
      kind:            'ConfigMap',
      name:            'test-config-two',
      namespace:       'lots-a',
      perClusterState: {
        ready: [
          'fleet-local/local'
        ]
      },
      state: 'Ready',
      type:  'configmap'
    },
  ],
  summary: {
    desiredReady:      2,
    modified:          1,
    nonReadyResources: [
      {
        bundleState:    'Modified',
        modifiedStatus: [
          {
            apiVersion: 'v1',
            kind:       'ConfigMap',
            missing:    true,
            name:       'test-config-one',
            namespace:  'lots-a'
          }
        ],
        name: 'lots-a-scale-lotsofbundles-one'
      }
    ],
    ready: 1
  }
};

describe('class GitRepo', () => {
  describe('resourcesStatuses', () => {
    it.each([
      []
    ])('fn', () => {
      jest.spyOn(GitRepo.prototype, '$getters', 'get').mockReturnValue({ byId: jest.fn() });

      jest.spyOn(GitRepo.prototype, 'targetClusters', 'get').mockReturnValue([{
        id:       'fleet-local/local',
        metadata: { labels: {} }
      }]);

      const gitRepo = new GitRepo({
        metadata: { namespace: 'fleet-local' },
        spec:     {},
        status
      });

      const resourcesStatuses = gitRepo.resourcesStatuses;

      const resource1 = resourcesStatuses.find((el: any) => el.id === 'lots-a/test-config-one');

      expect(resource1.state).toStrictEqual('missing');
      expect(resource1.detailLocation).toBeUndefined();

      const resource2 = resourcesStatuses.find((el: any) => el.id === 'lots-a/test-config-two');

      expect(resource2.state).toStrictEqual('ready');
      expect(resource2.detailLocation).toBeDefined();
    });
  });

  describe('applyDefaults', () => {
    interface Data {
      metadata: { namespace?: string };
      spec: { repo?: string, correctDrift?: object };
    }

    const ctx = { rootGetters: { workspace: 'fleet-default' } };

    it('puts a new resource in the header workspace, with drift correction off', () => {
      const data: Data = { metadata: {}, spec: { repo: '' } };

      new GitRepo(data, ctx).applyDefaults();

      expect(data.metadata.namespace).toBe('fleet-default');
      expect(data.spec.correctDrift).toStrictEqual({ enabled: false });
    });

    it('keeps the workspace and drift correction of a cloned resource', () => {
      const correctDrift = { enabled: true, force: true };
      const data: Data = { metadata: { namespace: 'team-a' }, spec: { repo: '', correctDrift } };

      new GitRepo(data, ctx).applyDefaults();

      expect(data.metadata.namespace).toBe('team-a');
      expect(data.spec.correctDrift).toStrictEqual(correctDrift);
    });
  });

  describe('secret links', () => {
    const gitRepo = (spec: object, canReadSecrets = true) => new GitRepo({ metadata: { name: 'repo', namespace: 'fleet-default' }, spec }, {
      rootGetters: {
        'i18n/t':               (key: string) => key,
        'management/schemaFor': () => (canReadSecrets ? {} : undefined),
      }
    });

    it('should list the secrets it names, by what it uses them for', () => {
      const instance = gitRepo({
        clientSecretName: 'git', helmSecretName: 'helm', helmSecretNameForPaths: 'paths', ociRegistrySecret: 'oci', webhookSecret: 'hook'
      });

      expect(instance.secretReferences).toStrictEqual([
        { labelKey: 'fleet.gitRepo.auth.git', name: 'git' },
        { labelKey: 'fleet.gitRepo.auth.helm', name: 'helm' },
        { labelKey: 'fleet.secrets.reference.helmForPaths', name: 'paths' },
        { labelKey: 'fleet.gitRepo.ociStorageSecret.label', name: 'oci' },
        { labelKey: 'fleet.secrets.reference.webhook', name: 'hook' },
      ]);
    });

    it('should name no secret when it uses none', () => {
      expect(gitRepo({ repo: 'https://example.com/repo.git' }).details).toStrictEqual([]);
    });

    it('should link each one to its page in Continuous Delivery > Secrets', () => {
      expect(gitRepo({ clientSecretName: 'git' }).details).toStrictEqual([
        {
          label: 'fleet.gitRepo.auth.git', content: 'git', to: secretLocation('git')
        }
      ]);
    });

    it('should list them after what owns it and when it was deleted', () => {
      const owner = { id: 'fleet-default/parent', metadata: { name: 'parent', uid: 'parent-uid' } };
      const instance = new GitRepo({
        metadata: {
          name:              'repo',
          namespace:         'fleet-default',
          deletionTimestamp: '2026-12-21T12:00:00Z',
          ownerReferences:   [{
            kind: 'Bundle', name: 'parent', uid: 'parent-uid'
          }],
        },
        spec: { clientSecretName: 'git' }
      }, {
        rootGetters: {
          'i18n/t':               (key: string) => key,
          'management/schemaFor': () => ({}),
          'cluster/schema':       () => ({ id: 'fleet.cattle.io.bundle' }),
          'cluster/all':          () => [owner],
        }
      });

      expect(instance.details.map(({ label }: { label: string }) => label)).toStrictEqual([
        'resourceDetail.detailTop.ownerReferences',
        'resourceDetail.detailTop.deleted',
        'fleet.gitRepo.auth.git',
      ]);
      expect(instance.details[0].content[0].row).toStrictEqual(owner);
      expect(instance.details[1].content).toStrictEqual('2026-12-21T12:00:00Z');
    });

    it('should only name them when the user cannot read secrets', () => {
      expect(gitRepo({ clientSecretName: 'git' }, false).details).toStrictEqual([
        {
          label: 'fleet.gitRepo.auth.git', content: 'git', to: undefined
        }
      ]);
    });
  });
});
