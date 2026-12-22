import type { Meta, StoryObj } from '@storybook/vue3';
import RcTag from '@components/Pill/RcTag/RcTag.vue';

const meta: Meta<typeof RcTag> = {
  component: RcTag,
  argTypes:  {
    type: {
      options:     ['active', 'inactive'],
      control:     { type: 'select' },
      description: 'Specifies the type of the tag.'
    },
    disabled: {
      control:     { type: 'boolean' },
      description: 'Specified if the tag is disabled.'
    },
    showClose: {
      control:     { type: 'boolean' },
      description: 'Specified if the close button is visible.'
    },
    closeAriaLabel: {
      control:     { type: 'text' },
      description: 'Adds an aria-label to the close button.'
    },
    size: {
      options:     [undefined, 'small', 'medium', 'large'],
      control:     { type: 'select' },
      description: 'Matches the tag to a field of the same size. A sized tag keeps one line and truncates its label. Unset, the tag keeps its original size.'
    },
    closeFocusable: {
      control:     { type: 'boolean' },
      description: 'Whether the close button is a Tab stop. Set it to `false` only where the keyboard has another way to remove the tag.'
    },
    default: {
      control: { type: 'text' },
      name:    'default slot'
    },
  }
};

export default meta;
type Story = StoryObj<typeof RcTag>;

const Default: Story = {
  render: (args: any) => ({
    components: { RcTag },
    setup() {
      return { args };
    },
    template: '<RcTag v-bind="args">{{args.default}}</RcTag>',
  }),
};

export const Example: Story = {
  ...Default,
  args: {
    type: 'inactive', disabled: false, showClose: false, closeAriaLabel: 'Close', closeFocusable: true, default: 'key: value',
  },
};

export const Sizes: Story = {
  render: () => ({
    components: { RcTag },
    setup() {
      return { sizes: ['small', 'medium', 'large'] };
    },
    template: `
      <div style="display: flex; flex-direction: column; align-items: flex-start; gap: 12px; max-width: 200px;">
        <RcTag v-for="size in sizes" :key="size" type="inactive" :size="size" show-close close-aria-label="Remove">{{ size }}</RcTag>
        <RcTag type="inactive" size="medium" show-close close-aria-label="Remove">A label too long to fit in the tag</RcTag>
      </div>`,
  }),
};
