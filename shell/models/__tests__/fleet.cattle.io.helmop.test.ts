import HelmOp from '@shell/models/fleet.cattle.io.helmop.js';
import { SUSE_APP_COLLECTION_REPO_URL } from '@shell/utils/fleet-appco';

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

  describe('secretReferences', () => {
    const helmOp = (spec: object, policies: object[] = []) => new HelmOp({ metadata: { name: 'op', namespace: 'fleet-default' }, spec }, {
      rootGetters: {
        'management/schemaFor': () => ({}),
        'management/all':       () => policies,
      }
    });

    it('should name its own Helm credentials and the secrets it copies to its clusters, in its targets too', () => {
      const instance = helmOp({
        helmSecretName:      'helm-auth',
        downstreamResources: [{ kind: 'Secret', name: 'pull' }, { kind: 'ConfigMap', name: 'not-a-secret' }],
        targets:             [{ downstreamResources: [{ kind: 'Secret', name: 'pull' }] }],
      });

      expect(instance.secretReferences).toStrictEqual([
        { name: 'helm-auth', role: 'helmAuth' },
        { name: 'pull', role: 'downstream' },
      ]);
    });

    // The agent reads valuesFrom on each downstream cluster, where only the copied secrets are
    it('should count valuesFrom only for a secret it copies downstream', () => {
      const instance = helmOp({
        helmSecretName:      'helm-auth',
        downstreamResources: [{ kind: 'Secret', name: 'shipped' }],
        helm:                { valuesFrom: [{ secretKeyRef: { name: 'shipped' } }, { secretKeyRef: { name: 'downstream-only' } }] },
      });

      expect(instance.secretReferences).toStrictEqual([
        { name: 'helm-auth', role: 'helmAuth' },
        { name: 'shipped', role: 'downstream' },
        { name: 'shipped', role: 'values' },
      ]);
    });

    it('should name the Policy default when it names no Helm credentials, the first by Policy name', () => {
      const instance = helmOp({}, [
        { metadata: { name: 'b-policy', namespace: 'fleet-default' }, helmOp: { defaultHelmSecretName: 'later' } },
        { metadata: { name: 'a-policy', namespace: 'fleet-default' }, helmOp: { defaultHelmSecretName: 'first' } },
        { metadata: { name: 'elsewhere', namespace: 'fleet-local' }, helmOp: { defaultHelmSecretName: 'other-workspace' } },
      ]);

      expect(instance.secretReferences).toStrictEqual([{ name: 'first', role: 'helmAuthDefault' }]);
    });

    it('should name nothing without credentials or a Policy default', () => {
      expect(helmOp({}).secretReferences).toStrictEqual([]);
    });
  });
});
