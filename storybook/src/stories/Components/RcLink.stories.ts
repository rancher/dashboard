import type { Meta, StoryObj } from '@storybook/vue3';
import { RcLink, RC_LINK_SIZES, RC_LINK_TYPES } from '@components/RcLink';
import { RcIconTypeToClass } from '@components/RcIcon/types';

const iconNames = Object.keys(RcIconTypeToClass);

const meta: Meta<typeof RcLink> = {
  component:  RcLink,
  parameters: {
    docs: {
      description: {
        component: `A text link that sits in a line of text and wraps with it. Use it to take the user somewhere, and RcButton to perform an action.

Set \`to\` for a route within the app, which renders a \`<RouterLink>\`, or \`href\` for any other URL, which renders an \`<a>\`. Provide only one: when both are given \`to\` is used, and a warning is logged in development. A link with neither can't be reached with the keyboard.

Use the \`secondary\` type in a line of text. Its underline tells it apart from the words around it, where \`primary\` would rely on color alone.`,
      },
    },
  },
  argTypes: {
    type: {
      options:     [...RC_LINK_TYPES],
      control:     { type: 'select' },
      table:       { type: { summary: RC_LINK_TYPES.map((type) => `'${ type }'`).join(' | ') } },
      description: '`primary` uses the link color, for a link that stands on its own. `secondary` is underlined and takes the color of the text around it, for a link in a line of text. Defaults to `primary`.',
    },
    size: {
      options:     [...RC_LINK_SIZES],
      control:     { type: 'select' },
      table:       { type: { summary: RC_LINK_SIZES.map((size) => `'${ size }'`).join(' | ') } },
      description: 'Font size: `small` is 12px, `medium` is 14px and `large` is 16px. `inherit` takes the size of the surrounding text. Defaults to `inherit`.',
    },
    to: {
      control:     { type: 'text' },
      description: 'Route within the app, as a path or a route object.',
    },
    href: {
      control:     { type: 'text' },
      description: 'Any other URL.',
    },
    target: {
      control:     { type: 'text' },
      description: 'Where to open the link, as on a native anchor. An `href` opened with `_blank` gets `rel="noopener noreferrer nofollow"` unless a `rel` attribute is given. Icons are hidden from assistive technology, so say in the label that the link opens in a new tab.',
    },
    leftIcon: {
      options:     [undefined, ...iconNames],
      control:     { type: 'select' },
      description: 'Decorative icon shown before the text.',
    },
    rightIcon: {
      options:     [undefined, ...iconNames],
      control:     { type: 'select' },
      description: 'Decorative icon shown after the text.',
    },
    default: { description: 'Text of the link. Whitespace around text placed directly in the slot is trimmed. Icons don\'t give the link an accessible name, so it needs text or an `aria-label`.' },
    before:  { description: 'Custom icon shown before the text, in place of `leftIcon`.' },
    after:   { description: 'Custom icon shown after the text, in place of `rightIcon`.' },
  },
};

export default meta;
type Story = StoryObj<typeof RcLink>;

const staticStory = (template: string, story: string): Story => ({
  render:     () => ({ components: { RcLink }, template }),
  parameters: {
    controls: { disable: true },
    docs:     {
      description: { story },
      canvas:      { sourceState: 'shown' },
      source:      { code: template, language: 'html' },
    },
  },
});

const defaultTemplate = '<RcLink v-bind="args">Read the docs</RcLink>';

export const Default: Story = {
  render: (args: any) => ({
    components: { RcLink },
    setup() {
      return { args };
    },
    template: defaultTemplate,
  }),
  args: {
    href: '#docs', type: 'primary', size: 'inherit'
  },
  parameters: {
    docs: {
      canvas: { sourceState: 'shown' },
      source: { code: defaultTemplate, language: 'html' },
    },
  },
};

export const InText: Story = staticStory(
  `<p style="max-width: 420px;">
  Rancher can back up a cluster on a schedule. Read
  <RcLink type="secondary" href="#docs">how to set up recurring backups for your clusters</RcLink>
  before you upgrade, or go to
  <RcLink type="secondary" :to="{ name: 'clusters' }">Clusters</RcLink>.
</p>`,
  'Use `secondary` in a line of text. It takes the size and color of the text around it, and wraps with it.'
);

export const Types: Story = staticStory(
  `<div style="display: flex; gap: 20px;">
  <RcLink href="#docs" type="primary">Primary</RcLink>
  <RcLink href="#docs" type="secondary">Secondary</RcLink>
</div>`,
  'Use `primary` for a link that stands on its own and `secondary` in a line of text.'
);

export const Sizes: Story = staticStory(
  `<div style="display: flex; align-items: baseline; gap: 20px;">
  <RcLink href="#docs" size="small">Small</RcLink>
  <RcLink href="#docs" size="medium">Medium</RcLink>
  <RcLink href="#docs" size="large">Large</RcLink>
</div>`,
  'Set a size when the link stands on its own rather than in a line of text.'
);

export const Destinations: Story = staticStory(
  `<div style="display: flex; gap: 20px;">
  <RcLink :to="{ name: 'clusters' }">Route in the app</RcLink>
  <RcLink href="https://ranchermanager.docs.rancher.com" target="_blank" right-icon="external-link">
    Rancher docs<span class="sr-only"> (opens in a new tab)</span>
  </RcLink>
</div>`,
  'Use `to` for a route within the app and `href` for any other URL.'
);

export const WithIcons: Story = staticStory(
  `<div style="display: flex; align-items: baseline; gap: 20px;">
  <RcLink :to="{ name: 'clusters' }" left-icon="cluster">Clusters</RcLink>
  <RcLink type="secondary" size="small" href="https://example.com" target="_blank" right-icon="external-link">
    Learn more<span class="sr-only"> (opens in a new tab)</span>
  </RcLink>
</div>`,
  'Icons take the size and color of the text and are hidden from assistive technology.'
);

export const CustomIcon: Story = staticStory(
  `<RcLink href="#settings">
  <template #before>
    <svg width="1em" height="1em" viewBox="0 0 10 10" aria-hidden="true">
      <circle cx="5" cy="5" r="4" fill="currentColor" />
    </svg>
  </template>
  Settings
</RcLink>`,
  'Use the `before` and `after` slots for an icon that RcIcon doesn\'t have. Hide it from assistive technology when it is decorative.'
);
