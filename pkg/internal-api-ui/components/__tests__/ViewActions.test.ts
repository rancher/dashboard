import { shallowMount } from '@vue/test-utils';
import { RcButtonSplit } from '@components/RcButtonSplit';
import ViewActions from '../ViewActions.vue';
import { OPERATION, OfferedOperation } from '../../types/operations';

jest.mock('vuex', () => ({ useStore: () => ({}) }));
jest.mock('@shell/composables/useI18n', () => ({ useI18n: () => ({ t: (key: string, args?: Record<string, string>) => (args && Object.keys(args).length ? `${ key } ${ JSON.stringify(args) }` : key) }) }));

// The real split button needs its dropdown: this keeps its own button, its items and its select event
jest.mock('@components/RcButtonSplit', () => ({
  RcButtonSplit: {
    name:     'RcButtonSplit',
    props:    ['items', 'ariaLabelTrigger'],
    emits:    ['click', 'select'],
    template: '<div><button data-testid="split-button" @click="$emit(\'click\')"><slot /></button></div>',
  }
}));

const RcButtonSplitStub = RcButtonSplit;

describe('component: ViewActions', () => {
  const create: OfferedOperation = { operation: OPERATION.CREATE };
  const edit: OfferedOperation = { operation: OPERATION.EDIT };
  const patch: OfferedOperation = { operation: OPERATION.PATCH };
  const remove: OfferedOperation = { operation: OPERATION.DELETE };

  // The default shallow stub of RcButton doesn't render its slots
  // In a template `t` is the one from the mocks, not the one from setup
  const mountComponent = (operations: OfferedOperation[] = [], loading = false) => shallowMount(ViewActions, {
    props:  { loading, operations },
    global: {
      stubs: { RcButton: false, RcButtonSplit: false },
      mocks: { t: (key: string) => key },
    },
  });

  describe('refresh', () => {
    it('should be a plain button that emits reload', async() => {
      const wrapper = mountComponent();

      await wrapper.find('[data-testid="api-ui-refresh"]').trigger('click');

      expect(wrapper.find('[data-testid="api-ui-refresh"]').text()).toBe('internalApiUi.header.refresh');
      expect(wrapper.emitted('reload')).toStrictEqual([[]]);
    });

    it('should show the refresh icon and no spinner when not loading', () => {
      const wrapper = mountComponent();

      expect(wrapper.find('[data-testid="api-ui-refresh"] .left-icon').attributes('type')).toBe('refresh');
      expect(wrapper.find('.icon-spinner').exists()).toBe(false);
    });

    it('should be disabled, with the spinner and no refresh icon, while loading', () => {
      const wrapper = mountComponent([edit], true);

      expect(wrapper.find('[data-testid="api-ui-refresh"]').attributes('disabled')).toBeDefined();
      expect(wrapper.find('[data-testid="api-ui-refresh"] .icon-spinner').exists()).toBe(true);
      expect(wrapper.find('[data-testid="api-ui-refresh"] .left-icon').exists()).toBe(false);
    });

    it('should leave the operations enabled while loading', () => {
      const wrapper = mountComponent([edit], true);

      expect(wrapper.find('[data-testid="api-ui-operation"]').attributes('disabled')).toBeUndefined();
    });
  });

  describe('operations', () => {
    it('should offer no other button without operations', () => {
      const wrapper = mountComponent();

      expect(wrapper.find('[data-testid="api-ui-operation"]').exists()).toBe(false);
      expect(wrapper.find('[data-testid="api-ui-actions"]').exists()).toBe(false);
      expect(wrapper.findAll('button')).toHaveLength(1);
    });

    it('should offer one operation as a plain button labelled from internalApiUi.operation.<op>', () => {
      const wrapper = mountComponent([create]);

      expect(wrapper.find('[data-testid="api-ui-operation"]').text()).toBe('internalApiUi.operation.create');
      expect(wrapper.find('[data-testid="api-ui-actions"]').exists()).toBe(false);
    });

    it('should emit operation with the one operation when its button is clicked', async() => {
      const wrapper = mountComponent([create]);

      await wrapper.find('[data-testid="api-ui-operation"]').trigger('click');

      expect(wrapper.emitted('operation')).toStrictEqual([[create]]);
    });

    it('should offer two or more operations as a split button in api-ui-actions, no plain operation button', () => {
      const wrapper = mountComponent([edit, patch, remove]);

      expect(wrapper.find('[data-testid="api-ui-actions"]').exists()).toBe(true);
      expect(wrapper.findComponent(RcButtonSplitStub).exists()).toBe(true);
      expect(wrapper.find('[data-testid="api-ui-operation"]').exists()).toBe(false);
    });

    it('should make the first operation the split button\'s own button', () => {
      const wrapper = mountComponent([edit, patch, remove]);

      expect(wrapper.find('[data-testid="split-button"]').text()).toBe('internalApiUi.operation.edit');
    });

    it('should emit operation with the first operation when the split button\'s own button is clicked', async() => {
      const wrapper = mountComponent([edit, patch, remove]);

      await wrapper.find('[data-testid="split-button"]').trigger('click');

      expect(wrapper.emitted('operation')).toStrictEqual([[edit]]);
    });

    it('should list the other operations as the split button\'s items', () => {
      const wrapper = mountComponent([edit, patch, remove]);

      expect(wrapper.findComponent(RcButtonSplitStub).props('items')).toStrictEqual([
        { id: 'patch', label: 'internalApiUi.operation.patch' },
        { id: 'delete', label: 'internalApiUi.operation.delete' },
      ]);
    });

    it('should name the split button\'s trigger internalApiUi.header.operations', () => {
      const wrapper = mountComponent([edit, patch]);

      expect(wrapper.findComponent(RcButtonSplitStub).props('ariaLabelTrigger')).toBe('internalApiUi.header.operations');
    });

    it('should emit operation with an item when it is selected', () => {
      const wrapper = mountComponent([edit, patch, remove]);

      wrapper.findComponent(RcButtonSplitStub).vm.$emit('select', 'delete');

      expect(wrapper.emitted('operation')).toStrictEqual([[remove]]);
    });

    it('should emit nothing for an id that is not offered', () => {
      const wrapper = mountComponent([edit, patch]);

      wrapper.findComponent(RcButtonSplitStub).vm.$emit('select', 'delete');

      expect(wrapper.emitted('operation')).toBeUndefined();
    });
  });

  describe('edit', () => {
    it('should be labelled from internalApiUi.operation.edit on its plain button', () => {
      const wrapper = mountComponent([edit]);

      expect(wrapper.find('[data-testid="api-ui-operation"]').text()).toBe('internalApiUi.operation.edit');
    });

    it('should keep the id edit for its operation', async() => {
      const wrapper = mountComponent([patch, edit]);

      wrapper.findComponent(RcButtonSplitStub).vm.$emit('select', 'edit');

      expect(wrapper.emitted('operation')).toStrictEqual([[edit]]);
    });
  });

  describe('action operations', () => {
    const restart: OfferedOperation = { operation: OPERATION.ACTION, action: 'restart' };
    const rotate: OfferedOperation = { operation: OPERATION.ACTION, action: 'rotate' };

    it('should have the item id action:<name> and the label internalApiUi.operation.action with the name', () => {
      const wrapper = mountComponent([edit, restart, rotate]);

      expect(wrapper.findComponent(RcButtonSplitStub).props('items')).toStrictEqual([
        { id: 'action:restart', label: 'internalApiUi.operation.action {"action":"restart"}' },
        { id: 'action:rotate', label: 'internalApiUi.operation.action {"action":"rotate"}' },
      ]);
    });

    it('should label the split button\'s own button the same when the action is first', () => {
      const wrapper = mountComponent([restart, rotate]);

      expect(wrapper.find('[data-testid="split-button"]').text()).toBe('internalApiUi.operation.action {"action":"restart"}');
    });

    it('should emit operation with the operation and the action when its item is selected', () => {
      const wrapper = mountComponent([edit, restart, rotate]);

      wrapper.findComponent(RcButtonSplitStub).vm.$emit('select', 'action:rotate');

      expect(wrapper.emitted('operation')).toStrictEqual([[{ operation: 'action', action: 'rotate' }]]);
    });

    it('should emit a method operation without an action and an action operation with its name', () => {
      const wrapper = mountComponent([edit, restart]);

      wrapper.findComponent(RcButtonSplitStub).vm.$emit('select', 'action:restart');
      wrapper.findComponent(RcButtonSplitStub).vm.$emit('click');

      expect(wrapper.emitted('operation')).toStrictEqual([[restart], [{ operation: 'edit' }]]);
    });
  });
});
