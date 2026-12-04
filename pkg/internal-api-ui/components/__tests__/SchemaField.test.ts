import { shallowMount, VueWrapper } from '@vue/test-utils';
import { createStore } from 'vuex';
import { LabeledInput } from '@components/Form/LabeledInput';
import { Checkbox } from '@components/Form/Checkbox';
import LabeledSelect from '@shell/components/form/LabeledSelect.vue';
import ArrayList from '@shell/components/form/ArrayList.vue';
import KeyValue from '@shell/components/form/KeyValue.vue';
import SchemaField from '../SchemaField.vue';
import { ApiSchemaField } from '../../types/api-schema';

const NULL_OPTION = '__null__';

const store = createStore({ getters: { 'i18n/t': () => (key: string) => key } });

const t = (key: string, args?: Record<string, unknown>) => (args && Object.keys(args).length ? `${ key } ${ JSON.stringify(args) }` : key);

function render(field: ApiSchemaField, value?: unknown, props: Record<string, unknown> = {}) {
  return shallowMount(SchemaField, {
    props: {
      name: 'f', field, value, ...props
    },
    global: {
      plugins: [store],
      mocks:   { t },
    },
  });
}

type Wrapper = VueWrapper<any>;

const input = (wrapper: Wrapper) => wrapper.findComponent(LabeledInput);
const select = (wrapper: Wrapper) => wrapper.findComponent(LabeledSelect);
// Only the NULL checkbox when the field isn't a boolean
const nullCheckbox = (wrapper: Wrapper) => wrapper.findComponent(Checkbox);
const typed = async(wrapper: Wrapper, text: string) => {
  input(wrapper).vm.$emit('update:value', text);
  await wrapper.vm.$nextTick();
};
const lastValid = (wrapper: Wrapper) => (wrapper.emitted('update:valid') || []).slice(-1)[0]?.[0];
const ruleError = (wrapper: Wrapper): string | undefined => (input(wrapper).props('rules')![0] as () => string | undefined)();

