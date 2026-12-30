import { flushPromises, shallowMount } from '@vue/test-utils';
import { createStore } from 'vuex';
import Tabbed from '@shell/components/Tabbed/index.vue';
import Tab from '@shell/components/Tabbed/Tab.vue';
import SchemaForm from '../SchemaForm.vue';
import SchemaField from '../SchemaField.vue';
import { ApiSchemaField } from '../../types/api-schema';
import { Operation } from '../../types/operations';

const t = (key: string) => key;

function render(
  fields: Record<string, ApiSchemaField> | null | undefined,
  operation: Operation = 'create',
  props: Record<string, unknown> = {},
  request: jest.Mock = jest.fn()
) {
  const store = createStore({
    getters: { 'i18n/t': () => t },
    actions: { 'management/request': (_, payload) => request(payload) },
  });

  return shallowMount(SchemaForm, {
    props: {
      value: {}, fields, operation, ...props
    },
    global: {
      plugins:               [store],
      mocks:                 { t },
      renderStubDefaultSlot: true,
    },
  });
}

const fieldNames = (wrapper: ReturnType<typeof render>) => wrapper.findAllComponents(SchemaField).map((field) => field.props('name'));
const fieldFor = (wrapper: ReturnType<typeof render>, name: string) => wrapper.findAllComponents(SchemaField).find((field) => field.props('name') === name)!;
const lastValid = (wrapper: ReturnType<typeof render>) => (wrapper.emitted('update:valid') || []).slice(-1)[0]?.[0];

// Not in name order, so a sort shows
const FIELDS: Record<string, ApiSchemaField> = {
  c: { type: 'string', update: true },
  b: { type: 'string', create: true },
  a: {
    type: 'string', create: true, update: true
  },
  none: { type: 'string' },
};

