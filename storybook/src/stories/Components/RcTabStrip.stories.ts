import type { Meta, StoryObj } from '@storybook/vue3';
import { ref } from 'vue';
import { RcTabStrip, type RcTabStripApi, type RcTabStripTab } from '@components/RcTabStrip';
import { RcDropdownItem } from '@components/RcDropdown';

const meta: Meta<typeof RcTabStrip> = {
  component: RcTabStrip,
  argTypes:  {
    tablistLabel: { control: 'text', description: 'Names the tablist for assistive technology.' },
    reorderable:  { control: 'boolean', description: 'Tabs can be dragged, or moved with Alt+Shift+Left / Right, into a new order, emitted as `reorder`.' },
    lockedCount:  { control: 'number', description: 'How many tabs at the front can\'t be moved, nor anything moved before them.' },
    addLabel:     { control: 'text', description: 'The add button\'s text, stuck to the strip\'s end. Without it there is no add button.' },
    tabMenu:      { control: 'boolean', description: 'Each tab gets a menu (a chevron, or the down arrow on the tab) holding the `tab-menu` slot\'s items.' },
    menuHint:     { control: 'text', description: 'With `tabMenu`: the chevron\'s tooltip.' },
    closeKey:     { control: 'boolean', description: 'Delete or Backspace on a tab emits `close-key`.' },
    tabs:         { control: false },
    activeId:     { control: false },
  },
  args: {
    tablistLabel: 'Views',
    reorderable:  true,
    lockedCount:  0,
    addLabel:     'New tab',
    tabMenu:      true,
    menuHint:     'Down arrow opens this menu',
    closeKey:     true,
  },
};

export default meta;
type Story = StoryObj<typeof RcTabStrip>;

let next = 4;

const tab = (id: string, label: string): RcTabStripTab => ({
  id, label, menuLabel: `${ label } menu`
});

export const Default: Story = {
  render: (args: any) => ({
    components: { RcTabStrip, RcDropdownItem },
    setup() {
      const tabs = ref<RcTabStripTab[]>([tab('1', 'Pods'), tab('2', 'Deployments'), tab('3', 'Services')]);
      const activeId = ref('1');
      const strip = ref<RcTabStripApi>();

      const add = () => {
        const added = tab(String(next), `Tab ${ next++ }`);

        tabs.value.push(added);
        activeId.value = added.id;
        strip.value?.focusTab(added.id, { toEnd: true });
      };

      const reorder = (order: string[]) => {
        tabs.value = order.map((id) => tabs.value.find((t) => t.id === id) as RcTabStripTab);
      };

      const close = (id: string) => {
        const at = tabs.value.findIndex((t) => t.id === id);

        tabs.value.splice(at, 1);

        if (activeId.value === id && tabs.value.length) {
          activeId.value = tabs.value[Math.min(at, tabs.value.length - 1)].id;
          strip.value?.focusTab(activeId.value);
        }
      };

      return {
        args, tabs, activeId, strip, add, reorder, close
      };
    },
    template: `
      <div style="max-width: 600px;">
        <RcTabStrip
          ref="strip"
          v-bind="args"
          :tabs="tabs"
          :active-id="activeId"
          @select="(id) => activeId = id"
          @add="add"
          @reorder="reorder"
          @close-key="close"
        >
          <template #tab-menu="{ tab, shortcuts }">
            <RcDropdownItem
              :disabled="!strip?.canMoveTab(tab.id, -1)"
              @click="strip?.moveTab(tab.id, -1)"
            >
              Move left
              <template #after><span style="margin-left: auto; padding-left: 24px;">{{ shortcuts.moveLeft }}</span></template>
            </RcDropdownItem>
            <RcDropdownItem
              :disabled="!strip?.canMoveTab(tab.id, 1)"
              @click="strip?.moveTab(tab.id, 1)"
            >
              Move right
              <template #after><span style="margin-left: auto; padding-left: 24px;">{{ shortcuts.moveRight }}</span></template>
            </RcDropdownItem>
            <RcDropdownItem @click="close(tab.id)">
              Close tab
              <template #after><span style="margin-left: auto; padding-left: 24px;">{{ shortcuts.close }}</span></template>
            </RcDropdownItem>
          </template>
        </RcTabStrip>
        <p style="margin-top: 16px;">Showing {{ tabs.find((t) => t.id === activeId)?.label }}</p>
      </div>
    `,
  }),
};

export const LockedFirstTab: Story = {
  ...Default,
  args: { lockedCount: 1 },
};

export const Plain: Story = {
  ...Default,
  args: {
    reorderable: false, tabMenu: false, closeKey: false, addLabel: undefined
  },
};
