import { shallowMount } from '@vue/test-utils';
import ProjectRoleTemplateBinding from '@shell/edit/management.cattle.io.projectroletemplatebinding.vue';
import CruResource from '@shell/components/CruResource.vue';

describe('view: management.cattle.io.projectroletemplatebinding', () => {
  const createWrapper = (bindingOverrides = {}) => shallowMount(ProjectRoleTemplateBinding, {
    props: { value: {} },
    data() {
      return {
        binding: {
          permissionGroup: 'member',
          custom:          {},
          principalId:     'local://u-abc12',
          projectId:       'local:p-abc12',
          roleTemplateIds: ['project-member'],
          ...bindingOverrides,
        },
      };
    },
    global: {
      mocks: {
        $route:  { query: {} },
        $router: { replace: jest.fn() },
      },
    },
  });

  it('should pass validation when principalId, projectId, and roleTemplateIds are present', () => {
    const wrapper = createWrapper();

    expect(wrapper.findComponent(CruResource).props('validationPassed')).toStrictEqual(true);
  });

  it('should fail validation when roleTemplateIds is empty', () => {
    const wrapper = createWrapper({ permissionGroup: '', roleTemplateIds: [] });

    expect(wrapper.findComponent(CruResource).props('validationPassed')).toStrictEqual(false);
  });
});
