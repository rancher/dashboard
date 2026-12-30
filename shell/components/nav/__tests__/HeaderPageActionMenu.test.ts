import { shallowMount } from '@vue/test-utils';
import { useStore } from 'vuex';
import { RcDropdownMenu } from '@components/RcDropdown';
import HeaderPageActionMenu from '@shell/components/nav/HeaderPageActionMenu.vue';

jest.mock('vuex', () => ({
  ...jest.requireActual('vuex'),
  useStore: jest.fn(),
}));

const mockStore = {
  getters:  { pageActions: [] },
  dispatch: jest.fn(),
};

describe('component: HeaderPageActionMenu', () => {
  beforeEach(() => {
    (useStore as jest.Mock).mockReturnValue(mockStore);
  });

  it('should pass button-aria-label from nav.actionMenu.label to the dropdown', () => {
    const wrapper = shallowMount(HeaderPageActionMenu);
    const menu = wrapper.find('rc-dropdown-menu-stub');

    // DOM lowercases attribute names, so buttonAriaLabel becomes buttonarialabel
    expect(menu.attributes('buttonarialabel')).toBe('%nav.actionMenu.label%');
  });

  it('should not include "menu" in the button-aria-label', () => {
    const wrapper = shallowMount(HeaderPageActionMenu);
    const menu = wrapper.find('rc-dropdown-menu-stub');

    // The word "menu" is already conveyed by aria-haspopup and should not
    // appear in the label to avoid redundant announcements by screen readers.
    expect(menu.attributes('buttonarialabel')).not.toContain('menu');
  });

  describe('with extension options', () => {
    const page = (label: string) => ({ label, action: label });
    const extension = (label: string, weight?: number) => ({
      label, weight, extensionAction: { label, invoke: jest.fn() }
    });
    const mountWith = (pageActions: any[], extensionOptions: any[]) => {
      (useStore as jest.Mock).mockReturnValue({ ...mockStore, getters: { pageActions } });

      return shallowMount(HeaderPageActionMenu, { props: { extensionOptions } });
    };
    const optionLabels = (wrapper: any) => wrapper.findComponent(RcDropdownMenu).props('options').map((o: any) => o.label);

    it('should sort by weight, highest first, with the page entries as 0', () => {
      const wrapper = mountWith([page('p1')], [extension('low', -10), extension('high', 5)]);

      expect(optionLabels(wrapper)).toStrictEqual(['high', 'p1', 'low']);
    });

    it('should keep page entries first, then extensions in order, for equal weights', () => {
      const wrapper = mountWith([page('p1'), page('p2')], [extension('e1'), extension('e2', 0)]);

      expect(optionLabels(wrapper)).toStrictEqual(['p1', 'p2', 'e1', 'e2']);
    });

    it('should dispatch handlePageAction with a selected page entry', () => {
      const wrapper = mountWith([page('p1')], [extension('e1')]);
      const option = wrapper.findComponent(RcDropdownMenu).props('options')[0];

      mockStore.dispatch.mockClear();
      wrapper.findComponent(RcDropdownMenu).vm.$emit('select', new Event('click'), option);

      expect(mockStore.dispatch).toHaveBeenCalledWith('handlePageAction', option);
      expect(wrapper.emitted('extensionAction')).toBeUndefined();
    });

    it('should emit extensionAction with the action and event for a selected extension entry', () => {
      const ext = extension('e1');
      const wrapper = mountWith([page('p1')], [ext]);
      const event = new Event('click');

      mockStore.dispatch.mockClear();
      wrapper.findComponent(RcDropdownMenu).vm.$emit('select', event, ext);

      expect(wrapper.emitted('extensionAction')).toStrictEqual([[ext.extensionAction, event]]);
      expect(mockStore.dispatch).not.toHaveBeenCalled();
    });
  });
});
