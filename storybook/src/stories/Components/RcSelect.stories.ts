import type { Meta, StoryObj } from '@storybook/vue3';
import { ref } from 'vue';
import { useForm } from 'vee-validate';
import { toTypedSchema } from '@vee-validate/zod';
import { z } from 'zod';
import { RcSelect } from '@components/RcSelect';
import { RcButton } from '@components/RcButton';

const SIZES = ['small', 'medium', 'large'];

const column = 'display: flex; flex-direction: column; gap: 24px; max-width: 400px;';
const grid = 'display: grid; grid-template-columns: repeat(3, 280px); gap: 24px 32px; align-items: start;';
const heading = 'margin: 0; font-size: 12px; font-weight: 600; color: var(--input-label); text-transform: capitalize;';

const PROTOCOLS = [
  { label: 'TCP', value: 'tcp' },
  { label: 'UDP', value: 'udp' },
  {
    label: 'SCTP', value: 'sctp', disabled: true
  },
  { label: 'HTTP', value: 'http' },
  { label: 'HTTPS', value: 'https' },
];

const MEMORY = [256, 512, 1024, 2048, 4096].map((value) => ({
  label: `${ value }`, value, meta: 'MiB'
}));

const REGIONS = [
  'us-east-1', 'us-east-2', 'us-west-1', 'us-west-2', 'ca-central-1', 'eu-central-1', 'eu-west-1', 'eu-west-2', 'eu-west-3',
  'eu-north-1', 'eu-south-1', 'ap-south-1', 'ap-northeast-1', 'ap-northeast-2', 'ap-southeast-1', 'ap-southeast-2', 'sa-east-1',
].map((value) => ({ label: value, value }));

const meta: Meta<typeof RcSelect> = {
  component: RcSelect,
  argTypes:  {
    modelValue: {
      control:     { type: 'text' },
      description: 'The value of the selected option, bound with `v-model`. `null` or `undefined` when nothing is selected.',
    },
    options: {
      control:     { type: 'object' },
      description: 'The options, each with a `label`, a `value`, and optionally `disabled` and `meta` (secondary text such as a unit). An entry with its own `options` is a group under a `label` heading.',
    },
    loading: { control: { type: 'boolean' }, description: 'Shows a loading row at the end of the list.' },
    hasMore: { control: { type: 'boolean' }, description: 'There are more options to load. The select emits `load-more` when the list reaches its end.' },
    size:    {
      options:     SIZES,
      control:     { type: 'select' },
      description: 'Matches the density of the form. The label, helper text and validation message scale with the field. The list does not.',
    },
    mode: {
      options:     ['edit', 'view'],
      control:     { type: 'select' },
      description: '`view` renders the selected label only, without the field chrome. Unset, the select takes the mode of the nearest RcFieldGroup, or `edit` outside one.',
    },
    disabled: {
      control:     { type: 'boolean' },
      description: 'Unset, the select takes the disabled state of the nearest RcFieldGroup.',
    },
    label: {
      control:     { type: 'text' },
      description: 'The visible label. Without one, give the select an `aria-label`.',
    },
    placeholder: { control: { type: 'text' }, description: 'A hint shown while nothing is selected.' },
    helperText:  { control: { type: 'text' }, description: 'Guidance shown under the select, in every mode.' },
    tooltip:     { control: { type: 'text' }, description: 'Content for the info icon beside the label.' },
    required:    { control: { type: 'boolean' }, description: 'Marks the label and sets `aria-required` on the select.' },
    clearable:   { control: { type: 'boolean' }, description: 'Shows a button that clears the selection while there is one.' },
    resetValue:  { control: { type: 'text' }, description: 'Shows a Reset link that restores this value while the value differs from it.' },

    validationMessage: { control: { type: 'text' }, description: 'A message under the select. Hidden in view mode.' },
    validationStatus:  {
      options:     ['error', 'warning', 'success', 'info'],
      control:     { type: 'select' },
      description: 'Only `error` marks the select `aria-invalid`.',
    },
  },
};

export default meta;
type Story = StoryObj<typeof RcSelect>;

export const Default: Story = {
  render: (args: any) => ({
    components: { RcSelect },
    setup() {
      return { args };
    },
    template: `<div style="${ column }"><RcSelect v-bind="args" @update:model-value="args.modelValue = $event" /></div>`,
  }),
  args: {
    modelValue:  undefined,
    options:     REGIONS,
    label:       'Region',
    placeholder: 'Select a region',
    helperText:  'Where the cluster\'s nodes run.',
    tooltip:     'The region cannot be changed after the cluster is created.',
    required:    true,
  },
};

export const Sizes: Story = {
  render: () => ({
    components: { RcSelect },
    setup() {
      return {
        sizes: SIZES, value: ref('tcp'), options: PROTOCOLS
      };
    },
    template: `
      <div style="${ column }">
        <RcSelect
          v-for="size in sizes"
          :key="size"
          v-model="value"
          :options="options"
          :size="size"
          :label="size"
          tooltip="The header scales with the field."
          helper-text="The helper text scales with the field."
          reset-value="udp"
          clearable
          required
        />
      </div>`,
  }),
};