describe('component: SchemaForm', () => {
  describe('shown fields', () => {
    it('should show the create fields on a create, sorted by name', () => {
      expect(fieldNames(render(FIELDS, 'create'))).toStrictEqual(['a', 'b']);
    });

    it('should show the update fields on an edit, sorted by name', () => {
      expect(fieldNames(render(FIELDS, 'edit'))).toStrictEqual(['a', 'c']);
    });

    it('should show every field of an action, whatever its create and update flags', () => {
      expect(fieldNames(render(FIELDS, 'action'))).toStrictEqual(['a', 'b', 'c', 'none']);
    });

    it('should show the no-fields note when nothing can be set', () => {
      const wrapper = render({ none: { type: 'string' } }, 'create');

      expect(wrapper.find('[data-testid="api-ui-form-empty"]').text()).toStrictEqual('internalApiUi.form.noFields');
      expect(fieldNames(wrapper)).toStrictEqual([]);
    });

    it.each([
      ['null', null],
      ['undefined', undefined],
    ])('should show the no-schema note for %s fields', (_, fields) => {
      expect(render(fields, 'create').find('[data-testid="api-ui-form-empty"]').text()).toStrictEqual('internalApiUi.form.noSchema');
    });

    it('should show no note when there are fields', () => {
      expect(render(FIELDS, 'create').find('[data-testid="api-ui-form-empty"]').exists()).toStrictEqual(false);
    });
  });

  describe('editing', () => {
    it('should emit the whole body with only the changed key changed, keeping unknown keys', () => {
      const wrapper = render(FIELDS, 'create', { value: { a: 1, unknown: 'x' } });

      fieldFor(wrapper, 'b').vm.$emit('update:value', 'new');

      expect(wrapper.emitted('update:value')).toStrictEqual([[{
        a: 1, unknown: 'x', b: 'new'
      }]]);
    });

    it('should change an existing key in place', () => {
      const wrapper = render(FIELDS, 'create', { value: { a: 1, b: 2 } });

      fieldFor(wrapper, 'a').vm.$emit('update:value', 3);

      expect(wrapper.emitted('update:value')).toStrictEqual([[{ a: 3, b: 2 }]]);
    });

    it('should pass each field its own value', () => {
      const wrapper = render(FIELDS, 'create', { value: { a: 'A', b: 'B' } });

      expect(fieldFor(wrapper, 'a').props('value')).toStrictEqual('A');
      expect(fieldFor(wrapper, 'b').props('value')).toStrictEqual('B');
    });
  });

  describe('validity', () => {
    it('should be valid with no field reporting invalid', () => {
      expect(lastValid(render(FIELDS, 'create'))).toStrictEqual(true);
    });

    it('should be invalid while any shown field is invalid, and valid again once it is not', async() => {
      const wrapper = render(FIELDS, 'create');

      fieldFor(wrapper, 'b').vm.$emit('update:valid', false);
      await wrapper.vm.$nextTick();

      expect(lastValid(wrapper)).toStrictEqual(false);

      fieldFor(wrapper, 'a').vm.$emit('update:valid', true);
      await wrapper.vm.$nextTick();

      expect(lastValid(wrapper)).toStrictEqual(false);

      fieldFor(wrapper, 'b').vm.$emit('update:valid', true);
      await wrapper.vm.$nextTick();

      expect(lastValid(wrapper)).toStrictEqual(true);
    });

    it('should ignore a field that is no longer shown', async() => {
      const wrapper = render(FIELDS, 'create');

      fieldFor(wrapper, 'b').vm.$emit('update:valid', false);
      await wrapper.vm.$nextTick();

      expect(lastValid(wrapper)).toStrictEqual(false);

      await wrapper.setProps({ operation: 'edit' });

      expect(lastValid(wrapper)).toStrictEqual(true);
    });
  });

  describe('references', () => {
    const REFERENCE_FIELDS: Record<string, ApiSchemaField> = {
      clusterId: { type: 'reference[cluster]', create: true },
      other:     { type: 'reference[cluster]', create: true },
      users:     { type: 'array[reference[user]]', create: true },
      plain:     { type: 'string', create: true },
      unmapped:  { type: 'reference[project]', create: true },
    };
    const REFERENCES = {
      clusterId: '/v3/clusters',
      other:     '/v3/clusters',
      users:     '/v3/users',
      plain:     '/v3/plain',
    };

    it('should request the first page of each referenced collection once, however many fields use it', async() => {
      const request = jest.fn().mockResolvedValue({ data: [] });

      render(REFERENCE_FIELDS, 'create', { references: REFERENCES }, request);
      await flushPromises();

      expect(request).toHaveBeenCalledTimes(1);
      expect(request).toHaveBeenCalledWith({ url: '/v3/clusters?limit=100&sort=name', redirectUnauthorized: false });
    });

    it('should give each field options of name (id), the id alone when there is no name', async() => {
      const request = jest.fn().mockResolvedValue({ data: [{ id: 'c-1', name: 'One' }, { id: 'c-2' }] });
      const wrapper = render(REFERENCE_FIELDS, 'create', { references: REFERENCES }, request);

      await flushPromises();

      const options = [{ label: 'One (c-1)', value: 'c-1' }, { label: 'c-2', value: 'c-2' }];

      expect(fieldFor(wrapper, 'clusterId').props('reference')?.options).toStrictEqual(options);
      expect(fieldFor(wrapper, 'other').props('reference')?.options).toStrictEqual(options);
    });

    it('should give the field partial from the page pagination', async() => {
      const request = jest.fn().mockResolvedValue({ data: [{ id: 'c-1' }], pagination: { partial: true } });
      const wrapper = render(REFERENCE_FIELDS, 'create', { references: REFERENCES }, request);

      await flushPromises();

      expect(fieldFor(wrapper, 'clusterId').props('reference')?.partial).toStrictEqual(true);
    });

    it('should not be partial when the page says nothing', async() => {
      const request = jest.fn().mockResolvedValue({ data: [{ id: 'c-1' }] });
      const wrapper = render(REFERENCE_FIELDS, 'create', { references: REFERENCES }, request);

      await flushPromises();

      expect(fieldFor(wrapper, 'clusterId').props('reference')?.partial).toStrictEqual(false);
    });

    it('should leave an array of references, a field with no references entry and a non reference field as text', async() => {
      const request = jest.fn().mockResolvedValue({ data: [{ id: 'x' }] });
      const wrapper = render(REFERENCE_FIELDS, 'create', { references: REFERENCES }, request);

      await flushPromises();

      expect(fieldFor(wrapper, 'users').props('reference')).toBeUndefined();
      expect(fieldFor(wrapper, 'unmapped').props('reference')).toBeUndefined();
      expect(fieldFor(wrapper, 'plain').props('reference')).toBeUndefined();
      expect(request).not.toHaveBeenCalledWith({ url: '/v3/users?limit=100&sort=name', redirectUnauthorized: false });
      expect(request).not.toHaveBeenCalledWith({ url: '/v3/plain?limit=100&sort=name', redirectUnauthorized: false });
    });

    it('should leave the field as text with no request without references', async() => {
      const request = jest.fn();
      const wrapper = render(REFERENCE_FIELDS, 'create', {}, request);

      await flushPromises();

      expect(fieldFor(wrapper, 'clusterId').props('reference')).toBeUndefined();
      expect(request).toHaveBeenCalledTimes(0);
    });

    it('should fetch when the references arrive later', async() => {
      const request = jest.fn().mockResolvedValue({ data: [{ id: 'c-1' }] });
      const wrapper = render(REFERENCE_FIELDS, 'create', {}, request);

      await wrapper.setProps({ references: REFERENCES });
      await flushPromises();

      expect(fieldFor(wrapper, 'clusterId').props('reference')?.options).toStrictEqual([{ label: 'c-1', value: 'c-1' }]);
    });

    it.each([403, 404])('should leave the field as text, with no log, when the request fails with %s', async(_status) => {
      const info = jest.spyOn(console, 'info').mockImplementation(() => undefined);
      const request = jest.fn().mockRejectedValue({ _status });
      const wrapper = render(REFERENCE_FIELDS, 'create', { references: REFERENCES }, request);

      await flushPromises();

      expect(fieldFor(wrapper, 'clusterId').props('reference')).toBeUndefined();
      expect(info).toHaveBeenCalledTimes(0);
    });

    it.each([
      ['a 500', { _status: 500 }],
      ['a transport error', new Error('down')],
    ])('should leave the field as text and log the error for %s', async(_, error) => {
      const info = jest.spyOn(console, 'info').mockImplementation(() => undefined);
      const request = jest.fn().mockRejectedValue(error);
      const wrapper = render(REFERENCE_FIELDS, 'create', { references: REFERENCES }, request);

      await flushPromises();

      expect(fieldFor(wrapper, 'clusterId').props('reference')).toBeUndefined();
      expect(info).toHaveBeenCalledWith(`internal-api-ui: the options for /v3/clusters couldn't be fetched`, error);
    });

    it('should keep the options of a collection that answered when another fails', async() => {
      jest.spyOn(console, 'info').mockImplementation(() => undefined);

      const request = jest.fn((payload: { url: string }) => (payload.url.startsWith('/v3/users') ? Promise.reject(new Error('down')) : Promise.resolve({ data: [{ id: 'c-1' }] })));
      const wrapper = render({
        clusterId: { type: 'reference[cluster]', create: true },
        userId:    { type: 'reference[user]', create: true },
      }, 'create', { references: { clusterId: '/v3/clusters', userId: '/v3/users' } }, request);

      await flushPromises();

      expect(fieldFor(wrapper, 'clusterId').props('reference')?.options).toStrictEqual([{ label: 'c-1', value: 'c-1' }]);
      expect(fieldFor(wrapper, 'userId').props('reference')).toBeUndefined();
    });
  });

  describe('labels and annotations tabs', () => {
    const TABBED: Record<string, ApiSchemaField> = {
      annotations: { type: 'map[string]', create: true },
      labels:      { type: 'map[string]', create: true },
      name:        { type: 'string', create: true },
    };

    it('should put them in a Tabbed', () => {
      const wrapper = render(TABBED, 'create');

      expect(wrapper.findComponent(Tabbed).attributes('data-testid')).toStrictEqual('api-ui-form-tabs');
      expect(Object.fromEntries(wrapper.findAllComponents(Tab).map((tab) => [tab.props('name'), tab.props('label')]))).toStrictEqual({
        labels:      'internalApiUi.form.tab.labels',
        annotations: 'internalApiUi.form.tab.annotations',
      });
    });

    it('should not use the url hash for the tabs', () => {
      expect(render(TABBED, 'create').findComponent(Tabbed).props('useHash')).toStrictEqual(false);
    });

    it('should put the Tabbed after the other fields', () => {
      const wrapper = render(TABBED, 'create');
      const tabbed = wrapper.findComponent(Tabbed);
      const name = fieldFor(wrapper, 'name').element;

      expect(name.compareDocumentPosition(tabbed.element) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(tabbed.element.contains(name)).toStrictEqual(false);
    });

    it('should list Labels before Annotations', () => {
      expect(render(TABBED, 'create').findAllComponents(Tab).map((tab) => tab.props('name'))).toStrictEqual(['labels', 'annotations']);
    });

    it('should weight the Labels tab above the Annotations tab', () => {
      const weights = Object.fromEntries(render(TABBED, 'create').findAllComponents(Tab).map((tab) => [tab.props('name'), tab.props('weight')]));

      expect(weights).toStrictEqual({ labels: 2, annotations: 1 });
    });

    it('should show the tabbed fields untitled and the others titled by default', () => {
      const wrapper = render(TABBED, 'create');

      expect(fieldFor(wrapper, 'labels').props('titled')).toStrictEqual(false);
      expect(fieldFor(wrapper, 'annotations').props('titled')).toStrictEqual(false);
      expect(fieldFor(wrapper, 'name').props('titled')).toStrictEqual(true);
    });

    it('should show no Tabbed when neither is shown', () => {
      const wrapper = render({ name: TABBED.name, labels: { type: 'map[string]' } }, 'create');

      expect(wrapper.findComponent(Tabbed).exists()).toStrictEqual(false);
    });

    it('should show one tab when only one is shown', () => {
      const wrapper = render({ name: TABBED.name, annotations: TABBED.annotations }, 'create');

      expect(wrapper.findAllComponents(Tab).map((tab) => tab.props('name'))).toStrictEqual(['annotations']);
    });

    it('should emit a change from a tabbed field like any other', () => {
      const wrapper = render(TABBED, 'create', { value: { name: 'n' } });

      fieldFor(wrapper, 'labels').vm.$emit('update:value', { a: 'b' });

      expect(wrapper.emitted('update:value')).toStrictEqual([[{ name: 'n', labels: { a: 'b' } }]]);
    });

    it('should count a tabbed field invalid toward the form', async() => {
      const wrapper = render(TABBED, 'create');

      fieldFor(wrapper, 'labels').vm.$emit('update:valid', false);
      await wrapper.vm.$nextTick();

      expect(lastValid(wrapper)).toStrictEqual(false);
    });
  });
});
