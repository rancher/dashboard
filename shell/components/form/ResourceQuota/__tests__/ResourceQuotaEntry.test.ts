import { shallowMount } from '@vue/test-utils';
import { createStore } from 'vuex';
import ResourceQuotaEntry from '@shell/components/form/ResourceQuota/ResourceQuotaEntry.vue';
import { LabeledInput } from '@components/Form/LabeledInput';
import UnitInput from '@shell/components/form/UnitInput.vue';
import { RcButton } from '@components/RcButton';
import { TYPES, isEmptyLimit } from '@shell/components/form/ResourceQuota/shared';

describe('component: ResourceQuotaEntry', () => {
  const store = createStore({});

  const mockType = {
    value:         'configMaps',
    inputExponent: 0,
    baseUnit:      '',
    placeholder:   'Enter count',
    increment:     1,
  };

  const podsType = {
    value:         'pods',
    inputExponent: 0,
    baseUnit:      '',
    placeholder:   'Enter count',
    increment:     1,
  };

  const limitsCpuType = {
    value:         'limitsCpu',
    inputExponent: -1,
    baseUnit:      '',
    placeholder:   'Enter CPU',
    increment:     1,
  };

  const extendedType = {
    value:         TYPES.EXTENDED,
    inputExponent: 0,
    baseUnit:      '',
    placeholder:   'Enter value',
    increment:     1,
  };

  const allTypes = [mockType, podsType, limitsCpuType, extendedType];

  const defaultProps = {
    id:                    '1',
    index:                 0,
    mode:                  'edit',
    types:                 allTypes,
    resourceType:          'configMaps',
    resourceIdentifier:    'configMaps',
    projectLimit:          '20',
    namespaceDefaultLimit: '10',
  };

  const createWrapper = (propsOverrides: Record<string, unknown> = {}) => {
    return shallowMount(ResourceQuotaEntry, {
      props:  { ...defaultProps, ...propsOverrides },
      global: { provide: { store } },
    });
  };

  describe('rendering', () => {
    it('should render all input fields with their data-testid attributes', () => {
      const wrapper = createWrapper();

      expect(wrapper.find('[data-testid="projectrow-type-input"]').exists()).toBe(true);
      expect(wrapper.find('[data-testid="projectrow-custom-type-input"]').exists()).toBe(true);
      expect(wrapper.find('[data-testid="projectrow-project-quota-input"]').exists()).toBe(true);
      expect(wrapper.find('[data-testid="projectrow-namespace-quota-input"]').exists()).toBe(true);
    });

    it('should render the Remove button outside view mode', () => {
      const wrapper = createWrapper({ mode: 'edit' });

      expect(wrapper.findComponent(RcButton as any).exists()).toBe(true);
    });

    it('should not render the Remove button in view mode', () => {
      const wrapper = createWrapper({ mode: 'view' });

      expect(wrapper.findComponent(RcButton as any).exists()).toBe(false);
    });
  });

  describe('computed: typeOption', () => {
    it('should return the matching type option for a given resourceType', () => {
      const wrapper = createWrapper({ resourceType: 'configMaps' });

      expect((wrapper.vm as any).typeOption).toStrictEqual(mockType);
    });

    it('should return the extended type option when resourceType is TYPES.EXTENDED', () => {
      const wrapper = createWrapper({ resourceType: TYPES.EXTENDED });

      expect((wrapper.vm as any).typeOption).toStrictEqual(extendedType);
    });
  });

  describe('computed: isCustom', () => {
    it('should return true when resourceType equals TYPES.EXTENDED', () => {
      const wrapper = createWrapper({ resourceType: TYPES.EXTENDED });

      expect((wrapper.vm as any).isCustom).toBe(true);
    });

    it.each([
      ['configMaps'],
      ['pods'],
      ['limitsCpu'],
    ])('should return false when resourceType is "%s"', (resourceType) => {
      const wrapper = createWrapper({ resourceType });

      expect((wrapper.vm as any).isCustom).toBe(false);
    });
  });

  describe('computed: customTypeRules', () => {
    it('should return an empty array when resourceType is a standard type', () => {
      const wrapper = createWrapper({ resourceType: 'configMaps' });

      expect((wrapper.vm as any).customTypeRules).toStrictEqual([]);
    });

    it('should return one validation rule when resourceType is TYPES.EXTENDED', () => {
      const wrapper = createWrapper({ resourceType: TYPES.EXTENDED });

      expect((wrapper.vm as any).customTypeRules).toHaveLength(1);
    });

    describe('validation rule behavior for custom type', () => {
      it.each([
        ['', 'resourceQuota.errors.customTypeRequired'],
        ['   ', 'resourceQuota.errors.customTypeRequired'],
        [null, 'resourceQuota.errors.customTypeRequired'],
        [undefined, 'resourceQuota.errors.customTypeRequired'],
      ])('should return an error message for empty value %p', (value, expectedError) => {
        const wrapper = createWrapper({ resourceType: TYPES.EXTENDED });
        const [rule] = (wrapper.vm as any).customTypeRules;

        expect(rule(value)).toBe(expectedError);
      });

      it.each([
        ['my-resource'],
        ['cpu'],
        ['custom.resource/name'],
      ])('should return undefined for non-empty value "%s"', (value) => {
        const wrapper = createWrapper({ resourceType: TYPES.EXTENDED });
        const [rule] = (wrapper.vm as any).customTypeRules;

        expect(rule(value)).toBeUndefined();
      });

      it('should return an empty array in view mode even for custom type', () => {
        const wrapper = createWrapper({ resourceType: TYPES.EXTENDED, mode: 'view' });

        expect((wrapper.vm as any).customTypeRules).toStrictEqual([]);
      });

      it('should return the duplicate error for a non-empty value when duplicate is true', () => {
        const wrapper = createWrapper({ resourceType: TYPES.EXTENDED, duplicate: true });
        const [rule] = (wrapper.vm as any).customTypeRules;

        expect(rule('my-resource')).toBe('resourceQuota.errors.duplicateIdentifier');
      });

      it('should return the required error for an empty value even when duplicate is true', () => {
        const wrapper = createWrapper({ resourceType: TYPES.EXTENDED, duplicate: true });
        const [rule] = (wrapper.vm as any).customTypeRules;

        expect(rule('')).toBe('resourceQuota.errors.customTypeRequired');
      });

      it('should follow updates to the duplicate prop', async() => {
        const wrapper = createWrapper({ resourceType: TYPES.EXTENDED, duplicate: false });
        const [rule] = (wrapper.vm as any).customTypeRules;

        expect(rule('my-resource')).toBeUndefined();

        await wrapper.setProps({ duplicate: true });

        expect(rule('my-resource')).toBe('resourceQuota.errors.duplicateIdentifier');
      });
    });

    it('should return an empty array for a standard type even when duplicate is true', () => {
      const wrapper = createWrapper({ resourceType: 'configMaps', duplicate: true });

      expect((wrapper.vm as any).customTypeRules).toStrictEqual([]);
    });
  });

  describe('computed: projectLimitRules and namespaceDefaultLimitRules', () => {
    it.each([
      ['projectLimitRules', 'resourceQuota.errors.projectLimitRequired'],
      ['namespaceDefaultLimitRules', 'resourceQuota.errors.namespaceDefaultLimitRequired'],
    ])('%s should return an empty array in view mode', (computedName) => {
      const wrapper = createWrapper({ mode: 'view' });

      expect((wrapper.vm as any)[computedName]).toStrictEqual([]);
    });

    it.each([
      ['projectLimitRules', '', 'resourceQuota.errors.projectLimitRequired'],
      ['projectLimitRules', '   ', 'resourceQuota.errors.projectLimitRequired'],
      ['projectLimitRules', null, 'resourceQuota.errors.projectLimitRequired'],
      ['projectLimitRules', undefined, 'resourceQuota.errors.projectLimitRequired'],
      ['namespaceDefaultLimitRules', '', 'resourceQuota.errors.namespaceDefaultLimitRequired'],
      ['namespaceDefaultLimitRules', '   ', 'resourceQuota.errors.namespaceDefaultLimitRequired'],
      ['namespaceDefaultLimitRules', null, 'resourceQuota.errors.namespaceDefaultLimitRequired'],
      ['namespaceDefaultLimitRules', undefined, 'resourceQuota.errors.namespaceDefaultLimitRequired'],
    ])('%s should return error for empty value %p', (computedName, value, expectedError) => {
      const wrapper = createWrapper({ mode: 'edit' });
      const [rule] = (wrapper.vm as any)[computedName];

      expect(rule(value)).toBe(expectedError);
    });

    it.each([
      ['projectLimitRules', '10'],
      ['projectLimitRules', '0'],
      ['projectLimitRules', '0m'],
      ['projectLimitRules', 0],
      ['namespaceDefaultLimitRules', '5'],
      ['namespaceDefaultLimitRules', '0'],
      ['namespaceDefaultLimitRules', '0Mi'],
      ['namespaceDefaultLimitRules', 0],
    ])('%s should return undefined for valid value %p', (computedName, value) => {
      const wrapper = createWrapper({ mode: 'edit' });
      const [rule] = (wrapper.vm as any)[computedName];

      expect(rule(value)).toBeUndefined();
    });
  });

  describe('helper: isEmptyLimit', () => {
    it.each([
      ['', true],
      ['   ', true],
      [null, true],
      [undefined, true],
      ['0', false],
      [0, false],
      ['10', false],
      ['100m', false],
    ])('should classify %p as empty=%p', (value, expected) => {
      expect(isEmptyLimit(value)).toStrictEqual(expected);
    });
  });

  describe('method: remove', () => {
    it('should emit remove event with the resource quota id', () => {
      const id = 'test-remove-id';
      const wrapper = createWrapper({ id });

      (wrapper.vm as any).remove(id);

      expect(wrapper.emitted('remove')).toBeTruthy();
      expect(wrapper.emitted('remove')![0]).toStrictEqual([id]);
    });

    it('should emit remove when the Remove button is clicked', async() => {
      const id = 'click-test-id';
      const wrapper = createWrapper({ id });

      await wrapper.findComponent(RcButton as any).trigger('click');

      expect(wrapper.emitted('remove')).toBeTruthy();
      expect(wrapper.emitted('remove')![0]).toStrictEqual([id]);
    });
  });

  describe('method: updateResourceIdentifier', () => {
    it('should emit update:resourceIdentifier with the new type for standard types', () => {
      const wrapper = createWrapper({ resourceType: 'configMaps' });

      (wrapper.vm as any).updateResourceIdentifier('pods');

      expect(wrapper.emitted('update:resourceIdentifier')).toBeTruthy();
      expect(wrapper.emitted('update:resourceIdentifier')![0]).toStrictEqual(['pods']);
    });

    it('should not emit update:resourceIdentifier when called with TYPES.EXTENDED', () => {
      const wrapper = createWrapper({ resourceType: TYPES.EXTENDED });

      (wrapper.vm as any).updateResourceIdentifier(TYPES.EXTENDED);

      expect(wrapper.emitted('update:resourceIdentifier')).toBeFalsy();
    });
  });

  describe('template: LabeledInput disabled state', () => {
    it('should have the identifier input disabled when resourceType is a standard type', () => {
      const wrapper = createWrapper({ resourceType: 'configMaps' });
      const input = wrapper.findComponent(LabeledInput as any);

      expect(input.props('disabled')).toBe(true);
    });

    it('should not have the identifier input disabled when resourceType is TYPES.EXTENDED', () => {
      const wrapper = createWrapper({ resourceType: TYPES.EXTENDED });
      const input = wrapper.findComponent(LabeledInput as any);

      expect(input.props('disabled')).toBe(false);
    });
  });

  describe('template: LabeledInput required state', () => {
    it('should have the identifier input required when resourceType is TYPES.EXTENDED', () => {
      const wrapper = createWrapper({ resourceType: TYPES.EXTENDED });
      const input = wrapper.findComponent(LabeledInput as any);

      expect(input.props('required')).toBe(true);
    });

    it('should not have the identifier input required when resourceType is a standard type', () => {
      const wrapper = createWrapper({ resourceType: 'configMaps' });
      const input = wrapper.findComponent(LabeledInput as any);

      expect(input.props('required')).toBe(false);
    });
    it('should not have the identifier input required in view mode', () => {
      const wrapper = createWrapper({ resourceType: TYPES.EXTENDED, mode: 'view' });
      const input = wrapper.findComponent(LabeledInput as any);

      expect(input.props('required')).toBe(false);
    });
  });

  describe('template: UnitInput required and validation props', () => {
    it.each([
      ['edit', true],
      ['create', true],
      ['view', false],
    ])('in %s mode, should bind required=%s, require-dirty=false, and validation rules on quota inputs', (mode, expectedRequired) => {
      const wrapper = createWrapper({ mode });
      const identifierInput = wrapper.findComponent(LabeledInput as any);
      const projectInput = wrapper.find('[data-testid="projectrow-project-quota-input"]');
      const nsInput = wrapper.find('[data-testid="projectrow-namespace-quota-input"]');

      expect(identifierInput.props('requireDirty')).toBe(false);
      expect(projectInput.attributes('required')).toBe(String(expectedRequired));
      expect(nsInput.attributes('required')).toBe(String(expectedRequired));

      const unitInputs = wrapper.findAllComponents(UnitInput as any);

      expect(unitInputs).toHaveLength(2);
      expect(unitInputs[0].vm.$attrs['require-dirty']).toBe(false);
      expect(unitInputs[1].vm.$attrs['require-dirty']).toBe(false);
      expect(unitInputs[0].vm.$attrs.rules).toStrictEqual((wrapper.vm as any).projectLimitRules);
      expect(unitInputs[1].vm.$attrs.rules).toStrictEqual((wrapper.vm as any).namespaceDefaultLimitRules);
    });
  });
});
