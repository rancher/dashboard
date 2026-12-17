import { defineComponent, h, ref } from 'vue';
import { flushPromises, mount } from '@vue/test-utils';
import { useForm } from 'vee-validate';
import { toTypedSchema } from '@vee-validate/zod';
import { z } from 'zod';
import RcSelect from './RcSelect.vue';
import RcSelectMulti from './RcSelectMulti.vue';
import RcSelectListbox from './RcSelectListbox.vue';
import type { RcSelectOption, RcSelectOptionValue, RcSelectValue } from './types';

const OPTIONS: RcSelectOption[] = [
  { label: 'Apple', value: 'apple' },
  { label: 'Blueberry', value: 'blueberry' },
  { label: 'Cherry', value: 'cherry' },
];

const schema = toTypedSchema(z.object({
  fruit:  z.string('Fruit is required').refine((value) => value !== 'apple', 'Apple is out of season'),
  fruits: z.array(z.string()).min(2, 'Pick at least two'),
}));

// vee-validate debounces schema validation by 5ms
const settle = async() => {
  await new Promise((resolve) => setTimeout(resolve, 20));
  await flushPromises();
};

let wrapper: ReturnType<typeof mount>;

/**
 * A form in the shape the dashboard uses: a zod schema on useForm, the
 * component owning each value, and each select registered by its name.
 */
const mountForm = ({ fruit = 'cherry' as RcSelectValue, fruits = ['apple', 'cherry'] as RcSelectOptionValue[] } = {}) => {
  const values = { fruit: ref(fruit), fruits: ref(fruits) };

  const Form = defineComponent({
    setup() {
      useForm({ validationSchema: schema });

      return () => h('form', [
        h(RcSelect, {
          name:                  'fruit',
          label:                 'Fruit',
          options:               OPTIONS,
          clearable:             true,
          resetValue:            'apple',
          modelValue:            values.fruit.value,
          'onUpdate:modelValue': (value: RcSelectValue) => (values.fruit.value = value),
        }),
        h(RcSelectMulti, {
          name:                  'fruits',
          label:                 'Fruits',
          options:               OPTIONS,
          modelValue:            values.fruits.value,
          'onUpdate:modelValue': (value: RcSelectOptionValue[] | undefined) => (values.fruits.value = value ?? []),
        }),
      ]);
    },
  });

  wrapper = mount(Form, { attachTo: document.body });
};

const fieldOf = (index: number) => {
  const field = wrapper.findAll('.rc-field')[index];
  const select = wrapper.findAllComponents(index ? RcSelectMulti : RcSelect)[0];

  return {
    field,
    combobox: () => field.find('[role="combobox"]'),
    message:  () => (field.find('.rc-field-validation-message').exists() ? field.find('.rc-field-validation-message').text() : undefined),
    option:   async(label: string) => {
      await field.find('[role="combobox"]').trigger('click');
      await flushPromises();

      return select.findComponent(RcSelectListbox).findAll('[role="option"]').find((option) => option.text().startsWith(label))!;
    },
  };
};

describe('rcSelect with vee-validate', () => {
  afterEach(() => {
    wrapper?.unmount();
  });

  it('hides a schema error until the select is touched', async() => {
    mountForm({ fruits: ['apple'] });
    await settle();

    expect([fieldOf(0).message(), fieldOf(1).message()]).toStrictEqual([undefined, undefined]);
  });

  it('shows a schema error as soon as an option is chosen', async() => {
    mountForm();
    const select = fieldOf(0);

    await (await select.option('Apple')).trigger('click');
    await settle();

    expect([select.message(), select.combobox().attributes('aria-invalid')]).toStrictEqual(['Apple is out of season', 'true']);
  });

  it('shows a schema error as soon as the value is cleared', async() => {
    mountForm();
    const select = fieldOf(0);

    await select.field.find('.rc-field-action').trigger('click');
    await settle();

    expect(select.message()).toStrictEqual('Fruit is required');
  });

  it('shows a schema error as soon as the value is reset', async() => {
    mountForm();
    const select = fieldOf(0);

    await select.field.find('.rc-field-reset').trigger('click');
    await settle();

    expect(select.message()).toStrictEqual('Apple is out of season');
  });

  it('shows a schema error once the select loses focus', async() => {
    mountForm({ fruit: 'apple' });
    const select = fieldOf(0);

    await select.combobox().trigger('blur');
    await settle();

    expect(select.message()).toStrictEqual('Apple is out of season');
  });

  it('shows a multiple select schema error as soon as an option is unchecked', async() => {
    mountForm();
    const select = fieldOf(1);

    await (await select.option('Cherry')).trigger('click');
    await settle();

    expect(select.message()).toStrictEqual('Pick at least two');
  });

  it('shows a multiple select schema error as soon as a token is removed', async() => {
    mountForm();
    const select = fieldOf(1);

    await select.field.find('.rc-tag-close').trigger('click');
    await settle();

    expect(select.message()).toStrictEqual('Pick at least two');
  });
});