export const AllStates: Story = {
  render: () => ({
    components: { RcSelect },
    setup() {
      return {
        states: [
          { title: 'edit', props: {} },
          { title: 'disabled', props: { disabled: true } },
          { title: 'view', props: { mode: 'view' } },
        ],
        protocols: PROTOCOLS,
        memory:    MEMORY,
        empty:     ref(null),
        regular:   ref('tcp'),
        unit:      ref(512),
        erasable:  ref('udp'),
      };
    },
    template: `
      <div style="${ grid }">
        <h3 v-for="state in states" :key="state.title" style="${ heading }">{{ state.title }}</h3>
        <template v-for="state in states" :key="state.title + '-empty'">
          <RcSelect v-model="empty" v-bind="state.props" :options="protocols" label="Empty" />
        </template>
        <template v-for="state in states" :key="state.title + '-hint'">
          <RcSelect v-model="empty" v-bind="state.props" :options="protocols" label="Empty with hint" placeholder="Select hint" />
        </template>
        <template v-for="state in states" :key="state.title + '-regular'">
          <RcSelect v-model="regular" v-bind="state.props" :options="protocols" label="Regular value" />
        </template>
        <template v-for="state in states" :key="state.title + '-unit'">
          <RcSelect v-model="unit" v-bind="state.props" :options="memory" label="Specific value type" />
        </template>
        <template v-for="state in states" :key="state.title + '-erasable'">
          <RcSelect v-model="erasable" v-bind="state.props" :options="protocols" label="Erasable value" clearable />
        </template>
      </div>`,
  }),
};

export const Focused: Story = {
  render: () => ({
    components: { RcSelect },
    setup() {
      return { value: ref('tcp'), options: PROTOCOLS };
    },
    template: `<div style="${ column }"><RcSelect v-model="value" :options="options" label="Focused" validation-message="Focus stays blue, even on error." /></div>`,
  }),
  parameters: { pseudo: { focus: ['.rc-select-control'] } },
};

export const Validation: Story = {
  render: () => ({
    components: { RcSelect },
    setup() {
      return {
        messages: {
          error:   'An error message',
          warning: 'A warning message',
          success: 'A success message',
          info:    'An info message',
        },
        value:   ref('tcp'),
        options: PROTOCOLS,
      };
    },
    template: `
      <div style="${ column }">
        <RcSelect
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

export const LongList: Story = {
  render: () => ({
    components: { RcSelect },
    setup() {
      return {
        value:   ref('eu-west-2'),
        options: [...REGIONS, { label: 'A region with a name far too long to fit in the field or the list', value: 'long' }],
      };
    },
    template: `<div style="${ column }"><RcSelect v-model="value" :options="options" label="Region" helper-text="The list scrolls; long labels are truncated." /></div>`,
  }),
};

const NAMESPACES = {
  current: ['default', 'monitoring'],
  other:   ['cattle-system', 'fleet-default', 'kube-system'],
};

export const Groups: Story = {
  render: () => ({
    components: { RcSelect },
    setup() {
      return {
        value:   ref('default'),
        options: [
          { label: 'In current filter', options: NAMESPACES.current.map((value) => ({ label: value, value })) },
          {
            label: 'Other namespaces', meta: `${ NAMESPACES.other.length }`, options: NAMESPACES.other.map((value) => ({ label: value, value }))
          },
        ],
      };
    },
    template: `<div style="${ column }"><RcSelect v-model="value" :options="options" label="Namespace" /></div>`,
  }),
};

const ALL_CONFIG_MAPS = Array.from({ length: 95 }, (_, index) => `config-map-${ String(index + 1).padStart(2, '0') }`);

export const LoadingMore: Story = {
  render: () => ({
    components: { RcSelect },
    setup() {
      const options = ref<{ label: string; value: string }[]>([]);
      const loading = ref(false);
      const hasMore = ref(true);

      // Stands in for a paginated API: 20 options a page, after a short wait
      const loadMore = () => {
        loading.value = true;
        setTimeout(() => {
          const next = ALL_CONFIG_MAPS.slice(options.value.length, options.value.length + 20);

          options.value = [...options.value, ...next.map((value) => ({ label: value, value }))];
          hasMore.value = options.value.length < ALL_CONFIG_MAPS.length;
          loading.value = false;
        }, 600);
      };

      return {
        value: ref(null), options, loading, hasMore, loadMore
      };
    },
    template: `<div style="${ column }"><RcSelect v-model="value" :options="options" :loading="loading" :has-more="hasMore" label="Config map" placeholder="Select a config map" helper-text="Loads 20 at a time as the list scrolls or Down Arrow passes the end." @load-more="loadMore" /></div>`,
  }),
};

export const WithVeeValidate: Story = {
  render: () => ({
    components: { RcSelect, RcButton },
    setup() {
      const { handleSubmit, meta } = useForm({
        validationSchema: toTypedSchema(z.object({
          protocol: z.string({ required_error: 'Select a protocol' }),
          memory:   z.number({ required_error: 'Select the memory' }).min(1024, 'Reserve at least 1024 MiB'),
        })),
      });

      const saved = ref('');
      const save = handleSubmit((values) => {
        saved.value = JSON.stringify(values);
      });

      return {
        protocol: ref(null), memory: ref(512), protocols: PROTOCOLS, memoryOptions: MEMORY, meta, save, saved
      };
    },
    template: `
      <form style="${ column }" novalidate @submit.prevent="save">
        <RcSelect v-model="protocol" name="protocol" :options="protocols" label="Protocol" placeholder="Select a protocol" required />
        <RcSelect v-model="memory" name="memory" :options="memoryOptions" label="Memory reservation" />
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
    components: { RcSelect },
    setup() {
      return { value: ref('tcp'), options: PROTOCOLS };
    },
    template: `<div style="${ column }"><RcSelect v-model="value" :options="options" aria-label="Protocol" size="small" /></div>`,
  }),
};
