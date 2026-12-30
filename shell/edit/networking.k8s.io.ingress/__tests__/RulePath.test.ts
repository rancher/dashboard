import { readFileSync } from 'fs';
import { resolve } from 'path';
import { mount, VueWrapper } from '@vue/test-utils';
import { compileStyle, parse } from '@vue/compiler-sfc';
import RulePath from '@shell/edit/networking.k8s.io.ingress/RulePath.vue';

const RULE_PATH_SCOPE_ID = 'data-v-rule-path';

const ingress = {
  showPathType:        true,
  serviceNamePath:     'service.name',
  servicePortPath:     'service.port.number',
  servicePortNamePath: 'service.port.name',
};

const pathWithServicePort = () => ({
  path:     '/test',
  pathType: 'Prefix',
  backend:  { service: { name: 'web', port: { number: 80 } } },
});

const serviceTargets = [{
  label: 'web', value: 'web', ports: [80],
}];

const compileRulePathStyles = (): string => {
  const filename = resolve(__dirname, '../RulePath.vue');
  const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename });

  return descriptor.styles.map((style) => {
    const { code, errors } = compileStyle({
      id:             RULE_PATH_SCOPE_ID,
      filename,
      source:         style.content,
      scoped:         style.scoped,
      preprocessLang: style.lang as 'scss',
    });

    if (errors.length) {
      throw errors[0];
    }

    return code;
  }).join('\n');
};

describe('component: networking.k8s.io.ingress/RulePath', () => {
  let styleTag: HTMLStyleElement;
  let wrapper: VueWrapper<any>;

  beforeAll(() => {
    styleTag = document.createElement('style');
    styleTag.textContent = compileRulePathStyles();
    document.head.appendChild(styleTag);
  });

  afterAll(() => {
    styleTag.remove();
  });

  beforeEach(() => {
    wrapper = mount(RulePath, {
      props: {
        value: pathWithServicePort(), serviceTargets, ingress,
      },
      attachTo: document.body,
    });

    wrapper.element.setAttribute(RULE_PATH_SCOPE_ID, '');
  });

  afterEach(() => {
    wrapper.unmount();
  });

  it('keeps a minimum width on the path type select', () => {
    const select = wrapper.find('.rule-path .in-input.unlabeled-select');

    expect(select.exists()).toBe(true);
    expect(window.getComputedStyle(select.element).minWidth).toStrictEqual('200px');
  });

  it('passes joinedRight to InputWithSelect and applies target-select-joined when showPathType is true', () => {
    const inputWithSelect = wrapper.findComponent({ name: 'InputWithSelect' });
    const targetSelect = wrapper.find('[data-testid="ingress-rule-target"] .target-select-joined');

    expect(inputWithSelect.props('joinedRight')).toBe(true);
    expect(targetSelect.exists()).toBe(true);
    targetSelect.element.setAttribute(RULE_PATH_SCOPE_ID, '');
    expect(window.getComputedStyle(targetSelect.element).borderTopLeftRadius).toStrictEqual('0');
    expect(window.getComputedStyle(targetSelect.element).borderBottomLeftRadius).toStrictEqual('0');
  });

  it.each([
    ['target service', '.col.span-3 .unlabeled-select'],
    ['port', '.col.span-2 .unlabeled-select'],
  ])('lets the %s select fit its column so it cannot cover the remove button', (_, selector) => {
    const select = wrapper.find(`.rule-path ${ selector }`);

    expect(select.exists()).toBe(true);
    expect(window.getComputedStyle(select.element).minWidth).toStrictEqual('');
  });
});

describe('component: networking.k8s.io.ingress/RulePath in a form', () => {
  let form: HTMLFormElement;
  let submit: jest.Mock;
  let wrapper: VueWrapper<any>;

  beforeEach(() => {
    form = document.createElement('form');
    submit = jest.fn((event: Event) => event.preventDefault());
    form.addEventListener('submit', submit);
    document.body.appendChild(form);

    wrapper = mount(RulePath, {
      props: {
        value: pathWithServicePort(), serviceTargets, ingress,
      },
      attachTo: form,
    });
  });

  afterEach(() => {
    wrapper.unmount();
    form.remove();
  });

  it('does not give the form a default button, so pressing Enter in a field cannot click Remove', () => {
    expect(wrapper.find('.rule-path > button').text()).toStrictEqual('%ingress.rules.removePath%');
    expect(form.querySelector(':default')).toBeNull();
  });

  it('asks to be removed when Remove is clicked, without submitting the form', async() => {
    await wrapper.find('.rule-path > button').trigger('click');

    expect(wrapper.emitted('remove')).toStrictEqual([[]]);
    expect(submit).toHaveBeenCalledTimes(0);
  });
});

