import Namespace from '@shell/models/namespace';
import { PROJECT, RESOURCE_QUOTA, SYSTEM_NAMESPACE, SYSTEM_PROJECT } from '@shell/config/labels-annotations';
import SYSTEM_NAMESPACES from '@shell/config/system-namespaces';
import { LOCAL_CLUSTER } from '@shell/config/types';
import { NAME as MANAGER } from '@shell/config/product/manager';
import { NAME as EXPLORER } from '@shell/config/product/explorer';
import sideNavService from '@shell/components/nav/TopLevelMenu.helper';

jest.mock('@shell/components/nav/TopLevelMenu.helper', () => ({
  __esModule: true,
  default:    { helper: { clustersLocal: [] } },
}));

describe('class Namespace', () => {
  describe('checking if isSystem', () => {
    it.each([
      ['whatever1', SYSTEM_NAMESPACE, true],
      ['whatever2', 'any-annotation', false],
      ['whatever3', '', false]
    ])('should return true if it has the correct annotation', (name, annotation, expectation) => {
      const namespace = new Namespace({});

      const metadata: { name: string, annotations?: Record<string, string> } = { ...namespace.metadata, name };

      if (annotation) {
        metadata.annotations = { [annotation]: 'true' };
      }

      namespace.metadata = metadata;

      expect(namespace.isSystem).toBe(expectation);
    });

    const assertionsArr = [];

    SYSTEM_NAMESPACES.forEach((ns) => {
      assertionsArr.push([ns, true]);
    });

    assertionsArr.push(['c-whatever-system', false]);
    assertionsArr.push(['cattle-whatever', false]);
    assertionsArr.push(['k3k-system', true]);
    assertionsArr.push(['cert-manager', true]);
    assertionsArr.push(['', false]);

    it.each(assertionsArr)('should return true if it belongs to the curated list of namespaces', (name, expectation) => {
      const namespace = new Namespace({});

      namespace.metadata = { ...namespace.metadata, name };

      expect(namespace.isSystem).toBe(expectation);
    });

    it.each([
      ['cattle-c-whatever-system', true],
      ['cattle-whatever', false],
      ['c-whatever-system', false]
    ])('should return true if starts with "cattle-" end with "-system', (name, expectation) => {
      const namespace = new Namespace({});

      namespace.metadata = { ...namespace.metadata, name };

      expect(namespace.isSystem).toBe(expectation);
    });

    it.each([
      ['true', undefined, true],
      ['true', { isSystem: false }, true],
      ['false', { isSystem: true }, false],
      ['false', undefined, false],
      [undefined, { isSystem: true }, true],
      [undefined, { isSystem: false }, false],
      [undefined, undefined, false],
    ])('given System project label %p and project %p, should return %p', (label, project, expectation) => {
      const namespace = new Namespace({ metadata: { name: 'whatever', labels: label === undefined ? {} : { [SYSTEM_PROJECT]: label } } });

      jest.spyOn(namespace, 'project', 'get').mockReturnValue(project);

      expect(namespace.isSystem).toBe(expectation);
    });
  });

  it.todo('should check if isFleetManaged');

  describe('checking if isObscure', () => {
    it.each([
      ['c-whatever-system', 'management.cattle.io/system-namespace', true],
      ['p-whatever', SYSTEM_NAMESPACE, true],
      ['p-whatever', '', false],
      ['', '', false]
    ])('should return a value if is system AND has the correct prefix', (name, annotation, expectation) => {
      const namespace = new Namespace({});

      const metadata: { name: string, annotations?: Record<string, string> } = { ...namespace.metadata, name };

      if (annotation) {
        metadata.annotations = { [annotation]: 'true' };
      }

      namespace.metadata = metadata;

      expect(namespace.isObscure).toBe(expectation);
    });

    it.each([
      ['c-abc', true],
      ['p-abc', true],
      ['local-p-abc', true],
      ['local-team-a', true],
      ['user-abc', true],
      ['u-abc', true],
      ['m-abc', true],
      ['local', true],
      ['localtest', false],
      // A system namespace named `local-...` can't be told apart from a project's own namespace
      ['local-path-storage', true],
      ['abc-u-', false],
    ])('given system namespace %p, should return %p', (name, expectation) => {
      const namespace = new Namespace({ metadata: { name, annotations: { [SYSTEM_NAMESPACE]: 'true' } } });

      expect(namespace.isObscure).toBe(expectation);
    });

    it.each([
      'u-abc',
      'm-abc',
      'local',
    ])('given non-system namespace %p, should return false', (name) => {
      const namespace = new Namespace({ metadata: { name } });

      expect(namespace.isObscure).toBe(false);
    });

    it('should return true for a System project namespace with an obscure prefix', () => {
      const namespace = new Namespace({ metadata: { name: 'p-abc', labels: { [SYSTEM_PROJECT]: 'true' } } });

      expect(namespace.isObscure).toBe(true);
    });
  });

  // The example namespaces in https://github.com/rancher/rancher/issues/52858#issuecomment-7161814942, which steve's classification
  // is checked against. Rows that differ from the comment's table say why
  describe('classification of the rancher/rancher#52858 example namespaces', () => {
    const SYSTEM_PROJECT_ID = 'local:p-system';
    const USER_PROJECT_ID = 'local:p-user';
    const projects: Record<string, { isSystem: boolean }> = {
      [SYSTEM_PROJECT_ID]: { isSystem: true },
      [USER_PROJECT_ID]:   { isSystem: false },
    };
    const systemAnnotation = (value: string) => ({ [SYSTEM_NAMESPACE]: value });
    const inProject = (projectId: string) => ({ [PROJECT]: projectId });

    it.each([
      ['kube-system', true, false, {}, {}],
      ['kube-system-backup', false, false, {}, {}],
      ['cattle-fleet-system', true, false, {}, {}],
      ['cattle-test', false, false, {}, {}],
      ['test-system', false, false, {}, {}],
      ['test-sys-anno', true, false, systemAnnotation('true'), {}],
      ['test-sys-anno-false', false, false, systemAnnotation('false'), {}],
      ['test-sys-anno-caps', false, false, systemAnnotation('True'), {}],
      ['test-sys-project', true, false, inProject(SYSTEM_PROJECT_ID), {}],
      ['test-user-project', false, false, inProject(USER_PROJECT_ID), {}],
      ['test-missing-project', false, false, inProject('local:p-doesnotexist'), {}],
      ['c-test1', false, false, {}, {}],
      ['c-test2', true, true, systemAnnotation('true'), {}],
      ['p-test1', true, true, inProject(SYSTEM_PROJECT_ID), {}],
      ['p-test2', false, false, inProject(USER_PROJECT_ID), {}],
      ['user-test1', true, true, systemAnnotation('true'), {}],
      // The comment's table has this as not obscure: `u-` wasn't an obscure prefix (rancher/dashboard#18695)
      ['u-test1', true, true, systemAnnotation('true'), {}],
      ['u-test2', false, false, {}, {}],
      ['local-path-storage', false, false, {}, {}],
      // The comment's table has this as obscure: `local` is now an exact name or a `local-` prefix, not a plain `local` prefix
      ['localtest', true, false, inProject(SYSTEM_PROJECT_ID), {}],
      ['test-c-ns', true, false, systemAnnotation('true'), {}],
      // Not in the comment's table
      ['local', true, true, systemAnnotation('true'), {}],
      // A project's namespace in the local cluster, as Rancher creates it, for a generated and a custom project name
      ['local-p-test1', true, true, systemAnnotation('true'), {}],
      ['local-team-a', true, true, systemAnnotation('true'), {}],
      ['m-test1', true, true, systemAnnotation('true'), {}],
      ['test-label-true', true, false, {}, { [SYSTEM_PROJECT]: 'true' }],
      ['test-label-false', false, false, inProject(SYSTEM_PROJECT_ID), { [SYSTEM_PROJECT]: 'false' }],
    ])('given %p, should be system %p and obscure %p', (name, isSystem, isObscure, annotations: Record<string, string>, labels) => {
      const namespace = new Namespace({
        metadata: {
          name, annotations, labels
        }
      });

      jest.spyOn(namespace, 'project', 'get').mockReturnValue(projects[annotations[PROJECT]]);

      expect({ isSystem: namespace.isSystem, isObscure: namespace.isObscure }).toStrictEqual({ isSystem, isObscure });
    });
  });

  it.each([
    ['foo:bar', 'bar'],
    ['', null]
  ])('given %p annotation, projectId should be %p', (value, result) => {
    const namespace = new Namespace({});

    namespace.metadata = { name: '', annotations: { 'field.cattle.io/projectId': value } };

    expect(namespace.projectId).toBe(result);
  });

  it.todo('should return the project');

  describe('handling groupById', () => {
    it('should return the groupById if have project id', () => {
      const namespace = new Namespace({});

      jest.spyOn(namespace, 'project', 'get').mockReturnValue({
        id:   'mock-project-id',
        type: 'project',
        name: 'mock-project',
      });

      expect(namespace.groupById).toStrictEqual('mock-project-id');
    });

    it('should return the groupById if project id undefined', () => {
      const t = jest.fn(() => 'Not in a Project');
      const ctx = { rootGetters: { 'i18n/t': t } };
      const namespace = new Namespace({}, ctx);

      jest.spyOn(namespace, 'project', 'get').mockReturnValue({});

      expect(namespace.groupById).toStrictEqual('Not in a Project');
    });
  });

  it.todo('should return the project name with i18n');
  it.todo('should return the projectNameSort');
  it.todo('should check if istioInstalled');
  it.todo('should check if injectionEnabled');

  describe('handling Istio  labels', () => {
    const save = jest.fn();

    it.each([
      { metadata: { name: '', labels: { 'istio-injection': 'whatever' } }, save },
      [{ metadata: { name: '', labels: { 'istio-injection': 'whatever' } }, save }],
    ])('should handle both data as list and single object and save', (data) => {
      const namespace = new Namespace({});

      namespace.enableAutoInjection(data as unknown as Namespace);

      expect(save).toHaveBeenCalledWith();
    });

    it('should add auto injection label as enable', () => {
      const data = { metadata: { name: '', labels: { 'istio-injection': 'whatever' } }, save };
      const namespace = new Namespace({});

      namespace.enableAutoInjection(data as unknown as Namespace);

      expect(data.metadata!.labels['istio-injection']).toBe('enabled');
    });

    it('should remove label on disable', () => {
      const data = { metadata: { name: '', labels: { 'istio-injection': 'whatever' } }, save };
      const namespace = new Namespace({});

      namespace.enableAutoInjection(data as unknown as Namespace, false);

      expect(data.metadata!.labels['istio-injection']).toBeUndefined();
    });
  });

  it.todo('should disableAutoInjection');
  it.todo('should check if confirmRemove');

  describe('move action availability', () => {
    const SteveModelProto = Object.getPrototypeOf(Namespace.prototype);

    const makeNamespace = ({ canUpdate }: { canUpdate: boolean }) => {
      const namespace = new Namespace({});

      jest.spyOn(namespace, '$rootGetters', 'get').mockReturnValue({
        isRancher:       true,
        isSingleProduct: false,
        'i18n/t':        (key: string) => key,
      });
      Object.defineProperty(namespace, 'istioInstalled', { get: () => false, configurable: true });
      Object.defineProperty(namespace, 'canUpdate', { get: () => canUpdate, configurable: true });
      jest.spyOn(SteveModelProto, '_availableActions', 'get').mockReturnValue([]);

      return namespace;
    };

    it('should include the move action when user can update the namespace', () => {
      const namespace = makeNamespace({ canUpdate: true });

      const moveAction = namespace.availableActions.find((a: any) => a.action === 'move');

      expect(moveAction).toBeDefined();
      expect(moveAction?.enabled).toBe(true);
    });

    it('should exclude the move action when user cannot update the namespace', () => {
      const namespace = makeNamespace({ canUpdate: false });

      const moveAction = namespace.availableActions.find((a: any) => a.action === 'move');

      expect(moveAction).toBeUndefined();
    });
  });

  describe('handling listLocation', () => {
    it.each([
      ['c-cluster-product-projectsnamespaces', true],
      ['c-cluster-product-resource', false],
    ])('should return the name %p if is Rancher (%p)', (name, isRancher) => {
      const namespace = new Namespace({});

      jest.spyOn(namespace, '$rootGetters', 'get').mockReturnValue({
        isRancher,
        currentProduct: { inStore: '' }
      });

      expect(namespace.listLocation.name).toBe(name);
    });

    it('should route to local cluster explorer when in manager product', () => {
      const namespace = new Namespace({});

      jest.spyOn(namespace, '$rootGetters', 'get').mockReturnValue({
        isRancher:      true,
        productId:      MANAGER,
        clusterId:      '_',
        currentProduct: { inStore: '' },
      });

      expect(namespace.listLocation.params.cluster).toBe(LOCAL_CLUSTER);
      expect(namespace.listLocation.params.product).toBe(EXPLORER);
    });

    it('should use current cluster and always use explorer product when not in manager', () => {
      const namespace = new Namespace({});

      jest.spyOn(namespace, '$rootGetters', 'get').mockReturnValue({
        isRancher:      true,
        productId:      EXPLORER,
        clusterId:      'c-abc',
        currentProduct: { inStore: '' },
      });

      expect(namespace.listLocation.params.cluster).toBe('c-abc');
      expect(namespace.listLocation.params.product).toBe(EXPLORER);
    });
  });

  describe('handling _detailLocation', () => {
    const mockDetailLocation = (namespace: any, overrides: Record<string, any>) => {
      jest.spyOn(namespace, '$rootGetters', 'get').mockReturnValue(overrides);
      jest.spyOn(namespace, '$getters', 'get').mockReturnValue({ schemaFor: () => ({ attributes: { namespaced: false } }) });
      Object.defineProperty(namespace, 'isProdRegistrationV2TopLevelProductResoure', { get: () => false });
    };

    it('should route to local cluster explorer when in manager product', () => {
      const namespace = new Namespace({});

      mockDetailLocation(namespace, { productId: MANAGER, clusterId: '_' });

      const loc = namespace._detailLocation;

      expect(loc.params.cluster).toBe(LOCAL_CLUSTER);
      expect(loc.params.product).toBe(EXPLORER);
    });

    it('should use current cluster and product when not in manager product', () => {
      const namespace = new Namespace({});

      mockDetailLocation(namespace, { productId: EXPLORER, clusterId: 'c-abc' });

      const loc = namespace._detailLocation;

      expect(loc.params.cluster).toBe('c-abc');
      expect(loc.params.product).toBe(EXPLORER);
    });
  });
  describe('resourceQuota', () => {
    it('should return the parsed resourceQuota annotation', () => {
      const namespace = new Namespace({ metadata: { annotations: { [RESOURCE_QUOTA]: '{"limit":{"limitsCpu":"500m"}}' } } });

      expect(namespace.resourceQuota).toStrictEqual({ limit: { limitsCpu: '500m' } });
    });

    it.each([
      ['there are no annotations', undefined],
      ['the annotation is missing', {}],
      ['the annotation is malformed JSON', { [RESOURCE_QUOTA]: '{"limit":{"limitsCpu":"500m"\'' }],
      ['the annotation is JSON null', { [RESOURCE_QUOTA]: 'null' }],
      ['the annotation is a JSON array', { [RESOURCE_QUOTA]: '[]' }],
    ])('should return an empty limit when %s', (_, annotations) => {
      const namespace = new Namespace({ metadata: { annotations } });

      expect(namespace.resourceQuota).toStrictEqual({ limit: {} });
    });
  });

  describe('hasInvalidResourceQuota', () => {
    it.each([
      [false, 'there are no annotations', undefined],
      [false, 'the annotation is missing', {}],
      [false, 'the annotation is valid', { [RESOURCE_QUOTA]: '{"limit":{"limitsCpu":"500m"}}' }],
      [true, 'the annotation is malformed JSON', { [RESOURCE_QUOTA]: '{"limit":{"limitsCpu":"500m"\'' }],
      [true, 'the annotation is JSON null', { [RESOURCE_QUOTA]: 'null' }],
      [true, 'the annotation is a JSON array', { [RESOURCE_QUOTA]: '[]' }],
    ])('should return %p when %s', (expected, _, annotations) => {
      const namespace = new Namespace({ metadata: { annotations } });

      expect(namespace.hasInvalidResourceQuota).toBe(expected);
    });
  });

  it.todo('should set the resourceQuota as reactive Vue property');
  it.todo('should reset project with cleanForNew');

  describe('hideDetailLocation', () => {
    it('should not throw when currentProduct is undefined', () => {
      const namespace = new Namespace({});

      jest.spyOn(namespace, '$rootGetters', 'get').mockReturnValue({ currentProduct: undefined });

      expect(() => namespace.hideDetailLocation).not.toThrow();
      expect(namespace.hideDetailLocation).toBe(true);
    });
  });

  describe('glance', () => {
    it('should return projectGlance instead of namespace when namespace is in a project', () => {
      const t = jest.fn((key) => key);
      const ctx = { rootGetters: { 'i18n/t': t } };
      const namespace = new Namespace({}, ctx);

      const project = {
        detailLocation: 'project-detail',
        nameDisplay:    'My Project',
      };

      jest.spyOn(namespace, 'project', 'get').mockReturnValue(project);
      Object.defineProperty(namespace, '_glance', { get: jest.fn(() => [{ name: 'namespace' }, { name: 'other' }]) });

      const result = namespace.glance;

      expect(result).toHaveLength(2);
      expect(result[0].name).toBe('project');
      expect(result[0].label).toBe('component.resource.detail.glance.project');
      expect(result[0].formatter).toBe('Link');
      expect(result[0].formatterOpts?.to).toBe('project-detail');
      expect(result[0].content).toBe('My Project');
      expect(result[1].name).toBe('other');
    });

    it('should remove namespace from glance when namespace is not in a project', () => {
      const namespace = new Namespace({});

      jest.spyOn(namespace, 'project', 'get').mockReturnValue(null);
      jest.spyOn(namespace, '$rootGetters', 'get').mockReturnValue({ productId: EXPLORER });
      Object.defineProperty(namespace, '_glance', { get: jest.fn(() => [{ name: 'namespace' }, { name: 'other' }]) });

      const result = namespace.glance;

      expect(result).toHaveLength(1);
      expect(result[0].name).toBe('other');
    });

    it('should remove type Link formatter when in manager product without local cluster access', () => {
      const namespace = new Namespace({});

      sideNavService.helper.clustersLocal.length = 0;

      jest.spyOn(namespace, 'project', 'get').mockReturnValue(null);
      jest.spyOn(namespace, '$rootGetters', 'get').mockReturnValue({ productId: MANAGER });
      Object.defineProperty(namespace, '_glance', {
        get: jest.fn(() => [
          {
            name: 'type', formatter: 'Link', formatterOpts: { to: {}, row: {} }
          },
          { name: 'other' },
        ])
      });

      const result = namespace.glance;
      const typeItem = result.find((item: any) => item.name === 'type');

      expect(typeItem).toBeDefined();
      expect(typeItem?.formatter).toBeUndefined();
      expect(typeItem?.formatterOpts).toBeUndefined();
    });

    it('should keep type Link formatter when in manager product with local cluster access', () => {
      const namespace = new Namespace({});

      sideNavService.helper.clustersLocal.length = 0;
      sideNavService.helper.clustersLocal.push({ id: LOCAL_CLUSTER } as any);

      jest.spyOn(namespace, 'project', 'get').mockReturnValue(null);
      jest.spyOn(namespace, '$rootGetters', 'get').mockReturnValue({ productId: MANAGER });
      Object.defineProperty(namespace, '_glance', {
        get: jest.fn(() => [
          {
            name: 'type', formatter: 'Link', formatterOpts: { to: {}, row: {} }
          },
          { name: 'other' },
        ])
      });

      const result = namespace.glance;
      const typeItem = result.find((item: any) => item.name === 'type');

      expect(typeItem).toBeDefined();
      expect(typeItem?.formatter).toBe('Link');
      expect(typeItem?.formatterOpts).toBeDefined();
    });

    it('should keep type Link formatter when not in manager product', () => {
      const namespace = new Namespace({});

      jest.spyOn(namespace, 'project', 'get').mockReturnValue(null);
      jest.spyOn(namespace, '$rootGetters', 'get').mockReturnValue({ productId: EXPLORER });
      Object.defineProperty(namespace, '_glance', {
        get: jest.fn(() => [
          {
            name: 'type', formatter: 'Link', formatterOpts: { to: {}, row: {} }
          },
          { name: 'other' },
        ])
      });

      const result = namespace.glance;
      const typeItem = result.find((item: any) => item.name === 'type');

      expect(typeItem).toBeDefined();
      expect(typeItem?.formatter).toBe('Link');
      expect(typeItem?.formatterOpts).toBeDefined();
    });
  });

  describe('projectGlance', () => {
    it('should return undefined if namespace is not in a project', () => {
      const namespace = new Namespace({});

      jest.spyOn(namespace, 'project', 'get').mockReturnValue(null);

      expect(namespace.projectGlance).toBeUndefined();
    });

    it('should return project glance information if namespace is in a project', () => {
      const t = jest.fn((key) => key);
      const ctx = { rootGetters: { 'i18n/t': t } };
      const namespace = new Namespace({}, ctx);

      const project = {
        detailLocation: 'project-detail',
        nameDisplay:    'My Project',
      };

      jest.spyOn(namespace, 'project', 'get').mockReturnValue(project);

      const result = namespace.projectGlance;

      expect(result?.name).toBe('project');
      expect(result?.label).toBe('component.resource.detail.glance.project');
      expect(result?.formatter).toBe('Link');
      expect(result?.formatterOpts.to).toBe('project-detail');
      expect(result?.content).toBe('My Project');
    });
  });
});
