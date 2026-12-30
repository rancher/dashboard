import { shallowMount, VueWrapper } from '@vue/test-utils';
import { LabeledInput } from '@components/Form/LabeledInput';
import { RcButton } from '@components/RcButton';
import CollectionFilter from '../CollectionFilter.vue';
import { COLLECTION_MODE, CollectionMode, VAI_OPERATORS, VAI_OPERATOR_NAMES } from '../../utils/collection-query';

// LabeledSelect's mixins use the rest of vuex
jest.mock('vuex', () => ({ ...jest.requireActual('vuex'), useStore: () => ({}) }));
jest.mock('@shell/composables/useI18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));

// Renders the slot the operator select uses to show the chosen option
const LabeledSelectStub = {
  name:     'LabeledSelect',
  props:    ['value', 'options', 'placeholder', 'ariaLabel', 'title'],
  emits:    ['update:value'],
  template: '<div><slot name="selected-option" :value="value" label="label" /></div>',
};

const collectionFilters = {
  name:       { modifiers: ['eq', 'prefix', 'in', 'notin'] },
  state:      { modifiers: ['eq', 'ne'] },
  cluster_id: {},
};

interface Row { field: any, operator: any, value?: any }

describe('component: CollectionFilter', () => {
  const mountComponent = (props: { mode: CollectionMode, apiUrl: string, collectionFilters?: Record<string, { modifiers?: string[] }> }) => shallowMount(CollectionFilter, {
    props,
    global: {
      stubs: { LabeledSelect: LabeledSelectStub },
      mocks: { t: (key: string) => key },
    },
  });

  const mountNorman = (apiUrl = '/v3/clusters') => mountComponent({
    mode: COLLECTION_MODE.NORMAN, apiUrl, collectionFilters
  });

  const mountVai = (apiUrl = '/v1/pods') => mountComponent({ mode: COLLECTION_MODE.STEVE_VAI, apiUrl });

  const rowElements = (wrapper: VueWrapper<any>) => wrapper.findAll('[data-testid="api-ui-filter-row"]');

  const selectsOf = (row: ReturnType<typeof rowElements>[number]) => row.findAllComponents(LabeledSelectStub);
  const inputsOf = (row: ReturnType<typeof rowElements>[number]) => row.findAllComponents(LabeledInput);

  // The rows as shown: norman's field is a select, vai's an input
  const rowsOf = (wrapper: VueWrapper<any>, norman: boolean): Row[] => rowElements(wrapper).map((row) => {
    const selects = selectsOf(row);
    const inputs = inputsOf(row);

    return norman ? {
      field: selects[0].props('value'), operator: selects[1].props('value'), value: inputs[0]?.props('value')
    } : {
      field: inputs[0].props('value'), operator: selects[0].props('value'), value: inputs[1]?.props('value')
    };
  });

  describe('norman', () => {
    it('should show a row for each filter param in the url', () => {
      const wrapper = mountNorman('/v3/clusters?name=a&state_ne=active&limit=5&unknown=1');

      expect(rowsOf(wrapper, true)).toStrictEqual([
        {
          field: 'name', operator: 'eq', value: 'a'
        },
        {
          field: 'state', operator: 'ne', value: 'active'
        },
      ]);
    });

    it('should show one in row for repeated name_in params', () => {
      const wrapper = mountNorman('/v3/clusters?name_in=a&name_in=b');

      expect(rowsOf(wrapper, true)).toStrictEqual([{
        field: 'name', operator: 'in', value: 'a,b'
      }]);
    });

    it('should rebuild the rows when collectionFilters arrive after the url', async() => {
      const wrapper = mountComponent({ mode: COLLECTION_MODE.NORMAN, apiUrl: '/v3/clusters?name_prefix=a' });

      expect(rowsOf(wrapper, true)).toStrictEqual([]);

      await wrapper.setProps({ collectionFilters });

      expect(rowsOf(wrapper, true)).toStrictEqual([{
        field: 'name', operator: 'prefix', value: 'a'
      }]);
    });

    it('should rebuild the rows when the url changes', async() => {
      const wrapper = mountNorman('/v3/clusters?name=a');

      await wrapper.setProps({ apiUrl: '/v3/clusters?state=active&name_prefix=b' });

      expect(rowsOf(wrapper, true)).toStrictEqual([
        {
          field: 'state', operator: 'eq', value: 'active'
        },
        {
          field: 'name', operator: 'prefix', value: 'b'
        },
      ]);
    });

    it('should offer the collectionFilters keys, sorted, as the field options', () => {
      const wrapper = mountNorman('/v3/clusters?name=a');

      expect(selectsOf(rowElements(wrapper)[0])[0].props('options')).toStrictEqual(['cluster_id', 'name', 'state']);
    });

    it.each([
      ['name', ['eq', 'prefix', 'in', 'notin']],
      ['state', ['eq', 'ne']],
      ['cluster_id', ['eq']],
    ])('should offer the modifiers of %s as the operator options', (field, options) => {
      const wrapper = mountNorman(`/v3/clusters?${ field }=a`);

      expect(selectsOf(rowElements(wrapper)[0])[1].props('options')).toStrictEqual(options.map((modifier) => ({ label: modifier, value: modifier })));
    });

    it('should keep the operator value a plain string', () => {
      const wrapper = mountNorman('/v3/clusters?name_prefix=a');

      expect(selectsOf(rowElements(wrapper)[0])[1].props('value')).toStrictEqual('prefix');
    });

    it('should reset the operator to eq when a field is chosen', async() => {
      const wrapper = mountNorman('/v3/clusters?state_ne=active');

      selectsOf(rowElements(wrapper)[0])[0].vm.$emit('update:value', 'name');
      await wrapper.vm.$nextTick();

      expect(rowsOf(wrapper, true)).toStrictEqual([{
        field: 'name', operator: 'eq', value: 'active'
      }]);
    });

    it('should set every existing filter param to undefined and drop marker in changes()', async() => {
      const wrapper = mountNorman('/v3/clusters?name=a&state_ne=active&limit=5&marker=m');

      await rowElements(wrapper)[0].find('[data-testid="api-ui-filter-remove"]').trigger('click');

      expect(wrapper.vm.changes()).toStrictEqual({
        name: undefined, state_ne: ['active'], marker: undefined
      });
    });

    it('should leave the params of removed rows undefined in changes()', async() => {
      const wrapper = mountNorman('/v3/clusters?name=a&state_ne=active');

      await rowElements(wrapper)[0].find('[data-testid="api-ui-filter-remove"]').trigger('click');
      await rowElements(wrapper)[0].find('[data-testid="api-ui-filter-remove"]').trigger('click');

      expect(wrapper.vm.changes()).toStrictEqual({
        name: undefined, state_ne: undefined, marker: undefined
      });
    });

    it('should add a complete row as <field> for eq and <field>_<modifier> otherwise', async() => {
      const wrapper = mountNorman();

      await wrapper.find('[data-testid="api-ui-filter-add"]').trigger('click');
      await wrapper.find('[data-testid="api-ui-filter-add"]').trigger('click');

      const [first, second] = rowElements(wrapper);

      selectsOf(first)[0].vm.$emit('update:value', 'name');
      inputsOf(first)[0].vm.$emit('update:value', 'a');
      selectsOf(second)[0].vm.$emit('update:value', 'state');
      selectsOf(second)[1].vm.$emit('update:value', 'ne');
      inputsOf(second)[0].vm.$emit('update:value', 'active');
      await wrapper.vm.$nextTick();

      expect(wrapper.vm.changes()).toStrictEqual({
        name: ['a'], state_ne: ['active'], marker: undefined
      });
    });

    it('should leave a row without a field out of changes()', async() => {
      const wrapper = mountNorman('/v3/clusters?name=a');

      await wrapper.find('[data-testid="api-ui-filter-add"]').trigger('click');

      expect(wrapper.vm.changes()).toStrictEqual({ name: ['a'], marker: undefined });
    });

    it('should give both values of two rows on one param in changes()', async() => {
      const wrapper = mountNorman('/v3/clusters?name=a');

      await wrapper.find('[data-testid="api-ui-filter-add"]').trigger('click');

      const second = rowElements(wrapper)[1];

      selectsOf(second)[0].vm.$emit('update:value', 'name');
      inputsOf(second)[0].vm.$emit('update:value', 'b');
      await wrapper.vm.$nextTick();

      expect(wrapper.vm.changes()).toStrictEqual({ name: ['a', 'b'], marker: undefined });
    });

    it.each(['in', 'notin'])('should give a %s row "a, b" as [a, b] on its param in changes()', async(modifier) => {
      const wrapper = mountNorman();

      await wrapper.find('[data-testid="api-ui-filter-add"]').trigger('click');

      const [row] = rowElements(wrapper);

      selectsOf(row)[0].vm.$emit('update:value', 'name');
      await wrapper.vm.$nextTick();
      selectsOf(row)[1].vm.$emit('update:value', modifier);
      inputsOf(row)[0].vm.$emit('update:value', 'a, b');
      await wrapper.vm.$nextTick();

      expect(wrapper.vm.changes()).toStrictEqual({ [`name_${ modifier }`]: ['a', 'b'], marker: undefined });
    });

    it('should show one in row for repeated name_in params and write it back as repeated values', () => {
      const wrapper = mountNorman('/v3/clusters?name_in=a&name_in=b');

      expect(wrapper.vm.changes()).toStrictEqual({ name_in: ['a', 'b'], marker: undefined });
    });

    it('should show no tooltip', () => {
      const wrapper = mountNorman();

      expect(wrapper.find('[data-testid="api-ui-filter-tooltip"]').exists()).toBe(false);
    });

    it('should show the field select and the values unlabelled, with aria-labels', () => {
      const wrapper = mountNorman('/v3/clusters?name=a');
      const [field, operator] = selectsOf(rowElements(wrapper)[0]);
      const [value] = inputsOf(rowElements(wrapper)[0]);

      // Each one's aria-label and its visible label
      expect({
        field:    [field.props('ariaLabel'), field.attributes('label')],
        operator: [operator.props('ariaLabel'), operator.attributes('label')],
        value:    [value.props('ariaLabel'), value.props('label') || undefined],
      }).toStrictEqual({
        field:    ['internalApiUi.collection.filter.field', undefined],
        operator: ['internalApiUi.collection.filter.operator.label', undefined],
        value:    ['internalApiUi.collection.filter.value', undefined],
      });
    });

    it('should not give a norman operator a meaning title', () => {
      const wrapper = mountNorman('/v3/clusters?name=a');

      expect(selectsOf(rowElements(wrapper)[0])[1].props('title')).toBeUndefined();
    });
  });

  describe('vai', () => {
    const url = '/v1/pods?filter=metadata.name=x&filter=metadata.namespace in (a,b)&filter=a=1,b=2&filter=!foo&pagesize=10';

    it('should show a row for each filter param a row can show', () => {
      const wrapper = mountVai(url);

      expect(rowsOf(wrapper, false)).toStrictEqual([
        {
          field: 'metadata.name', operator: '=', value: 'x'
        },
        {
          field: 'metadata.namespace', operator: 'in', value: 'a,b'
        },
        {
          field: 'foo', operator: '!exists', value: undefined
        },
      ]);
    });

    it('should list the filter params a row cannot show read-only', () => {
      const wrapper = mountVai(url);
      const kept = wrapper.findAll('[data-testid="api-ui-filter-kept"]');

      expect(kept).toHaveLength(1);
      expect(kept[0].text()).toBe('filter=a=1,b=2');
    });

    it('should keep the listed params in changes() before the built rows, with page undefined', () => {
      const wrapper = mountVai(url);

      expect(wrapper.vm.changes()).toStrictEqual({
        filter: ['a=1,b=2', 'metadata.name=x', 'metadata.namespace in (a,b)', '!foo'],
        page:   undefined,
      });
    });

    it('should drop a listed param from changes() once it is removed', async() => {
      const wrapper = mountVai(url);

      await wrapper.find('[data-testid="api-ui-filter-kept"]').findComponent(RcButton).trigger('click');

      expect(wrapper.find('[data-testid="api-ui-filter-kept"]').exists()).toBe(false);
      expect(wrapper.vm.changes()).toStrictEqual({
        filter: ['metadata.name=x', 'metadata.namespace in (a,b)', '!foo'],
        page:   undefined,
      });
    });

    it('should leave a row without a field out of changes()', async() => {
      const wrapper = mountVai('/v1/pods?filter=metadata.name=x');

      await wrapper.find('[data-testid="api-ui-filter-add"]').trigger('click');

      expect(wrapper.vm.changes()).toStrictEqual({ filter: ['metadata.name=x'], page: undefined });
    });

    it('should build a row typed in as a filter param', async() => {
      const wrapper = mountVai();

      await wrapper.find('[data-testid="api-ui-filter-add"]').trigger('click');

      const [row] = rowElements(wrapper);

      inputsOf(row)[0].vm.$emit('update:value', ' metadata.labels[app] ');
      selectsOf(row)[0].vm.$emit('update:value', '!=');
      inputsOf(row)[1].vm.$emit('update:value', 'my app');
      await wrapper.vm.$nextTick();

      expect(wrapper.vm.changes()).toStrictEqual({ filter: ['metadata.labels[app]!="my app"'], page: undefined });
    });

    it('should offer all ten operators labelled "<symbol>  <meaning>"', () => {
      const wrapper = mountVai('/v1/pods?filter=metadata.name=x');
      const options = selectsOf(rowElements(wrapper)[0])[0].props('options');

      expect(options).toHaveLength(10);
      expect(options).toStrictEqual(VAI_OPERATORS.map((operator) => ({ label: `${ operator }  internalApiUi.collection.filter.operator.${ VAI_OPERATOR_NAMES[operator] }`, value: operator })));
    });

    it('should show just the symbol of the chosen operator, its meaning as the select title', () => {
      const wrapper = mountVai('/v1/pods?filter=metadata.name!=x');
      const operator = selectsOf(rowElements(wrapper)[0])[0];

      expect(operator.text()).toBe('!=');
      expect(operator.props('title')).toBe('internalApiUi.collection.filter.operator.notEquals');
    });

    it.each(['exists', '!exists'])('should show no value input for %s', (operator) => {
      const wrapper = mountVai(`/v1/pods?filter=${ operator === 'exists' ? '' : '!' }metadata.name`);
      const row = rowElements(wrapper)[0];

      expect(selectsOf(row)[0].props('value')).toBe(operator);
      expect(inputsOf(row)).toHaveLength(1);
    });

    it('should show a value input for an operator that takes one', () => {
      const wrapper = mountVai('/v1/pods?filter=metadata.name=x');

      expect(inputsOf(rowElements(wrapper)[0])).toHaveLength(2);
    });

    it('should show the tooltip about steve filtering a subset of properties', () => {
      const wrapper = mountVai();
      const tooltip = wrapper.find('[data-testid="api-ui-filter-tooltip"]');

      expect(tooltip.exists()).toBe(true);
      expect(tooltip.attributes('content')).toBe('internalApiUi.collection.filter.vaiFields');
    });

    it('should show the field input and the value input unlabelled, with aria-labels', () => {
      const wrapper = mountVai('/v1/pods?filter=metadata.name=x');
      const [field, value] = inputsOf(rowElements(wrapper)[0]);
      const operator = selectsOf(rowElements(wrapper)[0])[0];

      // Each one's aria-label and its visible label
      expect({
        field:    [field.props('ariaLabel'), field.props('label') || undefined],
        value:    [value.props('ariaLabel'), value.props('label') || undefined],
        operator: [operator.props('ariaLabel'), operator.attributes('label')],
      }).toStrictEqual({
        field:    ['internalApiUi.collection.filter.path', undefined],
        value:    ['internalApiUi.collection.filter.value', undefined],
        operator: ['internalApiUi.collection.filter.operator.label', undefined],
      });
    });

    it('should show a hint for a list value of in and notin', () => {
      const wrapper = mountVai('/v1/pods?filter=metadata.name in (a,b)&filter=metadata.name=x');
      const rows = rowElements(wrapper);

      expect(inputsOf(rows[0])[1].props('placeholder')).toBe('a,b');
      expect(inputsOf(rows[1])[1].props('placeholder')).toBe('internalApiUi.collection.filter.value');
    });
  });

  describe.each([
    ['norman', true],
    ['vai', false],
  ])('%s rows', (_name, norman) => {
    const mountMode = (apiUrl: string) => (norman ? mountNorman(apiUrl) : mountVai(apiUrl));
    const withFilter = norman ? '/v3/clusters?name=a' : '/v1/pods?filter=metadata.name=x';

    it('should show the remove button as an icon button labelled Remove', () => {
      const wrapper = mountMode(withFilter);
      const remove = wrapper.findComponent<typeof RcButton>('[data-testid="api-ui-filter-remove"]');

      expect(remove.props('leftIcon')).toBe('close');
      expect(remove.attributes('aria-label')).toBe('internalApiUi.collection.filter.remove');
    });

    it('should add an empty row with the default operator', async() => {
      const wrapper = mountMode(norman ? '/v3/clusters' : '/v1/pods');

      await wrapper.find('[data-testid="api-ui-filter-add"]').trigger('click');

      expect(rowsOf(wrapper, norman)).toStrictEqual([{
        field: '', operator: norman ? 'eq' : '=', value: ''
      }]);
    });

    it('should drop a row with Remove', async() => {
      const wrapper = mountMode(withFilter);

      await wrapper.find('[data-testid="api-ui-filter-remove"]').trigger('click');

      expect(rowElements(wrapper)).toHaveLength(0);
    });

    it('should rebuild the rows when the url changes', async() => {
      const wrapper = mountMode(withFilter);

      await wrapper.find('[data-testid="api-ui-filter-add"]').trigger('click');
      await wrapper.setProps({ apiUrl: norman ? '/v3/clusters?state=active' : '/v1/pods?filter=metadata.namespace=default' });

      expect(rowsOf(wrapper, norman)).toStrictEqual([norman ? {
        field: 'state', operator: 'eq', value: 'active'
      } : {
        field: 'metadata.namespace', operator: '=', value: 'default'
      }]);
    });
  });
});
