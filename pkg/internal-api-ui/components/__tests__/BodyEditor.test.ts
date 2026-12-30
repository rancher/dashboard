import { mount, VueWrapper } from '@vue/test-utils';
import { createStore } from 'vuex';
import { RcCodeMirror } from '@components/RcCodeMirror';
import ButtonGroup from '@shell/components/ButtonGroup.vue';
import BodyEditor from '../BodyEditor.vue';
import SchemaForm from '../SchemaForm.vue';
import { ApiSchemaField } from '../../types/api-schema';

const store = createStore({ getters: { 'i18n/t': () => (key: string) => key } });

const FIELDS: Record<string, ApiSchemaField> = { name: { type: 'string', create: true } };

const STUBS = {
  ButtonGroup: {
    props:    ['value', 'options', 'disabled', 'size'],
    emits:    ['update:value'],
    template: '<div class="button-group" />',
  },
  SchemaForm: {
    props:    ['value', 'fields', 'operation', 'references'],
    emits:    ['update:value', 'update:valid'],
    template: '<div class="schema-form" />',
  },
  RcCodeMirror: {
    props:    ['modelValue', 'language', 'linter', 'lineWrapping', 'extensions'],
    emits:    ['update:modelValue'],
    template: '<div class="code-mirror" />',
  },
};

function render(props: Record<string, unknown> = {}, realEditor = false) {
  const wrapper: VueWrapper<any> = mount(BodyEditor, {
    props: {
      value:            { name: 'a' },
      fields:           FIELDS,
      operation:        'create',
      // As a parent's v-model does
      'onUpdate:value': (value: unknown) => wrapper.setProps({ value }),
      ...props,
    },
    global: {
      plugins: [store],
      mocks:   { t: (key: string, args?: Record<string, unknown>) => (args && Object.keys(args).length ? `${ key } ${ JSON.stringify(args) }` : key) },
      stubs:   realEditor ? { ButtonGroup: STUBS.ButtonGroup, SchemaForm: STUBS.SchemaForm } : STUBS,
    },
  });

  return wrapper;
}

const group = (wrapper: VueWrapper<any>) => wrapper.findComponent(ButtonGroup);
const editor = (wrapper: VueWrapper<any>) => wrapper.findComponent(RcCodeMirror);
const form = (wrapper: VueWrapper<any>) => wrapper.findComponent(SchemaForm);
const views = (wrapper: VueWrapper<any>) => (wrapper.emitted('update:view') || []).map(([view]) => view);
const lastValid = (wrapper: VueWrapper<any>) => (wrapper.emitted('update:valid') || []).slice(-1)[0]?.[0];

async function pick(wrapper: VueWrapper<any>, view: 'form' | 'json') {
  group(wrapper).vm.$emit('update:value', view);
  await wrapper.vm.$nextTick();
}

async function type(wrapper: VueWrapper<any>, text: string) {
  editor(wrapper).vm.$emit('update:modelValue', text);
  await wrapper.vm.$nextTick();
}

