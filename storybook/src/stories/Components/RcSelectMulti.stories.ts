import type { Meta, StoryObj } from '@storybook/vue3';
import { ref } from 'vue';
import { useForm } from 'vee-validate';
import { toTypedSchema } from '@vee-validate/zod';
import { z } from 'zod';
import { RcSelectMulti } from '@components/RcSelect';
import { RcButton } from '@components/RcButton';

const SIZES = ['small', 'medium', 'large'];

const column = 'display: flex; flex-direction: column; gap: 24px; max-width: 400px;';
const grid = 'display: grid; grid-template-columns: repeat(3, 280px); gap: 24px 32px; align-items: start;';
const heading = 'margin: 0; font-size: 12px; font-weight: 600; color: var(--input-label); text-transform: capitalize;';

const SERVICES = [
  'lambda', 'storage', 'API', 'S3', 'queue', 'cache', 'search', 'metrics', 'logging', 'tracing',
].map((value) => ({ label: value, value }));

const SERVICES_WITH_DISABLED = SERVICES.map((option) => (option.value === 'S3' ? { ...option, disabled: true } : option));

const meta: Meta<typeof RcSelectMulti> = {
  component: RcSelectMulti,
  argTypes:  {
    modelValue: {
      control:     { type: 'object' },
      description: 'The selected values, in the order they were selected, bound with `v-model`.',
    },
    options: {
      control:     { type: 'object' },
      description: 'The options, each with a `label`, a `value`, and optionally `disabled` and `meta`. An entry with its own `options` is a group under a `label` heading.',
    },
    loading: { control: { type: 'boolean' }, description: 'Shows a loading row at the end of the list.' },
    hasMore: { control: { type: 'boolean' }, description: 'There are more options to load. The select emits `load-more` when the list reaches its end.' },
    size:    {
      options:     SIZES,
      control:     { type: 'select' },
      description: 'Matches the density of the form. The tokens scale with the field. The list does not.',
    },
    mode: {
      options:     ['edit', 'view'],
      control:     { type: 'select' },
      description: '`view` renders the values as tokens, wrapped, without the field chrome. Unset, the select takes the mode of the nearest RcFieldGroup.',
    },
    disabled: {
      control:     { type: 'boolean' },
      description: 'Unset, the select takes the disabled state of the nearest RcFieldGroup.',
    },
    wrap: {
      control:     { type: 'boolean' },
      description: 'Wraps the tokens onto more lines, growing the field. Otherwise the field keeps one line and "+N more" lists the rest.',
    },
    label:       { control: { type: 'text' }, description: 'The visible label. Without one, give the select an `aria-label`.' },
    placeholder: { control: { type: 'text' }, description: 'A hint shown while nothing is selected.' },
    helperText:  { control: { type: 'text' }, description: 'Guidance shown under the select, in every mode.' },
    tooltip:     { control: { type: 'text' }, description: 'Content for the info icon beside the label.' },
    required:    { control: { type: 'boolean' }, description: 'Marks the label and sets `aria-required` on the select.' },
    resetValue:  { control: { type: 'object' }, description: 'Shows a Reset link that restores these values while the value holds others, in any order.' },

    validationMessage: { control: { type: 'text' }, description: 'A message under the select. Hidden in view mode.' },
    validationStatus:  {
      options:     ['error', 'warning', 'success', 'info'],
      control:     { type: 'select' },
      description: 'Only `error` marks the select `aria-invalid`.',
    },
  },
};

export default meta;
type Story = StoryObj<typeof RcSelectMulti>;

export const Default: Story = {
  render: (args: any) => ({
    components: { RcSelectMulti },
    setup() {
      return { args };
    },
    template: `<div style="${ column }"><RcSelectMulti v-bind="args" @update:model-value="args.modelValue = $event" /></div>`,
  }),
  args: {
    modelValue:  ['lambda', 'storage', 'API', 'S3'],
    options:     SERVICES,
    label:       'Services',
    placeholder: 'Select services',
    helperText:  'The services the role can reach.',
    tooltip:     'Each service gets its own policy.',
    required:    true,
  },
};

const NAMESPACE_GROUPS = {
  current: ['default', 'monitoring'],
  other:   ['cattle-system', 'fleet-default', 'kube-system'],
};

export const Groups: Story = {
  render: () => ({
    components: { RcSelectMulti },
    setup() {
      return {
        // One from each group, to show that the tokens don't show the group
        value:   ref(['default', 'kube-system']),
        options: [
          { label: 'In current filter', options: NAMESPACE_GROUPS.current.map((value) => ({ label: value, value })) },
          {
            label: 'Other namespaces', meta: `${ NAMESPACE_GROUPS.other.length }`, options: NAMESPACE_GROUPS.other.map((value) => ({ label: value, value }))
          },
        ],
      };
    },
    template: `<div style="${ column }"><RcSelectMulti v-model="value" :options="options" label="Namespaces" /></div>`,
  }),
};

export const Sizes: Story = {
  render: () => ({
    components: { RcSelectMulti },
    setup() {
      return {
        sizes: SIZES, value: ref(['lambda', 'storage', 'API', 'S3']), options: SERVICES
      };
    },
    template: `
      <div style="${ column }">
        <RcSelectMulti
          v-for="size in sizes"
          :key="size"
          v-model="value"
          :options="options"
          :size="size"
          :label="size"
          tooltip="The header scales with the field."
          helper-text="The helper text scales with the field."
          :reset-value="['lambda']"
          required
        />
      </div>`,
  }),
};