describe('component: SchemaField', () => {
  describe('input by type', () => {
    it.each([
      ['string', 'text'],
      ['dnsLabel', 'text'],
      ['dnsLabelRestricted', 'text'],
      ['hostname', 'text'],
      ['date', 'text'],
      ['version', 'text'],
      ['base64', 'text'],
      ['reference[cluster]', 'text'],
      ['multiline', 'multiline'],
      ['password', 'password'],
      ['masked', 'password'],
      ['int', 'text'],
      ['float', 'text'],
      ['intOrString', 'text'],
      ['embedded', 'multiline'],
      ['array[envVar]', 'multiline'],
      ['map[envVar]', 'multiline'],
      ['array[array[string]]', 'multiline'],
    ])('should show %s as a %s input', (type, inputType) => {
      const wrapper = render({ type });

      expect(input(wrapper).props('type')).toStrictEqual(inputType);
      expect(select(wrapper).exists()).toStrictEqual(false);
      expect(wrapper.findComponent(ArrayList).exists()).toStrictEqual(false);
      expect(wrapper.findComponent(KeyValue).exists()).toStrictEqual(false);
    });

    it('should show a boolean as a checkbox', () => {
      const wrapper = render({ type: 'boolean' });

      expect(wrapper.find('.input').findComponent(Checkbox).exists()).toStrictEqual(true);
      expect(input(wrapper).exists()).toStrictEqual(false);
      expect(select(wrapper).exists()).toStrictEqual(false);
    });

    it('should show a nullable boolean as a select of NULL, false and true', () => {
      const wrapper = render({ type: 'boolean', nullable: true });

      expect(select(wrapper).props('options')!.map((option: any) => option.value)).toStrictEqual([NULL_OPTION, false, true]);
      expect(wrapper.find('.input').findComponent(Checkbox).exists()).toStrictEqual(false);
    });

    it('should show an enum as a select over its options', () => {
      const wrapper = render({ type: 'enum', options: ['a', 'b'] });

      expect(select(wrapper).props('options')).toStrictEqual([{ label: 'a', value: 'a' }, { label: 'b', value: 'b' }]);
    });

    it('should add NULL to a nullable enum', () => {
      const wrapper = render({
        type: 'enum', options: ['a'], nullable: true
      });

      expect(select(wrapper).props('options')!.map((option: any) => option.value)).toStrictEqual([NULL_OPTION, 'a']);
    });

    it('should show array[string] as an ArrayList', () => {
      expect(render({ type: 'array[string]' }).findComponent(ArrayList).exists()).toStrictEqual(true);
    });

    it('should show map[string] as a KeyValue', () => {
      expect(render({ type: 'map[string]' }).findComponent(KeyValue).exists()).toStrictEqual(true);
    });
  });

  describe('numbers', () => {
    it('should emit a whole number as a number', async() => {
      const wrapper = render({ type: 'int' });

      await typed(wrapper, '12');

      expect(wrapper.emitted('update:value')).toStrictEqual([[12]]);
      expect(lastValid(wrapper)).toStrictEqual(true);
    });

    it.each(['1.5', 'abc'])('should refuse %s as an int, with the whole number error', async(text) => {
      const wrapper = render({ type: 'int' });

      await typed(wrapper, text);

      expect(wrapper.emitted('update:value')).toBeUndefined();
      expect(ruleError(wrapper)).toStrictEqual('internalApiUi.form.invalidInt-{}');
      expect(lastValid(wrapper)).toStrictEqual(false);
    });

    it('should emit a decimal as a float', async() => {
      const wrapper = render({ type: 'float' });

      await typed(wrapper, '1.5');

      expect(wrapper.emitted('update:value')).toStrictEqual([[1.5]]);
      expect(lastValid(wrapper)).toStrictEqual(true);
    });

    it.each(['abc', '  '])('should refuse "%s" as a float, not a silent 0', async(text) => {
      const wrapper = render({ type: 'float' });

      await typed(wrapper, text);

      expect(wrapper.emitted('update:value')).toBeUndefined();
      expect(ruleError(wrapper)).toStrictEqual('internalApiUi.form.invalidNumber-{}');
      expect(lastValid(wrapper)).toStrictEqual(false);
    });

    it.each([
      ['80', 80],
      ['http', 'http'],
    ])('should emit %s of an intOrString as %j', async(text, expected) => {
      const wrapper = render({ type: 'intOrString' });

      await typed(wrapper, text);

      expect(wrapper.emitted('update:value')).toStrictEqual([[expected]]);
    });

    it('should keep the text typed, so an invalid number stays on screen', async() => {
      const wrapper = render({ type: 'int' });

      await typed(wrapper, 'abc');

      expect(input(wrapper).props('value')).toStrictEqual('abc');
    });
  });

  describe('json fields', () => {
    it('should emit valid JSON parsed', async() => {
      const wrapper = render({ type: 'embedded' });

      await typed(wrapper, '{"a":1}');

      expect(wrapper.emitted('update:value')).toStrictEqual([[{ a: 1 }]]);
      expect(lastValid(wrapper)).toStrictEqual(true);
    });

    it('should show the parse error for invalid JSON and be invalid', async() => {
      const wrapper = render({ type: 'embedded' });

      await typed(wrapper, '{');

      expect(wrapper.emitted('update:value')).toBeUndefined();
      expect(ruleError(wrapper)).toContain('internalApiUi.form.invalidJson');
      expect(ruleError(wrapper)).toContain('"message"');
      expect(lastValid(wrapper)).toStrictEqual(false);
    });

    it('should emit undefined for empty text', async() => {
      const wrapper = render({ type: 'embedded' });

      await typed(wrapper, '{}');
      await typed(wrapper, '');

      expect(wrapper.emitted('update:value')).toStrictEqual([[{}], [undefined]]);
    });
  });

  describe('required', () => {
    it('should be invalid with the Required error when empty', () => {
      const wrapper = render({ type: 'string', required: true }, '');

      expect(ruleError(wrapper)).toStrictEqual('internalApiUi.form.required-{}');
      expect(lastValid(wrapper)).toStrictEqual(false);
    });

    it('should be valid when filled', () => {
      const wrapper = render({ type: 'string', required: true }, 'x');

      expect(ruleError(wrapper)).toBeUndefined();
      expect(lastValid(wrapper)).toStrictEqual(true);
    });

    it('should go valid when the value arrives', async() => {
      const wrapper = render({ type: 'string', required: true }, '');

      await wrapper.setProps({ value: 'x' });

      expect(lastValid(wrapper)).toStrictEqual(true);
    });

    it('should have no NULL checkbox when nullable but required', () => {
      const wrapper = render({
        type: 'string', required: true, nullable: true
      }, 'x');

      expect(nullCheckbox(wrapper).exists()).toStrictEqual(false);
    });

    it('should have no NULL select option when nullable but required', () => {
      const wrapper = render({
        type: 'enum', options: ['a'], required: true, nullable: true
      }, 'a');

      expect(select(wrapper).props('options')!.map((option: any) => option.value)).toStrictEqual(['a']);
    });
  });

  describe('nullable', () => {
    it('should offer a NULL checkbox that emits null when checked', async() => {
      const wrapper = render({ type: 'string', nullable: true }, 'x');

      nullCheckbox(wrapper).vm.$emit('update:value', true);
      await wrapper.vm.$nextTick();

      expect(wrapper.emitted('update:value')).toStrictEqual([[null]]);
    });

    it('should disable the input and show the checkbox checked for a null value', () => {
      const wrapper = render({ type: 'string', nullable: true }, null);

      expect(input(wrapper).props('disabled')).toStrictEqual(true);
      expect(input(wrapper).props('value')).toStrictEqual('');
      expect(nullCheckbox(wrapper).props('value')).toStrictEqual(true);
    });

    it('should leave the input enabled and the checkbox unchecked for a value', () => {
      const wrapper = render({ type: 'string', nullable: true }, 'x');

      expect(input(wrapper).props('disabled')).toStrictEqual(false);
      expect(nullCheckbox(wrapper).props('value')).toStrictEqual(false);
    });

    it.each([
      ['string', 'x', ''],
      ['int', 5, undefined],
    ])('should go back to empty (%s) when the checkbox is unchecked', async(type, value, expected) => {
      const wrapper = render({ type, nullable: true }, value);

      nullCheckbox(wrapper).vm.$emit('update:value', true);
      await wrapper.vm.$nextTick();
      wrapper.emitted('update:value')!.length = 0;
      nullCheckbox(wrapper).vm.$emit('update:value', false);
      await wrapper.vm.$nextTick();

      expect(wrapper.emitted('update:value')).toStrictEqual([[expected]]);
    });

    it('should not be an error for null, whatever was typed before', async() => {
      const wrapper = render({ type: 'int', nullable: true }, 'x');

      await typed(wrapper, 'abc');

      expect(lastValid(wrapper)).toStrictEqual(false);

      await wrapper.setProps({ value: null });

      expect(lastValid(wrapper)).toStrictEqual(true);
    });

    it('should have no NULL checkbox on a field that is not nullable', () => {
      expect(nullCheckbox(render({ type: 'string' }, 'x')).exists()).toStrictEqual(false);
    });

    it.each([
      ['enum', { type: 'enum', options: ['a'] }],
      ['boolean', { type: 'boolean' }],
    ])('should show NULL as the select value of a null %s select', (_, field) => {
      const wrapper = render({ ...field, nullable: true }, null);

      expect(select(wrapper).props('value')).toStrictEqual(NULL_OPTION);
    });

    it('should emit null when the NULL select option is picked', () => {
      const wrapper = render({
        type: 'enum', options: ['a'], nullable: true
      }, 'a');

      select(wrapper).vm.$emit('update:value', NULL_OPTION);

      expect(wrapper.emitted('update:value')).toStrictEqual([[null]]);
    });
  });

  describe('selects', () => {
    it.each([
      ['enum', { type: 'enum', options: ['a'] }, undefined],
      ['nullable boolean', { type: 'boolean', nullable: true }, undefined],
      ['reference', { type: 'reference[x]' }, { options: [{ label: 'a', value: 'a' }], partial: false }],
    ])('should give the %s select an aria-label of the field name and no text input', (_, field, reference) => {
      const wrapper = render(field, undefined, { reference });

      expect(select(wrapper).vm.$attrs['aria-label']).toStrictEqual('f');
      expect(input(wrapper).exists()).toStrictEqual(false);
      expect(wrapper.find('.input').findComponent(Checkbox).exists()).toStrictEqual(false);
    });
  });

  describe('reference', () => {
    const reference = {
      options: [{ label: 'a (id-a)', value: 'id-a' }, { label: 'b', value: 'b' }],
      partial: false,
    };

    it('should be a select with the options', () => {
      const wrapper = render({ type: 'reference[x]' }, undefined, { reference });

      expect(select(wrapper).props('options')).toStrictEqual(reference.options);
    });

    it('should be searchable', () => {
      expect(select(render({ type: 'reference[x]' }, undefined, { reference })).props('searchable')).toStrictEqual(true);
    });

    it('should be taggable', () => {
      expect(select(render({ type: 'reference[x]' }, undefined, { reference })).vm.$attrs.taggable).toStrictEqual(true);
    });

    it('should not make an enum searchable or taggable', () => {
      const wrapper = render({ type: 'enum', options: ['a'] });

      expect(select(wrapper).props('searchable')).toStrictEqual(false);
      expect(select(wrapper).vm.$attrs.taggable).toStrictEqual(false);
    });

    it('should emit the id of the option picked', () => {
      const wrapper = render({ type: 'reference[x]' }, undefined, { reference });

      select(wrapper).vm.$emit('update:value', 'id-a');

      expect(wrapper.emitted('update:value')).toStrictEqual([['id-a']]);
    });

    it('should turn a typed tag into an option whose value is the typed string', () => {
      const wrapper = render({ type: 'reference[x]' }, undefined, { reference });
      const create = select(wrapper).vm.$attrs['create-option'] as (text: string) => unknown;

      expect(create('typed')).toStrictEqual({ label: 'typed', value: 'typed' });
    });

    it('should offer NULL first when nullable and not required', () => {
      const wrapper = render({ type: 'reference[x]', nullable: true }, undefined, { reference });

      expect(select(wrapper).props('options')!.map((option: any) => option.value)).toStrictEqual([NULL_OPTION, 'id-a', 'b']);
    });

    it('should emit null when the NULL option is picked', () => {
      const wrapper = render({ type: 'reference[x]', nullable: true }, undefined, { reference });

      select(wrapper).vm.$emit('update:value', NULL_OPTION);

      expect(wrapper.emitted('update:value')).toStrictEqual([[null]]);
    });

    it('should be a text input without reference', () => {
      const wrapper = render({ type: 'reference[x]' });

      expect(input(wrapper).props('type')).toStrictEqual('text');
      expect(select(wrapper).exists()).toStrictEqual(false);
    });

    it('should show the partial hint with the options count', () => {
      const wrapper = render({ type: 'reference[x]' }, undefined, { reference: { ...reference, partial: true } });

      expect(wrapper.find('[data-testid="api-ui-reference-partial"]').text()).toStrictEqual('internalApiUi.form.referencePartial {"count":2}');
    });

    it('should show no partial hint when not partial', () => {
      const wrapper = render({ type: 'reference[x]' }, undefined, { reference });

      expect(wrapper.find('[data-testid="api-ui-reference-partial"]').exists()).toStrictEqual(false);
    });
  });

  describe('titles', () => {
    it.each([
      ['array[string]', ArrayList],
      ['map[string]', KeyValue],
    ])('should show the name as the title of %s by default', (type, component) => {
      expect(render({ type }).findComponent(component).props('title')).toStrictEqual('f');
    });

    it.each([
      ['array[string]', ArrayList],
      ['map[string]', KeyValue],
    ])('should show no title for %s when not titled', (type, component) => {
      expect(render({ type }, undefined, { titled: false }).findComponent(component).props('title')).toBeFalsy();
    });
  });
});
