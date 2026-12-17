import { defineComponent, h, ref, type Ref } from 'vue';
import { flushPromises, mount } from '@vue/test-utils';
import { useForm } from 'vee-validate';
import { toTypedSchema } from '@vee-validate/zod';
import { z } from 'zod';
import { useFieldControl, type FieldControlProps } from './useFieldControl';

type Options = Partial<Parameters<typeof useFieldControl<string[]>>[0]>;

let field!: ReturnType<typeof useFieldControl<string[]>>;
let model!: Ref<string[] | undefined>;

/**
 * Mounts a control whose value is a list, like a multiple select.
 */
const mountControl = (props: FieldControlProps<string[]> = {}, options: Options = {}, { attrs = {}, withForm = false } = {}) => {
  const Control = defineComponent({
    inheritAttrs: false,
    setup() {
      model = ref<string[] | undefined>(['a', 'b']);
      field = useFieldControl({
        props, model, clearValue: () => [], focus: () => {}, ...options
      });

      return () => h('span');
    },
  });

  const Form = defineComponent({
    setup() {
      useForm({ validationSchema: toTypedSchema(z.object({ items: z.array(z.string()).min(1, 'Pick one') })) });

      return () => h(Control, attrs);
    },
  });

  return mount(withForm ? Form : Control, { attrs: withForm ? {} : attrs });
};

describe('useFieldControl', () => {
  describe('attributes', () => {
    it('passes attributes other than class, style and aria-describedby to the control', () => {
      mountControl({}, {}, {
        attrs: {
          class: 'extra', style: 'color: red', 'aria-describedby': 'hint', 'data-testid': 'items'
        }
      });

      expect(field.controlAttrs.value).toStrictEqual({ 'data-testid': 'items' });
    });

    it.each([
      ['both ids', 'field-helper', { 'aria-describedby': 'hint' }, 'field-helper hint'],
      ['the field id', 'field-helper', {}, 'field-helper'],
      ['the caller id', undefined, { 'aria-describedby': 'hint' }, 'hint'],
      ['nothing', undefined, {}, undefined],
    ])('describes the control by %s', (_, fieldDescribedby, attrs, expected) => {
      mountControl({}, {}, { attrs });

      expect(field.describedby(fieldDescribedby)).toStrictEqual(expected);
    });
  });

  describe('field props', () => {
    it('passes the field props through, with the validation message and status', () => {
      mountControl({
        id: 'items', label: 'Items', size: 'large', required: true, helperText: 'Help', validationMessage: 'Bad', validationStatus: 'warning'
      }, {}, { attrs: { style: 'color: red' } });

      expect(field.fieldProps.value).toStrictEqual({
        id:                'items',
        style:             'color: red',
        mode:              undefined,
        disabled:          undefined,
        size:              'large',
        label:             'Items',
        required:          true,
        tooltip:           undefined,
        helperText:        'Help',
        validationMessage: 'Bad',
        validationStatus:  'warning',
        resettable:        false,
      });
    });

    it.each([
      ['no reset value', undefined, undefined, false],
      ['a different reset value', ['a'], undefined, true],
      ['an equal array, which === does not match', ['a', 'b'], undefined, true],
      ['a reset value matchesReset accepts', ['b', 'a'], (value: string[] | undefined, reset: string[]) => [...(value ?? [])].sort().join() === [...reset].sort().join(), false],
    ])('works out resettable with %s', (_, resetValue, matchesReset, expected) => {
      mountControl({ resetValue }, { matchesReset });

      expect(field.fieldProps.value.resettable).toStrictEqual(expected);
    });
  });

  describe('clear', () => {
    it('sets the clear value, then calls onClear and focus', () => {
      const calls: string[] = [];

      mountControl({}, { onClear: () => calls.push(`clear:${ model.value }`), focus: () => calls.push('focus') });
      field.clear();

      expect([model.value, calls]).toStrictEqual([[], ['clear:', 'focus']]);
    });

    it('shows the schema error at once', async() => {
      mountControl({ name: 'items' }, {}, { withForm: true });
      await flushPromises();
      field.clear();
      await new Promise((resolve) => setTimeout(resolve, 20));
      await flushPromises();

      expect(field.validation.message.value).toStrictEqual('Pick one');
    });
  });

  describe('reset', () => {
    it('sets the reset value, then calls onReset and focus', () => {
      const calls: string[] = [];

      mountControl({ resetValue: ['c'] }, { onReset: () => calls.push(`reset:${ model.value }`), focus: () => calls.push('focus') });
      field.reset();

      expect([model.value, calls]).toStrictEqual([['c'], ['reset:c', 'focus']]);
    });

    it('sets the value toResetValue returns', () => {
      const resetValue = ['c'];

      mountControl({ resetValue }, { toResetValue: (value) => [...value] });
      field.reset();

      expect([model.value, model.value === resetValue]).toStrictEqual([['c'], false]);
    });
  });
});