describe('component: BodyEditor', () => {
  describe('views', () => {
    it('should start on Form when given fields', () => {
      const wrapper = render();

      expect(group(wrapper).props('value')).toStrictEqual('form');
      expect(form(wrapper).exists()).toStrictEqual(true);
      expect(editor(wrapper).exists()).toStrictEqual(false);
    });

    it('should offer a Form | JSON switch', () => {
      expect(group(render()).props('options').map((option: any) => option.value)).toStrictEqual(['form', 'json']);
    });

    it('should switch between Form and JSON', async() => {
      const wrapper = render();

      await pick(wrapper, 'json');

      expect(editor(wrapper).exists()).toStrictEqual(true);
      expect(form(wrapper).exists()).toStrictEqual(false);

      await pick(wrapper, 'form');

      expect(form(wrapper).exists()).toStrictEqual(true);
      expect(editor(wrapper).exists()).toStrictEqual(false);
    });

    it('should start the JSON view from the pretty printed value', async() => {
      const wrapper = render({ value: { name: 'a', n: [1] } });

      await pick(wrapper, 'json');

      expect(editor(wrapper).props('modelValue')).toStrictEqual(JSON.stringify({ name: 'a', n: [1] }, null, 2));
    });

    it('should start the JSON view again from the value when switched back to', async() => {
      const wrapper = render();

      await pick(wrapper, 'json');
      await wrapper.setProps({ value: { name: 'changed' } });
      await pick(wrapper, 'form');
      await pick(wrapper, 'json');

      expect(editor(wrapper).props('modelValue')).toStrictEqual(JSON.stringify({ name: 'changed' }, null, 2));
    });

    it.each([
      ['null', null],
      ['undefined', undefined],
    ])('should start on JSON, showing it, with %s fields', (_, fields) => {
      const wrapper = render({ fields });

      expect(views(wrapper)).toStrictEqual(['json']);
      expect(editor(wrapper).props('modelValue')).toStrictEqual(JSON.stringify({ name: 'a' }, null, 2));
      expect(form(wrapper).exists()).toStrictEqual(false);
    });

    it('should still offer the switch with no fields, and pass none to the form', async() => {
      const wrapper = render({ fields: null });

      expect(group(wrapper).exists()).toStrictEqual(true);

      await pick(wrapper, 'form');

      expect(form(wrapper).props('fields')).toBeNull();
    });
  });

  describe('switch placement', () => {
    it('should render the switch in place without a toolbar', () => {
      const wrapper = render();

      expect(wrapper.element.contains(group(wrapper).element)).toStrictEqual(true);
    });

    it('should teleport the switch into the toolbar when given', () => {
      const toolbar = document.createElement('div');

      document.body.appendChild(toolbar);

      const wrapper = render({ toolbar });

      expect(toolbar.contains(group(wrapper).element)).toStrictEqual(true);
      expect(wrapper.element.contains(group(wrapper).element)).toStrictEqual(false);

      wrapper.unmount();
      toolbar.remove();
    });

    it('should make the switch medium', () => {
      expect(group(render()).props('size')).toStrictEqual('medium');
    });

    it('should emit update:view for the start view and each switch', async() => {
      const wrapper = render();

      await pick(wrapper, 'json');
      await pick(wrapper, 'form');

      expect(views(wrapper)).toStrictEqual(['form', 'json', 'form']);
    });

    it('should give the JSON editor a theme that scrolls inside', async() => {
      const wrapper = render({ fields: null }, true);

      await wrapper.vm.$nextTick();

      const css = Array.from(document.querySelectorAll('style')).map((style) => style.textContent).join('\n');

      expect(css).toMatch(/\.cm-scroller\s*\{[^}]*overflow:\s*auto/);
      wrapper.unmount();
    });
  });

  describe('json editing', () => {
    it('should emit the parsed body and valid for valid JSON', async() => {
      const wrapper = render({ fields: null });

      await type(wrapper, '{"name":"b"}');

      expect(wrapper.emitted('update:value')).toStrictEqual([[{ name: 'b' }]]);
      expect(lastValid(wrapper)).toStrictEqual(true);
    });

    it('should not emit a body for invalid JSON, show the parse error and be invalid', async() => {
      const wrapper = render({ fields: null });

      await type(wrapper, '{"name":');

      expect(wrapper.emitted('update:value')).toBeUndefined();
      expect(wrapper.find('[data-testid="api-ui-json-error"]').exists()).toStrictEqual(true);
      expect(wrapper.find('[data-testid="api-ui-json-error"]').text()).toContain('internalApiUi.editor.invalidJson');
      expect(lastValid(wrapper)).toStrictEqual(false);
    });

    it('should name the parse message in the error', async() => {
      const wrapper = render({ fields: null });

      await type(wrapper, '{"name":');

      let message = '';

      try {
        JSON.parse('{"name":');
      } catch (e: any) {
        message = e.message;
      }

      expect(wrapper.find('[data-testid="api-ui-json-error"]').text()).toContain(JSON.stringify({ message }));
    });

    it('should disable the switch while the JSON is invalid and enable it when fixed', async() => {
      const wrapper = render({ fields: null });

      await type(wrapper, '{');

      expect(group(wrapper).props('disabled')).toStrictEqual(true);

      await type(wrapper, '{"name":"b"}');

      expect(group(wrapper).props('disabled')).toStrictEqual(false);
      expect(wrapper.find('[data-testid="api-ui-json-error"]').exists()).toStrictEqual(false);
      expect(lastValid(wrapper)).toStrictEqual(true);
    });

    it.each([
      ['an array', '[1]', [1]],
      ['a scalar', '3', 3],
    ])('should say %s is not an object and not allow the Form', async(_, text, parsed) => {
      const wrapper = render({ fields: null });

      await type(wrapper, text);

      expect(wrapper.emitted('update:value')).toStrictEqual([[parsed]]);
      expect(wrapper.text()).toContain('internalApiUi.editor.notAnObject');
      expect(group(wrapper).props('disabled')).toStrictEqual(true);
    });

    it('should not show the not-an-object note for an object', () => {
      expect(render({ fields: null }).text()).not.toContain('internalApiUi.editor.notAnObject');
    });
  });

  describe('validity', () => {
    it('should follow the form in Form view', async() => {
      const wrapper = render();

      form(wrapper).vm.$emit('update:valid', false);
      await wrapper.vm.$nextTick();

      expect(lastValid(wrapper)).toStrictEqual(false);

      form(wrapper).vm.$emit('update:valid', true);
      await wrapper.vm.$nextTick();

      expect(lastValid(wrapper)).toStrictEqual(true);
    });

    it('should follow the JSON in JSON view, not the form', async() => {
      const wrapper = render();

      form(wrapper).vm.$emit('update:valid', false);
      await wrapper.vm.$nextTick();
      await pick(wrapper, 'json');

      expect(lastValid(wrapper)).toStrictEqual(true);

      await type(wrapper, '{');

      expect(lastValid(wrapper)).toStrictEqual(false);
    });

    it('should return to the form validity when switched back to Form', async() => {
      const wrapper = render();

      form(wrapper).vm.$emit('update:valid', false);
      await wrapper.vm.$nextTick();
      await pick(wrapper, 'json');
      await pick(wrapper, 'form');

      expect(lastValid(wrapper)).toStrictEqual(false);
    });

    it('should pass the form changes up', () => {
      const wrapper = render();

      form(wrapper).vm.$emit('update:value', { name: 'z' });

      expect(wrapper.emitted('update:value')).toStrictEqual([[{ name: 'z' }]]);
    });
  });

  describe('jsonOnly', () => {
    it('should start on JSON with no switch', () => {
      const wrapper = render({ jsonOnly: true });

      expect(views(wrapper)).toStrictEqual(['json']);
      expect(group(wrapper).exists()).toStrictEqual(false);
      expect(editor(wrapper).exists()).toStrictEqual(true);
    });

    it('should not note that an array is not an object', () => {
      const wrapper = render({ jsonOnly: true, value: [] });

      expect(wrapper.text()).not.toContain('internalApiUi.editor.notAnObject');
    });

    it('should still report invalid JSON and be invalid', async() => {
      const wrapper = render({ jsonOnly: true, value: {} });

      await type(wrapper, '{');

      expect(wrapper.find('[data-testid="api-ui-json-error"]').exists()).toStrictEqual(true);
      expect(lastValid(wrapper)).toStrictEqual(false);
    });
  });
});
