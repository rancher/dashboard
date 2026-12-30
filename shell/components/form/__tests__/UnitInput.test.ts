import fs from 'fs';
import path from 'path';
import { compileString } from 'sass';
import postcss from 'postcss';
import { compileStyle, parse } from '@vue/compiler-sfc';
import { mount } from '@vue/test-utils';
import { UNITS } from '@shell/utils/units';
import UnitInput from '@shell/components/form/UnitInput.vue';
import LabeledInput from '@components/Form/LabeledInput/LabeledInput.vue';
import { defineComponent } from 'vue';

describe('component: UnitInput', () => {
  it('should render the UnitInput component with basic config', () => {
    const wrapper = mount(UnitInput, { props: { value: 1 } });

    expect(wrapper.isVisible()).toBe(true);
  });

  it('a11y: adding ARIA props should correctly fill out the appropriate fields on the component', () => {
    const baseUnit = 'B';
    const wrapper = mount(UnitInput,
      {
        props: {
          value:    1,
          baseUnit,
          disabled: true
        }
      }
    );

    const inputElement = wrapper.find('input');
    const unitDisplay = wrapper.find('.addon');

    expect(wrapper.findComponent(LabeledInput as any).exists()).toBe(true);
    expect(inputElement.attributes('aria-describedby')).toBe(wrapper.vm.describedById);
    expect(unitDisplay.attributes('id')).toBe(wrapper.vm.describedById);
    expect(inputElement.attributes('aria-disabled')).toBe('true');
    expect(inputElement.attributes('disabled')).toBeDefined();
  });

  it.each(['blur', 'update:value'])('should emit input event when "%p" is fired', async(event) => {
    const wrapper = mount(UnitInput, { props: { value: 1, delay: 0 } });
    const input = wrapper.find('input');

    await input.setValue(2);
    await input.setValue(4);
    input.trigger(event);

    expect(wrapper.emitted('update:value')).toBeTruthy();
    expect(wrapper.emitted('update:value')![1]).toStrictEqual([4]);
  });

  it.each([
    ['view', true],
    ['edit', false],
  ])('should contain input disabled status %p when in %p mode', (mode, status) => {
    const wrapper = mount(UnitInput, {
      props: {
        value: 1,
        mode
      }
    });
    const inputElement = wrapper.find('input').element as HTMLInputElement;

    expect(inputElement.disabled).toStrictEqual(status);
  });

  it.each([
    ['1000m', '1'],
    ['2G', '2000000000'],
    ['3', '3'],
  ])('should parse values with SI modifier %p and return %p', (value, expected) => {
    const wrapper = mount(UnitInput, { props: { value } });
    const label = wrapper.findComponent(LabeledInput);

    expect(label.props('value')).toBe(expected);
  });

  it('should display prefix before unit', () => {
    const inputExponent = 2;
    const baseUnit = 'B';
    const wrapper = mount(UnitInput, {
      props: {
        value: 1,
        inputExponent,
        baseUnit,
      }
    });
    const expectedUnits = `${ UNITS[inputExponent] }${ baseUnit }`;

    const suffixDiv = wrapper.find('.addon');

    expect(suffixDiv.element.textContent).toContain(expectedUnits);
  });

  it.each([
    [true, '3G'],
    [false, 3000000000],
  ])('should (%p) force use of SI modifier and return %p', async(outputModifier, expected) => {
    const wrapper = mount(UnitInput, {
      props: {
        value: 1, inputExponent: 3, outputModifier: !outputModifier
      }
    });
    const inputWrapper = wrapper.find('input');

    await wrapper.setProps({ outputModifier });
    await inputWrapper.setValue(3);
    inputWrapper.trigger('blur');

    expect(wrapper.emitted('update:value')![0][0]).toBe(expected);
  });

  it('should display defined SI unit', async() => {
    const inputExponent = 3;
    const wrapper = mount(UnitInput, {
      props: {
        value:          1,
        inputExponent,
        outputModifier: true,
      }
    });
    const input = wrapper.find('input');

    await input.setValue(2);
    input.trigger('blur');

    expect(wrapper.emitted('update:value')![0][0]).toContain(UNITS[inputExponent]);
  });

  it.each([
    [1024, 'MiB'],
    [1000, 'MB'],
  ])('based on increment %p and exponent M, it should use binary modifier and return unit %p', (increment, expected) => {
    const wrapper = mount(UnitInput, {
      props: {
        value: 1, inputExponent: 2, increment
      }
    });

    expect(wrapper.find('.addon').text()).toBe(expected);
  });

  it.each([
    ['string'],
    ['number'],
  ])('should force emission of value type as %p', (outputAs) => {
    const wrapper = mount(UnitInput, {
      props: {
        value: 1, inputExponent: 3, outputAs
      }
    });

    const input = wrapper.find('input');

    input.setValue(2);
    input.trigger('blur');

    expect(typeof wrapper.emitted('update:value')![0][0]).toBe(outputAs);
  });

  it.each([
    [undefined, 'MB'],
    ['Coolio', 'MCoolio'],
  ])('should appended base unit %p value to SI modifier and return %p', (baseUnit, expected) => {
    const wrapper = mount(UnitInput, {
      props: {
        value: 1, baseUnit, inputExponent: 2
      }
    });
    const addonText = wrapper.find('.addon').text();

    expect(addonText).toBe(expected);
  });

  it('should display suffix outside of the value', async() => {
    const suffix = 'seconds';
    const wrapper = mount(UnitInput, { props: { value: 1, suffix } });

    expect(wrapper.find('.addon').text()).toBe(suffix);
    expect(wrapper.find('input').element.value).toStrictEqual('1');
  });

  it('should emit the value without the suffix', async() => {
    const wrapper = mount(UnitInput, { props: { value: 1, suffix: 'seconds' } });
    const input = wrapper.find('input');

    await input.setValue(2);
    await input.trigger('blur');

    expect(wrapper.emitted('update:value')![0][0]).toStrictEqual(2);
  });

  it('should format value to a valid integer', () => {
    const wrapper = mount(UnitInput);
    const value = '096';
    const expectation = 96;
    const input = wrapper.find('input');

    input.setValue(value);
    input.trigger('blur');

    expect(wrapper.emitted('update:value')![0][0]).toBe(expectation);
  });

  it('should not correct value to a valid integer while typing', () => {
    const value = 5096;
    const delay = 1;
    const wrapper = mount(UnitInput, { props: { delay } });
    const input = wrapper.find('input');

    input.setValue('4096');
    input.setValue('096');
    input.setValue(value);
    input.trigger('blur');

    expect(wrapper.emitted('update:value')).toBeTruthy();
    expect(wrapper.emitted('update:value')![0][0]).toBe(value);
  });

  describe.each([
    ['123m', -1, 1000, 'CPUs', true],
    // ['123Mi', 2, 1024, '', true],
  ])('given real use case with value %p, exponent %p, increment %p, baseUnit %p, modifier %p', (value, inputExponent, increment, baseUnit, outputModifier) => {
    it('should display input value 123', () => {
      const wrapper = mount(UnitInput, {
        props: {
          value,
          inputExponent,
          increment,
          outputModifier,
          baseUnit
        }
      });

      const inputElement = wrapper.find('input').element as HTMLInputElement;

      expect(inputElement.value).toBe('123');
    });

    it.each(['update:value', 'blur'])('on %p 123 should display input value 123', async(trigger) => {
      const wrapper = mount(UnitInput, {
        props: {
          value: '0',
          inputExponent,
          increment,
          outputModifier,
          baseUnit
        }
      });
      const input = wrapper.find('input');

      await input.setValue('123');
      await input.trigger(trigger);

      expect(wrapper.emitted('update:value')).toBeTruthy();
      expect(input.element.value).toBe('123');
    });

    it('should keep parent value to 123 on input', async() => {
      const ParentComponent = defineComponent({
        components: { UnitInput },
        template:   `
          <UnitInput
            :value="value"
            :input-exponent="inputExponent"
            :output-modifier="outputModifier"
            :base-unit="baseUnit"
            @update:value="event => value = event.target.value"
          />
        `,
        data() {
          return {
            value, inputExponent, outputModifier, baseUnit
          };
        }
      });
      const wrapper = mount(ParentComponent);
      const input = wrapper.find('input');

      await input.trigger('update:value');

      expect(input.element.value).toBe('123');
    });
  });

  describe('validation tooltip spacing', () => {
    it('should add with-error class to unit suffix when validation fails and remove it when valid', async() => {
      const wrapper = mount(UnitInput, {
        props: {
          value:         '',
          inputExponent: -1,
          baseUnit:      'CPUs',
          requireDirty:  false,
          rules:         [(v: string) => (!v ? 'Required' : undefined)],
        }
      });

      await wrapper.vm.$nextTick();

      expect(wrapper.find('.addon').classes()).toContain('with-error');
      expect(wrapper.find('.addon').classes()).not.toContain('with-tooltip');
      expect(wrapper.emitted('update:validation')?.[0]).toStrictEqual([false]);

      await wrapper.setProps({ value: '100m' });
      await wrapper.vm.$nextTick();

      expect(wrapper.find('.addon').classes()).not.toContain('with-error');
      const validationEvents = wrapper.emitted('update:validation');

      expect(validationEvents?.[validationEvents.length - 1]).toStrictEqual([true]);
    });

    it('should not add with-error initially when requireDirty is true, then add it on focus/blur and remove when valid', async() => {
      const wrapper = mount(UnitInput, {
        props: {
          value:         '',
          inputExponent: -1,
          baseUnit:      'CPUs',
          rules:         [(v: string) => (!v ? 'Required' : undefined)],
        }
      });

      await wrapper.vm.$nextTick();
      expect(wrapper.find('.addon').classes()).not.toContain('with-error');

      const input = wrapper.find('input');

      await input.trigger('focus');
      await input.trigger('blur');
      await wrapper.vm.$nextTick();

      expect(wrapper.find('.addon').classes()).toContain('with-error');

      await wrapper.setProps({ value: '100m' });
      await wrapper.vm.$nextTick();

      expect(wrapper.find('.addon').classes()).not.toContain('with-error');
    });
  });

  describe('unit suffix padding', () => {
    const SCOPE_ID = 'data-v-unit-input';
    const failingRule = () => 'Invalid';
    let styleTag: HTMLStyleElement;

    beforeAll(() => {
      const filename = path.resolve(__dirname, '../UnitInput.vue');
      const [style] = parse(fs.readFileSync(filename, 'utf8'), { filename }).descriptor.styles;
      const { code: unitInputCss, errors } = compileStyle({
        id: SCOPE_ID, filename, source: style.content, scoped: style.scoped, preprocessLang: 'scss'
      });
      const globalCss = compileString(
        '@import "base/variables"; @import "base/functions"; @import "base/color"; @import "themes/modern"; @import "global/labeled-input";',
        {
          loadPaths:           [path.resolve(__dirname, '../../../assets/styles')],
          quietDeps:           true,
          silenceDeprecations: ['import', 'global-builtin', 'color-functions'],
        }
      ).css;

      if (errors.length) {
        throw errors[0];
      }

      const rules: { css: string, specificity: number }[] = [];

      postcss.parse(`${ unitInputCss }\n${ globalCss }`).walkRules(/\.addon/, (rule) => {
        rule.selectors.forEach((selector) => rules.push({
          css:         rule.clone({ selector }).toString(),
          specificity: selector.match(/\.[\w-]+|\[[^\]]+\]/g)?.length || 0
        }));
      });

      const rulesInCascadeOrder = rules.sort((a, b) => a.specificity - b.specificity);

      styleTag = document.createElement('style');
      styleTag.textContent = rulesInCascadeOrder.map(({ css }) => css).join('\n');
      document.head.appendChild(styleTag);
    });

    afterAll(() => {
      styleTag.remove();
    });

    it.each([
      ['the default padding without a tooltip or an error', {}, '12px', '12px'],
      ['room for the icon with a tooltip', { tooltip: 'More about this field' }, '12px', '42px'],
      ['room for the icon with a tooltip key', { tooltipKey: 'some.key' }, '12px', '42px'],
      ['room for the icon with an error', { rules: [failingRule], requireDirty: false }, '6px', '20px'],
      ['room for both icons with a tooltip and an error', {
        tooltip: 'More about this field', rules: [failingRule], requireDirty: false
      }, '6px', '42px'],
    ])('should have %s when the global styles load last', async(_, props, paddingLeft, paddingRight) => {
      const wrapper = mount(UnitInput, {
        props: {
          value: 1, suffix: 'Seconds', ...props
        },
        attachTo: document.body
      });

      await wrapper.vm.$nextTick();

      const suffix = wrapper.find('[data-testid="unit-input-suffix"]').element;

      suffix.setAttribute(SCOPE_ID, '');

      expect(window.getComputedStyle(suffix).paddingLeft).toStrictEqual(paddingLeft);
      expect(window.getComputedStyle(suffix).paddingRight).toStrictEqual(paddingRight);

      wrapper.unmount();
    });
  });
});
