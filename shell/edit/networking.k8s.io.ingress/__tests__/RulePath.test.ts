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

  it('initializes pathType to Prefix and path to empty string on a new path row', () => {
    wrapper = mount(RulePath, {
      props: {
        value: { id: 'new-1' }, serviceTargets, ingress,
      },
    });

    wrapper.vm.serviceName = 'web';
    wrapper.vm.servicePort = 80;
    wrapper.vm.update();

    expect(wrapper.emitted('update:value')).toStrictEqual([[{
      id:       'new-1',
      path:     '',
      pathType: 'Prefix',
      backend:  { service: { name: 'web', port: { number: 80 } } },
    }]]);
  });

  it('preserves numeric port 0 on mount and treats it as a populated backend', () => {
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
  });

  it('gates required path validation on blur when row is empty, and shows it immediately when backend or Exact is set', async() => {
    wrapper = mount(RulePath, {
      props: {
        value: { id: 'p1' }, serviceTargets, ingress,
      },
    });

    const inputWithSelect = wrapper.findComponent({ name: 'InputWithSelect' });
    const pathInput = wrapper.find('input.no-label');

    expect(inputWithSelect.props('textRequired')).toBe(true);
    expect(inputWithSelect.attributes('require-dirty')).toBeUndefined();
    expect(wrapper.vm.showPathRequiredImmediately).toBe(false);
    expect(wrapper.vm.pathRules[0].name).toStrictEqual('required');
    expect(wrapper.vm.pathRules[0]('')).toStrictEqual('%validation.required%');
    expect(wrapper.vm.pathRules[0]('/ok')).toBeUndefined();
    expect(pathInput.attributes('aria-required')).toStrictEqual('true');

    await pathInput.trigger('focus');
    expect(wrapper.find('.labeled-tooltip.error').exists()).toBe(false);

    wrapper.vm.serviceName = 'web';
    await wrapper.vm.$nextTick();

    expect(wrapper.vm.showPathRequiredImmediately).toBe(true);
    expect(wrapper.vm.pathRules[0].name).toStrictEqual('pathRequired');
    expect(wrapper.vm.pathRules[0]('')).toStrictEqual('%validation.required%');
    expect(wrapper.vm.pathRules[0]('/ok')).toBeUndefined();
    expect(wrapper.find('.labeled-tooltip.error').exists()).toBe(true);
  });

  it('flushes immediately on pathType changes and debounces path text edits', async() => {
    wrapper = mount(RulePath, {
      props: {
        value: { id: 'p2' }, serviceTargets, ingress,
      },
    });

    const inputWithSelect = wrapper.findComponent({ name: 'InputWithSelect' });

    inputWithSelect.vm.$emit('update:value', { selected: 'Exact', text: '' });
    await wrapper.vm.$nextTick();

    expect(wrapper.emitted('update:value')).toHaveLength(1);
    expect((wrapper.emitted('update:value') as any[][])[0][0].pathType).toStrictEqual('Exact');
    expect(wrapper.vm.showPathRequiredImmediately).toBe(true);
    expect(wrapper.vm.isPathRequired).toBe(true);
    expect(wrapper.find('.labeled-tooltip.error').exists()).toBe(true);

    inputWithSelect.vm.$emit('update:value', { selected: 'ImplementationSpecific', text: '' });
    await wrapper.vm.$nextTick();

    expect(wrapper.emitted('update:value')).toHaveLength(2);
    expect((wrapper.emitted('update:value') as any[][])[1][0].pathType).toStrictEqual('ImplementationSpecific');
    expect(wrapper.vm.isPathRequired).toBe(false);
    expect(wrapper.vm.pathRules).toStrictEqual([]);
    expect(wrapper.find('.labeled-tooltip.error').exists()).toBe(false);

    inputWithSelect.vm.$emit('update:value', { selected: 'ImplementationSpecific', text: '/api' });
    expect(wrapper.emitted('update:value')).toHaveLength(2);
    jest.advanceTimersByTime(500);
    expect(wrapper.emitted('update:value')).toHaveLength(3);
    expect((wrapper.emitted('update:value') as any[][])[2][0].path).toStrictEqual('/api');
  });

  it('does not require path when ingress.showPathType is false', () => {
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
  });
});