describe('component: networking.k8s.io.ingress/RulePath path validation and sync', () => {
  let wrapper: VueWrapper<any>;

  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    wrapper?.unmount();
    jest.useRealTimers();
  });

  it('initializes pathType to Prefix and path to empty string on a new path row, and handles cleared serviceName safely', () => {
    wrapper = mount(RulePath, {
      props: {
        value: { id: 'new-1' }, serviceTargets, ingress,
      },
    });

    const targetSelect = wrapper.find('[data-testid="ingress-rule-target"]').findComponent({ name: 'Select' });

    targetSelect.vm.$emit('update:value', { label: 'web', value: 'web' });
    wrapper.vm.servicePort = 80;
    wrapper.vm.flushUpdate();

    expect((wrapper.emitted('update:value') as any[][]).pop()).toStrictEqual([{
      id:       'new-1',
      path:     '',
      pathType: 'Prefix',
      backend:  { service: { name: 'web', port: { number: 80 } } },
    }]);

    targetSelect.vm.$emit('update:value', null);

    expect((wrapper.emitted('update:value') as any[][]).pop()).toStrictEqual([{
      id:       'new-1',
      path:     '',
      pathType: 'Prefix',
      backend:  { service: { name: null, port: { name: '' } } },
    }]);
  });

  it('preserves numeric port 0 and named port fallback (including empty number) on mount', () => {
    wrapper = mount(RulePath, {
      props: {
        value: {
          id:       'p0',
          path:     '',
          pathType: 'Prefix',
          backend:  { service: { name: '', port: { number: 0 } } },
        },
        serviceTargets,
        ingress,
      },
    });

    expect(wrapper.vm.servicePort).toStrictEqual(0);
    expect(wrapper.vm.showPathRequiredImmediately).toBe(true);
    wrapper.unmount();

    wrapper = mount(RulePath, {
      props: {
        value: {
          id:       'p-named',
          path:     '/app',
          pathType: 'Prefix',
          backend:  { service: { name: 'web', port: { number: '', name: 'http' } } },
        },
        serviceTargets,
        ingress,
      },
    });

    expect(wrapper.vm.servicePort).toStrictEqual('http');
  });

  it('gates required path validation on blur when row is empty and preserves incoming rules', async() => {
    const existingRule = (val: string) => val && !val.startsWith('/') ? 'must start with /' : undefined;

    wrapper = mount(RulePath, {
      props: {
        value: { id: 'p1' },
        serviceTargets,
        ingress,
        rules: { path: [existingRule] },
      },
    });

    const inputWithSelect = wrapper.findComponent({ name: 'InputWithSelect' });
    const labeledInput = wrapper.findComponent({ name: 'LabeledInput' });
    const pathInput = wrapper.find('[data-testid="ingress-rule-path-input"]');
    const tooltipSelector = '[data-testid="ingress-rule-path"] [data-testid="labeledTooltip-info-icon"]';

    expect(inputWithSelect.props('textRequired')).toBe(true);
    expect(labeledInput.props('requireDirty')).toBe(true);
    expect(wrapper.vm.pathRules).toHaveLength(2);
    expect(wrapper.vm.pathRules[0].name).toStrictEqual('required');
    expect(wrapper.vm.pathRules[1]).toBe(existingRule);
    expect(wrapper.vm.pathRules[0]('')).toStrictEqual('%validation.required%');
    expect(wrapper.vm.pathRules[0]('/ok')).toBeUndefined();
    expect(pathInput.attributes('aria-required')).toStrictEqual('true');

    await pathInput.trigger('focus');
    expect(wrapper.find(tooltipSelector).exists()).toBe(false);

    await pathInput.trigger('blur');
    expect(wrapper.find(tooltipSelector).exists()).toBe(true);
  });

  it('shows the required path tooltip immediately without focus or blur when a backend is selected', async() => {
    wrapper = mount(RulePath, {
      props: {
        value: { id: 'p-immediate' },
        serviceTargets,
        ingress,
      },
      global: {
        mocks: {
          $store: { getters: { 'i18n/t': (key: string) => `%${ key }%` } },
          t(this: any, key: string) {
            return this.$store.getters['i18n/t'](key);
          },
        },
      },
    });

    const tooltipSelector = '[data-testid="ingress-rule-path"] [data-testid="labeledTooltip-info-icon"]';
    const targetSelect = wrapper.find('[data-testid="ingress-rule-target"]').findComponent({ name: 'Select' });

    expect(wrapper.find(tooltipSelector).exists()).toBe(false);

    targetSelect.vm.$emit('update:value', { label: '' });
    await wrapper.vm.$nextTick();
    expect(wrapper.find(tooltipSelector).exists()).toBe(false);

    targetSelect.vm.$emit('update:value', 'web');
    await wrapper.vm.$nextTick();
    expect(wrapper.find(tooltipSelector).exists()).toBe(true);
  });

  it('emits the chosen port without waiting for the debounce', () => {
    wrapper = mount(RulePath, {
      props: {
        value: { id: 'p4', backend: { service: { name: 'web' } } },
        serviceTargets,
        ingress,
      },
    });

    const portSelect = wrapper.find('[data-testid="ingress-rule-port"]').findComponent({ name: 'Select' });

    portSelect.vm.$emit('update:value', 80);

    expect((wrapper.emitted('update:value') as any[][])[0][0].backend.service.port).toStrictEqual({ number: 80 });
  });

  it('does not run a pending update after unmount', () => {
    const update = jest.spyOn((RulePath as any).methods, 'update');

    try {
      wrapper = mount(RulePath, {
        props: {
          value: { id: 'p5' },
          serviceTargets,
          ingress,
        },
      });

      wrapper.findComponent({ name: 'InputWithSelect' }).vm.$emit('update:value', { selected: 'Prefix', text: '/x' });
      wrapper.unmount();
      jest.advanceTimersByTime(500);

      expect(update).toHaveBeenCalledTimes(0);
    } finally {
      update.mockRestore();
    }
  });

  it('cancels pending debounce and flushes immediately on pathType changes, debounces text edits, and cancels on unmount', async() => {
    const onUpdate = jest.fn();
    const absolutePathRule = (val: string) => val && !val.startsWith('/') ? 'must start with /' : undefined;

    wrapper = mount(RulePath, {
      props: {
        value:            { id: 'p2' },
        serviceTargets,
        ingress,
        rules:            { path: [absolutePathRule] },
        'onUpdate:value': onUpdate,
      },
    });

    const inputWithSelect = wrapper.findComponent({ name: 'InputWithSelect' });
    const tooltipSelector = '[data-testid="ingress-rule-path"] [data-testid="labeledTooltip-info-icon"]';

    inputWithSelect.vm.$emit('update:value', { selected: 'Prefix', text: '' });
    expect(wrapper.emitted('update:value')).toBeUndefined();

    inputWithSelect.vm.$emit('update:value', { selected: 'Exact', text: '' });
    await wrapper.vm.$nextTick();

    expect(wrapper.emitted('update:value')).toHaveLength(1);
    expect((wrapper.emitted('update:value') as any[][])[0][0].pathType).toStrictEqual('Exact');
    expect(wrapper.vm.showPathRequiredImmediately).toBe(true);
    expect(wrapper.vm.isPathRequired).toBe(true);
    expect(wrapper.find(tooltipSelector).exists()).toBe(true);

    jest.advanceTimersByTime(500);
    expect(wrapper.emitted('update:value')).toHaveLength(1);

    inputWithSelect.vm.$emit('update:value', { selected: 'ImplementationSpecific', text: '' });
    await wrapper.vm.$nextTick();

    expect(wrapper.emitted('update:value')).toHaveLength(2);
    expect((wrapper.emitted('update:value') as any[][])[1][0].pathType).toStrictEqual('ImplementationSpecific');
    expect(wrapper.vm.isPathRequired).toBe(false);
    expect(wrapper.vm.pathRules).toStrictEqual([absolutePathRule]);
    expect(wrapper.find('[data-testid="ingress-rule-path-input"]').exists()).toBe(true);
    expect(wrapper.find(tooltipSelector).exists()).toBe(false);

    inputWithSelect.vm.$emit('update:value', { selected: 'ImplementationSpecific', text: '/api' });
    expect(wrapper.emitted('update:value')).toHaveLength(2);
    jest.advanceTimersByTime(500);
    expect(wrapper.emitted('update:value')).toHaveLength(3);
    expect((wrapper.emitted('update:value') as any[][])[2][0].path).toStrictEqual('/api');

    inputWithSelect.vm.$emit('update:value', { selected: 'ImplementationSpecific', text: '/unmounted' });
    wrapper.unmount();
    jest.advanceTimersByTime(500);
    expect(onUpdate).toHaveBeenCalledTimes(3);
  });

  it('does not require path and still exposes data-testid when ingress.showPathType is false', () => {
    wrapper = mount(RulePath, {
      props: {
        value: {
          id: 'p3', path: '', pathType: 'Prefix'
        },
        serviceTargets,
        ingress: { ...ingress, showPathType: false },
        rules:   {},
      },
    });

    expect(wrapper.vm.isPathRequired).toBe(false);
    expect(wrapper.vm.pathRules).toStrictEqual([]);
    expect(wrapper.find('[data-testid="ingress-rule-path"] [data-testid="ingress-rule-path-input"]').exists()).toBe(true);
  });
});