export const Wrap: Story = {
  render: () => ({
    components: { RcSelectMulti },
    setup() {
      return {
        sizes: SIZES, value: ref(['lambda', 'storage', 'API', 'S3', 'queue', 'cache', 'search']), options: SERVICES
      };
    },
    template: `
      <div style="${ column }">
        <RcSelectMulti
          v-for="size in sizes"
          :key="size"
          v-model="value"
          :options="options"
          :size="size"
          :label="size"
          helper-text="The field grows to three lines of values, then scrolls."
          wrap
        />
      </div>`,
  }),
};

// Long enough to be cut off in a 280px field and in the "+N more" popover
const NAMESPACES = [
  'cattle-monitoring-system-prometheus-operator-webhook',
  'cattle-system',
  'kube-system',
  'fleet-default-cluster-agent-bootstrap-registration-namespace',
  'default',
].map((value) => ({ label: value, value }));

export const LongLabels: Story = {
  render: () => ({
    components: { RcSelectMulti },
    setup() {
      return { value: ref(NAMESPACES.map((option) => option.value)), options: NAMESPACES };
    },
    template: `
      <div style="${ grid }">
        <RcSelectMulti v-model="value" :options="options" label="One line" helper-text="Hover a cut-off token, or open +N more." />
        <RcSelectMulti v-model="value" :options="options" label="Wrap" helper-text="Hover a cut-off token." wrap />
        <RcSelectMulti v-model="value" :options="options" label="View" mode="view" />
      </div>`,
  }),
};

export const AllStates: Story = {
  render: () => ({
    components: { RcSelectMulti },
    setup() {
      return {
        states: [
          { title: 'edit', props: {} },
          { title: 'disabled', props: { disabled: true } },
          { title: 'view', props: { mode: 'view' } },
        ],
        services:     SERVICES,
        withDisabled: SERVICES_WITH_DISABLED,
        empty:        ref([]),
        few:          ref(['lambda', 'API']),
        many:         ref(['lambda', 'storage', 'API', 'S3', 'queue']),
        locked:       ref(['S3', 'lambda']),
      };
    },
    template: `
      <div style="${ grid }">
        <h3 v-for="state in states" :key="state.title" style="${ heading }">{{ state.title }}</h3>
        <template v-for="state in states" :key="state.title + '-empty'">
          <RcSelectMulti v-model="empty" v-bind="state.props" :options="services" label="Empty" placeholder="Select hint" />
        </template>
        <template v-for="state in states" :key="state.title + '-few'">
          <RcSelectMulti v-model="few" v-bind="state.props" :options="services" label="Selection" />
        </template>
        <template v-for="state in states" :key="state.title + '-many'">
          <RcSelectMulti v-model="many" v-bind="state.props" :options="services" label="Selection without wrap" />
        </template>
        <template v-for="state in states" :key="state.title + '-wrap'">
          <RcSelectMulti v-model="many" v-bind="state.props" :options="services" label="Selection with wrap" wrap />
        </template>
        <template v-for="state in states" :key="state.title + '-locked'">
          <RcSelectMulti v-model="locked" v-bind="state.props" :options="withDisabled" label="Disabled option selected" />
        </template>
      </div>`,
  }),
};

export const Focused: Story = {
  render: () => ({
    components: { RcSelectMulti },
    setup() {
      return { value: ref(['lambda', 'API']), options: SERVICES };
    },
    template: `<div style="${ column }"><RcSelectMulti v-model="value" :options="options" label="Focused" validation-message="Focus stays blue, even on error." /></div>`,
  }),
  parameters: { pseudo: { focus: ['.rc-select-multi-control'] } },
};

export const Validation: Story = {
  render: () => ({
    components: { RcSelectMulti },
    setup() {
      return {
        messages: {
          error:   'An error message',
          warning: 'A warning message',
          success: 'A success message',
          info:    'An info message',
        },
        value:   ref(['lambda']),
        options: SERVICES,
      };
    },
    template: `
      <div style="${ column }">
        <RcSelectMulti
          v-for="(message, status) in messages"
          :key="status"
          v-model="value"
          :options="options"
          :label="status"
          :validation-status="status"
          :validation-message="message"
          helper-text="The helper text sits under the message."
        />
      </div>`,
  }),
};

export const WithVeeValidate: Story = {
  render: () => ({
    components: { RcSelectMulti, RcButton },
    setup() {
      const { handleSubmit, meta } = useForm({ validationSchema: toTypedSchema(z.object({ services: z.array(z.string(), { required_error: 'Select at least one service' }).min(1, 'Select at least one service') })) });

      const saved = ref('');
      const save = handleSubmit((values) => {
        saved.value = JSON.stringify(values);
      });

      return {
        services: ref([]), options: SERVICES, meta, save, saved
      };
    },
    template: `
      <form style="${ column }" novalidate @submit.prevent="save">
        <RcSelectMulti v-model="services" name="services" :options="options" label="Services" placeholder="Select services" required />
        <div style="display: flex; gap: 16px; align-items: center;">
          <RcButton type="submit">Save</RcButton>
          <span style="color: var(--input-label);">{{ meta.valid ? 'Valid' : 'Invalid' }}</span>
        </div>
        <code v-if="saved">Saved {{ saved }}</code>
      </form>`,
  }),
};

export const WithoutVisibleLabel: Story = {
  render: () => ({
    components: { RcSelectMulti },
    setup() {
      return { value: ref(['lambda']), options: SERVICES };
    },
    template: `<div style="${ column }"><RcSelectMulti v-model="value" :options="options" aria-label="Services" size="small" /></div>`,
  }),
};
