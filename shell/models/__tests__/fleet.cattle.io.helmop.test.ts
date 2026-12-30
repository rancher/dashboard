import HelmOp from '@shell/models/fleet.cattle.io.helmop.js';
import { SUSE_APP_COLLECTION_REPO_URL } from '@shell/utils/fleet-appco';

const secretLocation = (name: string) => ({
  name:   'c-cluster-product-fleetsecret-namespace-id',
  params: {
    product: 'fleet', cluster: '_', namespace: 'fleet-default', resource: 'fleetsecret', id: name
  }
});

const mockIsRancherPrime = jest.fn(() => true);

jest.mock('@shell/config/version', () => ({ isRancherPrime: () => mockIsRancherPrime() }));

describe('class HelmOp', () => {
  let instance;

  beforeEach(() => {
    mockIsRancherPrime.mockReturnValue(true);
  });

  describe('source getter', () => {
    it('should return correct source for SOURCE_TYPE.REPO (HTTPS)', () => {
      instance = new HelmOp({
        spec: {
          helm: {
            repo:  'https://charts.rancher.io/fleet',
            chart: 'fleet-agent'
          }
        }
      });

      const source = instance.source;

      expect(source.value).toBe('https://charts.rancher.io/fleet');
      expect(source.display).toBe('charts.rancher.io/fleet');
      expect(source.icon).toBe('icon icon-application');
      expect(source.showLink).toBe(true);
    });

    it('should return correct source for SOURCE_TYPE.REPO (GitHub HTTPS .git)', () => {
      instance = new HelmOp({
        spec: {
          helm: {
            repo:  'https://github.com/rancher/fleet.git',
            chart: 'fleet'
          }
        }
      });

      const source = instance.source;

      expect(source.value).toBe('https://github.com/rancher/fleet.git');
      expect(source.display).toBe('rancher/fleet');
      expect(source.icon).toBe('icon icon-application');
      expect(source.showLink).toBe(true);
    });

    it('should return correct source for SOURCE_TYPE.REPO (GitHub SSH)', () => {
      instance = new HelmOp({
        spec: {
          helm: {
            repo:  'git@github.com:rancher/fleet.git',
            chart: 'fleet'
          }
        }
      });

      const source = instance.source;

      expect(source.value).toBe('https://github.com/rancher/fleet');
      expect(source.display).toBe('rancher/fleet');
      expect(source.icon).toBe('icon icon-application');
      expect(source.showLink).toBe(true);
    });

    it('should return correct source for SOURCE_TYPE.OCI', () => {
      instance = new HelmOp({ spec: { helm: { repo: 'oci://ghcr.io/rancher/some-chart' } } });

      const source = instance.source;

      expect(source.value).toBe('oci://ghcr.io');
      expect(source.display).toBe('oci://ghcr.io');
      expect(source.icon).toBe('icon icon-application');
      expect(source.showLink).toBe(false);
    });

    it('should return correct source for SOURCE_TYPE.TARBALL', () => {
      instance = new HelmOp({ spec: { helm: { chart: 'https://github.com/rancher/fleet-helm-charts/releases/download/fleet-0.12.1-beta.2/fleet-0.12.1-beta.2.tgz' } } });

      const source = instance.source;

      expect(source.value).toBe('https://github.com/rancher/fleet-helm-charts/releases/download/fleet-0.12.1-beta.2/fleet-0.12.1-beta.2.tgz');
      expect(source.display).toBe('rancher/fleet-helm-charts/releases/download/fleet-0.12.1-beta.2/fleet-0.12.1-beta.2.tgz');
      expect(source.icon).toBe('icon icon-application');
      expect(source.showLink).toBe(true);
    });

    it('should handle missing helm spec gracefully', () => {
      instance = new HelmOp({ spec: {} });
      const source = instance.source;

      expect(source.value).toBe('');
      expect(source.display).toBeNull();
      expect(source.icon).toBe('icon icon-application');
      expect(source.showLink).toBe(false);
    });
  });

  describe('sourceSub getter', () => {
    it('should display chart name and desired version when both are present (SOURCE_TYPE.REPO)', () => {
      instance = new HelmOp({
        spec: {
          helm: {
            repo:    'https://charts.rancher.io/fleet',
            chart:   'fleet-agent',
            version: '0.12.x'
          }
        }
      });

      const sourceSub = instance.sourceSub;

      expect(sourceSub.value).toBe('fleet-agent : 0.12.x');
      expect(sourceSub.display).toBe('fleet-agent : 0.12.x');
    });

    it('should display chart name and desired version when both are present (SOURCE_TYPE.OCI)', () => {
      instance = new HelmOp({
        spec: {
          helm: {
            repo:    'oci://ghcr.io/rancher/some-chart',
            version: '1.0.0'
          }
        }
      });

      const sourceSub = instance.sourceSub;

      expect(sourceSub.value).toBe('rancher/some-chart : 1.0.0');
      expect(sourceSub.display).toBe('rancher/some-chart : 1.0.0');
    });

    it('should display only installed version when only it is present', () => {
      instance = new HelmOp({
        status: { version: '0.12.3' },
        spec:   { helm: {} }
      });

      const sourceSub = instance.sourceSub;

      expect(sourceSub.value).toBe('0.12.3');
      expect(sourceSub.display).toBe('0.12.3');
    });

    it('should display semantic version when installed version is missing', () => {
      instance = new HelmOp({
        spec: {
          helm: {
            version: '0.12.x',
            chart:   'test-chart'
          }
        }
      });

      const sourceSub = instance.sourceSub;

      expect(sourceSub.value).toBe('0.12.x');
      expect(sourceSub.display).toBe('0.12.x');
    });

    it('should display "semantic -> installed" when both versions are present (no chart)', () => {
      instance = new HelmOp({
        spec:   { helm: { version: '0.12.x' } },
        status: { version: '0.12.5' }
      });

      const sourceSub = instance.sourceSub;

      expect(sourceSub.value).toBe('0.12.x -> 0.12.5');
      expect(sourceSub.display).toBe('0.12.x -> 0.12.5');
    });

    it('should display chart and "semantic -> installed" when all are present', () => {
      instance = new HelmOp({
        spec: {
          helm: {
            repo:    'https://charts.rancher.io/fleet',
            chart:   'fleet-agent',
            version: '0.12.x'
          }
        },
        status: { version: '0.12.5' }
      });

      const sourceSub = instance.sourceSub;

      expect(sourceSub.value).toBe('fleet-agent : 0.12.x -> 0.12.5');
      expect(sourceSub.display).toBe('fleet-agent : 0.12.x -> 0.12.5');
    });

    it('should display chart and only semantic version when all are present but semantic version is equal to installed version (no duplicate info)', () => {
      instance = new HelmOp({
        spec: {
          helm: {
            repo:    'https://charts.rancher.io/fleet',
            chart:   'fleet-agent',
            version: '0.12.3'
          }
        },
        status: { version: '0.12.3' }
      });

      const sourceSub = instance.sourceSub;

      expect(sourceSub.value).toBe('fleet-agent : 0.12.3');
      expect(sourceSub.display).toBe('fleet-agent : 0.12.3');
    });

    it('should return empty string when no version or chart information is available', () => {
      instance = new HelmOp({
        spec:   { helm: {} },
        status: {}
      });

      const sourceSub = instance.sourceSub;

      expect(sourceSub.value).toBe('');
      expect(sourceSub.display).toBe('');
    });

    it('should correctly handle missing helm spec', () => {
      instance = new HelmOp({ spec: {}, status: {} });
      const sourceSub = instance.sourceSub;

      expect(sourceSub.value).toBe('');
      expect(sourceSub.display).toBe('');
    });
  });

  describe('isSuseAppCollectionFromUI', () => {
    it('should return true when annotation is set', () => {
      instance = new HelmOp({ metadata: { annotations: { 'catalog.cattle.io/suse-application-collection': 'true' } }, spec: { helm: {} } });

      expect(instance.isSuseAppCollectionFromUI).toBe(true);
    });

    it('should return false when annotation is missing', () => {
      instance = new HelmOp({ metadata: { annotations: {} }, spec: { helm: {} } });

      expect(instance.isSuseAppCollectionFromUI).toBe(false);
    });
  });

  describe('isSuseAppCollection', () => {
    it('should return true even when not Rancher Prime if annotation is set', () => {
      mockIsRancherPrime.mockReturnValue(false);
      instance = new HelmOp({
        metadata: { annotations: { 'catalog.cattle.io/suse-application-collection': 'true' } },
        spec:     { helm: {} }
      });

      expect(instance.isSuseAppCollection).toBe(true);
    });

    it('should return true when annotation is set and Rancher Prime', () => {
      instance = new HelmOp({
        metadata: { annotations: { 'catalog.cattle.io/suse-application-collection': 'true' } },
        spec:     { helm: {} }
      });

      expect(instance.isSuseAppCollection).toBe(true);
    });

    it('should return true when repo URL starts with SUSE_APP_COLLECTION_REPO_URL', () => {
      instance = new HelmOp({
        metadata: {},
        spec:     { helm: { repo: `${ SUSE_APP_COLLECTION_REPO_URL }/my-chart` } }
      });

      expect(instance.isSuseAppCollection).toBe(true);
    });

    it('should return false when no annotation and different repo URL', () => {
      instance = new HelmOp({
        metadata: {},
        spec:     { helm: { repo: 'oci://other-registry.io/charts' } }
      });

      expect(instance.isSuseAppCollection).toBe(false);
    });
  });

  describe('applicationType', () => {
    it('should return "SUSE AppCo" when isSuseAppCollectionFromUI is true', () => {
      instance = new HelmOp({
        metadata: { annotations: { 'catalog.cattle.io/suse-application-collection': 'true' } },
        spec:     { helm: {} },
        kind:     'HelmOp'
      });

      expect(instance.applicationType).toStrictEqual('SUSE AppCo');
    });

    it('should return kind when not SUSE App Collection from UI', () => {
      instance = new HelmOp({
        metadata: {},
        spec:     { helm: {} },
        kind:     'HelmOp'
      });

      expect(instance.applicationType).toStrictEqual('HelmOp');
    });
  });

  describe('applyDefaults', () => {
    interface Data {
      metadata: { namespace?: string };
      spec: { helm?: object, correctDrift?: object };
    }

    const ctx = { rootGetters: { workspace: 'fleet-default' } };

    it('puts a new resource in the header workspace, with drift correction off', () => {
      const data: Data = { metadata: {}, spec: { helm: {} } };

      new HelmOp(data, ctx).applyDefaults();

      expect(data.metadata.namespace).toBe('fleet-default');
      expect(data.spec.correctDrift).toStrictEqual({ enabled: false });
    });

    it('keeps the workspace and drift correction of a cloned resource', () => {
      const correctDrift = { enabled: true, force: true };
      const data: Data = { metadata: { namespace: 'team-a' }, spec: { helm: {}, correctDrift } };

      new HelmOp(data, ctx).applyDefaults();

      expect(data.metadata.namespace).toBe('team-a');
      expect(data.spec.correctDrift).toStrictEqual(correctDrift);
    });
  });

  describe('secret links', () => {
    const helmOp = (spec: object, bundles: object[] = []) => new HelmOp({ metadata: { name: 'app', namespace: 'fleet-default' }, spec }, {
      getters:     { matching: () => bundles },
      rootGetters: {
        'i18n/t':               (key: string) => key,
        'management/schemaFor': () => ({}),
      }
    });

    it('should list its own Helm credentials and the secrets it syncs to its clusters', () => {
      const instance = helmOp({
        helmSecretName:      'helm',
        downstreamResources: [{ kind: 'Secret', name: 'pull' }, { kind: 'ConfigMap', name: 'config' }, { kind: 'Secret', name: 'pull' }]
      });

      expect(instance.secretReferences).toStrictEqual([
        { labelKey: 'fleet.helmOp.auth.helm', name: 'helm' },
        { labelKey: 'fleet.secrets.reference.synced', name: 'pull' },
      ]);
    });

    it('should list the secrets of its workspace it reads Helm values from', () => {
      const instance = helmOp({
        helmSecretName: 'helm',
        helm:           {
          valuesFrom: [
            { secretKeyRef: { name: 'values', key: 'values.yaml' } },
            {
              secretKeyRef: {
                name: 'more-values', namespace: 'fleet-default', key: 'values.yaml'
              }
            },
            { secretKeyRef: { name: 'values', key: 'other.yaml' } },
            {
              secretKeyRef: {
                name: 'elsewhere', namespace: 'other', key: 'values.yaml'
              }
            },
            { configMapKeyRef: { name: 'config', key: 'values.yaml' } },
          ]
        }
      });

      expect(instance.details).toStrictEqual([
        {
          label: 'fleet.helmOp.auth.helm', content: 'helm', to: secretLocation('helm')
        },
        {
          label: 'fleet.helmOp.values.valuesFrom.selectLabel', content: 'values', to: secretLocation('values')
        },
        {
          label: 'fleet.helmOp.values.valuesFrom.selectLabel', content: 'more-values', to: secretLocation('more-values')
        },
      ]);
    });

    it('should show the Policy default its Bundle records when it names none', () => {
      const instance = helmOp({}, [{ spec: { helmOpOptions: { helmOpSecretName: 'default' } } }]);

      expect(instance.details).toStrictEqual([
        {
          label: 'fleet.helmOp.auth.helm', content: 'default', to: secretLocation('default')
        }
      ]);
    });

    it('should name no secret when it uses none', () => {
      expect(helmOp({}, [{ spec: { helmOpOptions: {} } }]).details).toStrictEqual([]);
    });
  });
});
