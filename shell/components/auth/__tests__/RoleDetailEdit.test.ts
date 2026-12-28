import { mount, shallowMount } from '@vue/test-utils';
import RoleDetailEdit from '@shell/components/auth/RoleDetailEdit.vue';
import { SUBTYPE_MAPPING } from '@shell/models/management.cattle.io.roletemplate';
import { MANAGEMENT } from '@shell/config/types';
import { _CREATE, _DETAIL, _EDIT, _VIEW } from '@shell/config/query-params';
import CruResource from '@shell/components/CruResource.vue';
import SortableTable from '@shell/components/SortableTable/index.vue';
import { BEFORE_SAVE_HOOKS } from '@shell/mixins/child-hook';

describe('component: RoleDetailEdit', () => {
  it('does not have validation errors when the role has no displayName', () => {
    const role = {
      apiVersion:            'management.cattle.io/v3',
      kind:                  'GlobalRole',
      metadata:              { name: 'global-role-with-inherited' },
      inheritedClusterRoles: ['cluster-admin'],
      rules:                 [{
        verbs:     ['get', 'list'],
        resources: ['pods'],
        apiGroups: ['']
      }],
      subtype: SUBTYPE_MAPPING.GLOBAL.id
    };
    const wrapper = mount(RoleDetailEdit, {
      props: { value: role },

      global: {
        mocks: {
          $fetchState: { pending: false },
          $route:      { name: 'anything' },
          $store:      {
            dispatch: jest.fn(),
            getters:  {
              currentStore:           () => 'store',
              'i18n/t':               jest.fn(),
              'store/schemaFor':      jest.fn(),
              'store/customisation/': jest.fn()
            }
          }
        },

        stubs: {
          CruResource: { template: '<div><slot></slot></div>' },
          Tab:         { template: '<div><slot></slot></div>' },
        },
      },
    });

    expect((wrapper.vm as any).fvFormIsValid).toBe(true);
  });

  it.each([
    [['*']],
    [['create', 'delete', 'get', 'list', 'patch', 'update', 'watch']],
  ])('should display the verbs %p', (verbs: string[]) => {
    const wrapper = mount(RoleDetailEdit, {
      props: {
        value: {
          rules:    [{ verbs }],
          subtype:  'GLOBAL',
          metadata: { name: 'global-role-with-inherited' },
        },
      },

      global: {
        mocks: {
          $fetchState: { pending: false },
          $route:      { name: 'anything' },
          $store:      {
            dispatch: jest.fn(),
            getters:  {
              currentStore:           () => 'store',
              'i18n/t':               jest.fn(),
              'store/schemaFor':      jest.fn(),
              'store/customisation/': jest.fn()
            }
          }
        },

        stubs: {
          CruResource: { template: '<div><slot></slot></div>' },
          Tab:         { template: '<div><slot></slot></div>' },
        },
      },
    });

    expect(wrapper.vm.value.rules[0].verbs).toStrictEqual(verbs);
  });

  it.each([
    'pods/exec',
    'pods/log',
    'pods/status',
  ])('should offer the %p resource in the core API group', (resourceName: string) => {
    const wrapper = shallowMount(RoleDetailEdit, {
      props: {
        value: {
          type:     SUBTYPE_MAPPING.NAMESPACE.type,
          rules:    [{ verbs: ['get'] }],
          subtype:  SUBTYPE_MAPPING.NAMESPACE.id,
          metadata: { name: 'project-role' },
        },
      },

      global: {
        mocks: {
          $fetchState: { pending: false },
          $route:      { name: 'anything' },
          $store:      {
            dispatch: jest.fn(),
            getters:  {
              currentStore:           () => 'store',
              'i18n/t':               jest.fn(),
              'store/schemaFor':      jest.fn(),
              'store/customisation/': jest.fn()
            }
          }
        },
      },
    });
    const matchingValues = (wrapper.vm as any).resourceOptions
      .map((option: any) => option.value)
      .filter((value: any) => value?.resourceName === resourceName);

    expect(matchingValues).toStrictEqual([{ resourceName, apiGroupValue: '' }]);
  });

  it('should not stop CruResource offering YAML when creating a role', () => {
    const wrapper = shallowMount(RoleDetailEdit, {
      props: {
        mode:  _CREATE,
        value: {
          type:     MANAGEMENT.GLOBAL_ROLE,
          rules:    [],
          subtype:  SUBTYPE_MAPPING.GLOBAL.id,
          metadata: { name: '' },
        },
      },

      global: {
        mocks: {
          $fetchState: { pending: false },
          $route:      { name: 'anything', query: {} },
          $store:      {
            dispatch: jest.fn(),
            getters:  {
              currentStore:           () => 'store',
              'i18n/t':               jest.fn(),
              'store/schemaFor':      jest.fn(),
              'store/customisation/': jest.fn()
            }
          }
        },
      },
    });

    expect(wrapper.findComponent(CruResource).props('canYaml')).toBe(true);
  });

  it('should pass its own errors to CruResource when the page passes an errors attribute', async() => {
    const wrapper = shallowMount(RoleDetailEdit, {
      props: {
        value: {
          type:     MANAGEMENT.GLOBAL_ROLE,
          rules:    [],
          subtype:  SUBTYPE_MAPPING.GLOBAL.id,
          metadata: { name: 'global-role' },
        },
      },
      attrs: { errors: [] },

      global: {
        mocks: {
          $fetchState: { pending: false },
          $route:      { name: 'anything', query: {} },
          $store:      {
            dispatch: jest.fn(),
            getters:  {
              currentStore:           () => 'store',
              'i18n/t':               jest.fn(),
              'store/schemaFor':      jest.fn(),
              'store/customisation/': jest.fn()
            }
          }
        },
      },
    });
    const error = { code: 'MissingRequired', fieldName: 'name' };

    wrapper.findComponent(CruResource).vm.$emit('error', [error]);
    await wrapper.vm.$nextTick();

    expect(wrapper.findComponent(CruResource).props('errors')).toStrictEqual([error]);
  });

  it('should send CruResource back to the list it was opened from', () => {
    const wrapper = shallowMount(RoleDetailEdit, {
      props: {
        mode:  _CREATE,
        value: {
          type:     MANAGEMENT.GLOBAL_ROLE,
          rules:    [],
          subtype:  SUBTYPE_MAPPING.GLOBAL.id,
          metadata: { name: '' },
        },
      },
      attrs: { 'done-route': 'somewhere-else' },

      global: {
        mocks: {
          $fetchState: { pending: false },
          $route:      { name: 'c-cluster-auth-roles-resource-create', query: {} },
          $store:      {
            dispatch: jest.fn(),
            getters:  {
              currentStore:           () => 'store',
              'i18n/t':               jest.fn(),
              'store/schemaFor':      jest.fn(),
              'store/customisation/': jest.fn()
            }
          }
        },
      },
    });

    expect(wrapper.findComponent(CruResource).props('doneRoute')).toBe('c-cluster-auth-roles-resource');
  });

  it('should pass applyHooks to CruResource so default role changes apply before previewing YAML', async() => {
    const value: Record<string, any> = {
      type:     MANAGEMENT.ROLE_TEMPLATE,
      rules:    [],
      subtype:  SUBTYPE_MAPPING.CLUSTER.id,
      metadata: { name: '' },
    };
    const wrapper = shallowMount(RoleDetailEdit, {
      props:  { mode: _CREATE, value },
      global: {
        mocks: {
          $fetchState: { pending: false },
          $route:      { name: 'anything', query: {} },
          $store:      {
            dispatch: jest.fn(),
            getters:  {
              currentStore:           () => 'store',
              'i18n/t':               jest.fn(),
              'store/schemaFor':      jest.fn(),
              'store/customisation/': jest.fn()
            }
          }
        },
      },
    });

    (wrapper.vm as any).defaultValue = true;
    const applyHooks = wrapper.findComponent(CruResource).props('applyHooks') as (event: string) => Promise<void>;

    await applyHooks('_beforeSaveHooks');

    expect(value.clusterCreatorDefault).toBe(true);
  });

  it('should not set an undefined property when running before-save hooks on an RBAC role', async() => {
    const value: Record<string, any> = {
      type:     SUBTYPE_MAPPING.RBAC_ROLE.type,
      rules:    [],
      subtype:  SUBTYPE_MAPPING.RBAC_ROLE.id,
      metadata: { name: '' },
    };
    const wrapper = shallowMount(RoleDetailEdit, {
      props:  { mode: _CREATE, value },
      global: {
        mocks: {
          $fetchState: { pending: false },
          $route:      { name: 'anything', query: {} },
          $store:      {
            dispatch: jest.fn(),
            getters:  {
              currentStore:           () => 'store',
              'i18n/t':               jest.fn(),
              'store/schemaFor':      jest.fn(),
              'store/customisation/': jest.fn()
            }
          }
        },
      },
    });

    const applyHooks = wrapper.findComponent(CruResource).props('applyHooks') as (event: string) => Promise<void>;

    await applyHooks('_beforeSaveHooks');

    expect(value).not.toHaveProperty('undefined');
  });

  it('should not pass the model\'s name error to CruResource when opening a new RBAC role', async() => {
    const nameRequired = '"Name" is required';
    const value = {
      type:                   SUBTYPE_MAPPING.RBAC_ROLE.type,
      rules:                  [],
      subtype:                SUBTYPE_MAPPING.RBAC_ROLE.id,
      metadata:               { name: '' },
      modelValidationRules:   [{ path: 'name', rules: [() => nameRequired] }],
      customValidationErrors: (_: unknown, ignorePaths: string[] = []) => (ignorePaths.includes('name') ? [] : [nameRequired]),
    };
    const wrapper = shallowMount(RoleDetailEdit, {
      props:  { mode: _CREATE, value },
      global: {
        renderStubDefaultSlot: true,
        mocks:                 {
          $fetchState: { pending: false },
          $route:      { name: 'anything', query: {} },
          $store:      {
            dispatch: jest.fn(),
            getters:  {
              currentStore:           () => 'store',
              'i18n/t':               jest.fn(),
              'store/schemaFor':      jest.fn(),
              'store/customisation/': jest.fn()
            }
          }
        },
      },
    });

    await wrapper.vm.$nextTick();

    expect(wrapper.findComponent(CruResource).props('errors')).toStrictEqual([]);
  });

  describe('resource names', () => {
    const FIELD = '[data-testid="grant-resources-resource-names0"]';

    const createOptions = (props: { value: Record<string, any>, [key: string]: any }, getters = {}) => ({
      props,
      global: {
        mocks: {
          $fetchState: { pending: false },
          $route:      { name: 'anything', query: {} },
          $store:      {
            dispatch: jest.fn(),
            getters:  {
              currentStore:           () => 'store',
              'i18n/t':               jest.fn(),
              'store/schemaFor':      jest.fn(),
              'store/customisation/': jest.fn(),
              ...getters
            }
          }
        },
      },
    });

    const createForm = (resourceNames?: string[], value = {}) => {
      const rule: Record<string, any> = {
        verbs: ['get'], resources: ['secrets'], apiGroups: [''], resourceNames
      };
      const options = createOptions({
        mode:  _EDIT,
        value: {
          type:     MANAGEMENT.ROLE_TEMPLATE,
          rules:    [rule],
          subtype:  SUBTYPE_MAPPING.CLUSTER.id,
          metadata: { name: 'cluster-role' },
          ...value
        }
      });
      const wrapper = mount(RoleDetailEdit, {
        ...options,
        global: {
          ...options.global,
          stubs: {
            CruResource:       { template: '<div><slot></slot></div>' },
            Tab:               { template: '<div><slot></slot></div>' },
            NameNsDescription: true,
          },
        }
      });

      return { wrapper, rule };
    };

    it('should show the names a role and the roles it inherits are limited to', () => {
      const inherited = {
        nameDisplay: 'Inherited',
        rules:       [{
          verbs: ['get'], resources: ['configmaps'], resourceNames: ['ca', 'settings']
        }]
      };
      const options = createOptions({
        as:    _DETAIL,
        value: {
          type:              MANAGEMENT.ROLE_TEMPLATE,
          subtype:           SUBTYPE_MAPPING.CLUSTER.id,
          metadata:          { name: 'cluster-role' },
          roleTemplateNames: ['inherited'],
          rules:             [
            {
              verbs: ['get'], resources: ['clusters'], resourceNames: ['local']
            },
            { verbs: ['get'], resources: ['nodes'] },
          ],
        }
      }, { 'management/byId': () => inherited });
      const wrapper = shallowMount(RoleDetailEdit, { ...options, global: { ...options.global, renderStubDefaultSlot: true } });
      const [own, fromInherited] = wrapper.findAllComponents(SortableTable);

      expect(own.props('rows').map((row: any) => row.resourceNames)).toStrictEqual([['local'], []]);
      expect(fromInherited.props('rows').map((row: any) => row.resourceNames)).toStrictEqual([['ca', 'settings']]);
      expect(own.props('headers')).toContainEqual({
        name: 'resourceNames', labelKey: 'tableHeaders.resourceNames', value: 'resourceNames', formatter: 'list'
      });
    });

    it('should show every name a rule already has', () => {
      const { wrapper } = createForm(['ca', 'settings']);

      expect((wrapper.find(FIELD).element as HTMLInputElement).value).toBe('ca,settings');
    });

    it.each([
      ['one name', 'ca', ['ca']],
      ['several names', 'ca, settings', ['ca', 'settings']],
      ['blanks between and after the names', ' ca ,, settings, ', ['ca', 'settings']],
      ['only blanks', ' , ', []],
      ['nothing', '', []],
    ])('should save %s', async(_, typed, expected) => {
      const { wrapper, rule } = createForm(['local']);
      const input = wrapper.find(FIELD);

      await input.setValue(typed);

      expect((input.element as HTMLInputElement).value).toBe(typed);

      await (wrapper.vm as any).applyHooks(BEFORE_SAVE_HOOKS);

      expect(rule.resourceNames).toStrictEqual(expected);
    });

    it('should have no names as soon as the field is cleared, so the rule can have a Non-Resource URL', async() => {
      const { wrapper, rule } = createForm(['ca']);

      await wrapper.find(FIELD).setValue('');

      expect(rule.resourceNames).toStrictEqual([]);
    });

    it.each([
      ['names', ['ca', 'a,b']],
      ['no names', undefined],
    ])('should not change a rule with %s that was not edited', async(_, resourceNames) => {
      const { wrapper, rule } = createForm(resourceNames);

      await (wrapper.vm as any).applyHooks(BEFORE_SAVE_HOOKS);

      expect(rule.resourceNames).toStrictEqual(resourceNames);
    });

    it('should only change the names of its own rule', async() => {
      const rules = ['secrets', 'configmaps'].map((resource): Record<string, any> => ({
        verbs: ['get'], resources: [resource], resourceNames: []
      }));
      const { wrapper } = createForm([], { rules });

      await wrapper.find('[data-testid="grant-resources-resource-names1"]').setValue('settings');

      expect(rules.map((rule) => rule.resourceNames)).toStrictEqual([[], ['settings']]);
    });

    it('should name the field for assistive technology', () => {
      const { wrapper } = createForm();

      expect(wrapper.find(FIELD).attributes('aria-label')).toBe('%rbac.roletemplate.tabs.grantResources.tableHeaders.resourceNames%');
    });

    it.each([
      ['be disabled for a built-in role', { builtin: true }, _EDIT, true],
      ['be disabled when only viewing a role', {}, _VIEW, true],
      ['be enabled for a role that is not built-in', {}, _EDIT, false],
    ])('should %s', async(_, value, mode, disabled) => {
      const { wrapper } = createForm(['ca'], value);

      await wrapper.setProps({ mode });

      expect((wrapper.find(FIELD).element as HTMLInputElement).disabled).toBe(disabled);
    });
  });

  describe('resourceOptions', () => {
    const createWrapper = () => mount(RoleDetailEdit, {
      props: {
        value: {
          type:     MANAGEMENT.GLOBAL_ROLE,
          rules:    [],
          subtype:  SUBTYPE_MAPPING.GLOBAL.id,
          metadata: { name: 'global-role' },
        },
      },

      global: {
        mocks: {
          $fetchState: { pending: false },
          $route:      { name: 'anything' },
          $store:      {
            dispatch: jest.fn(),
            getters:  {
              currentStore:           () => 'store',
              'i18n/t':               jest.fn(),
              'store/schemaFor':      jest.fn(),
              'store/customisation/': jest.fn()
            }
          }
        },

        stubs: {
          CruResource: { template: '<div><slot></slot></div>' },
          Tab:         { template: '<div><slot></slot></div>' },
        },
      },
    });

    const optionValues = (wrapper: any) => wrapper.vm.resourceOptions
      .filter((option: any) => option.kind !== 'group' && typeof option.value === 'object')
      .map((option: any) => option.value);

    it.each([
      ['', 'nodes'],
      ['', 'endpoints'],
      ['storage.k8s.io', 'csistoragecapacities'],
    ])('should offer resource with apiGroup %p and name %p', (apiGroupValue: string, resourceName: string) => {
      const wrapper = createWrapper();

      expect(optionValues(wrapper)).toContainEqual({ resourceName, apiGroupValue });
    });

    it.each([
      ['', 'node'],
      ['io.k8s.api.discovery', 'endpoints'],
      ['storage.k8s.io', 'csistoragecapacitys'],
    ])('should not offer invalid resource with apiGroup %p and name %p', (apiGroupValue: string, resourceName: string) => {
      const wrapper = createWrapper();

      expect(optionValues(wrapper)).not.toContainEqual({ resourceName, apiGroupValue });
    });

    it('should offer Policies in place of GitRepoRestrictions for fleet.cattle.io', () => {
      const values = optionValues(createWrapper());

      expect(values).toContainEqual({ resourceName: 'policies', apiGroupValue: 'fleet.cattle.io' });
      expect(values).not.toContainEqual({ resourceName: 'gitreporestrictions', apiGroupValue: 'fleet.cattle.io' });
    });
  });

  describe('grant resources column headers', () => {
    const mountGrantResources = (mode: string, valueOverrides: Record<string, any> = {}) => mount(RoleDetailEdit, {
      props: {
        mode,
        value: {
          type:  MANAGEMENT.GLOBAL_ROLE,
          rules: [{
            verbs:     ['get'],
            resources: ['pods'],
            apiGroups: ['']
          }],
          subtype:  SUBTYPE_MAPPING.GLOBAL.id,
          metadata: { name: 'test-role' },
          builtin:  false,
          ...valueOverrides,
        },
      },
      global: {
        mocks: {
          $fetchState: { pending: false },
          $route:      { name: 'anything' },
          $store:      {
            dispatch: jest.fn(),
            getters:  {
              currentStore:           () => 'store',
              'i18n/t':               jest.fn((key: string) => key),
              'store/schemaFor':      jest.fn(),
              'store/customisation/': jest.fn()
            }
          }
        },
        stubs: {
          CruResource:       { template: '<div><slot></slot></div>' },
          Tab:               { template: '<div><slot></slot></div>' },
          NameNsDescription: true,
        },
      },
    });

    it('wraps column headers in a dedicated grid container without hide-remove when editable', () => {
      const wrapper = mountGrantResources(_CREATE);
      const headers = wrapper.find('.column-headers');
      const headerRow = headers.find(':scope > .row');

      expect(headers.exists()).toBe(true);
      expect(headers.classes()).not.toContain('row');
      expect(headers.classes()).not.toContain('hide-remove');
      expect(headerRow.exists()).toBe(true);
      expect(headerRow.findAll('[data-testid^="grant-resources-header-"]')).toHaveLength(5);
      expect(wrapper.findAll('[data-testid="grant-resources-columns0"] [data-testid^="grant-resources-column-"]')).toHaveLength(5);
    });

    it('adds hide-remove to column headers when editing a built-in role', () => {
      const wrapper = mountGrantResources(_EDIT, { builtin: true });
      const headers = wrapper.find('.column-headers');

      expect(headers.classes()).toContain('hide-remove');
    });

    it('adds hide-remove to column headers in view mode', () => {
      const wrapper = mountGrantResources(_VIEW, { builtin: false });
      const headers = wrapper.find('.column-headers');

      expect(headers.classes()).toContain('hide-remove');
    });

    it('renders four span-3 column headers for namespaced RBAC roles', () => {
      const wrapper = mountGrantResources(_CREATE, {
        type:    SUBTYPE_MAPPING.RBAC_ROLE.type,
        subtype: SUBTYPE_MAPPING.RBAC_ROLE.id,
      });
      const headerRow = wrapper.find('.column-headers > .row');

      expect(headerRow.findAll(':scope > .col.span-3')).toHaveLength(4);
    });
  });
});
