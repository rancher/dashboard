<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useStore } from 'vuex';

import { sortBy } from '@shell/utils/sort';
import { NAMESPACE } from '@shell/config/types';
import { _CREATE, _EDIT } from '@shell/config/query-params';
import LabeledSelectWithCreate from '@shell/components/form/LabeledSelectWithCreate.vue';
import { useI18n } from '@shell/composables/useI18n';
import type { SelectOption } from '@shell/types/components/labeledSelect';
import type { Validator } from '@shell/utils/validators/formRules/index';

/**
 * A self-contained namespace selector that:
 *  - Reads namespaces from the Vuex store (or accepts overrides)
 *  - Prepends a "Create new namespace" option when the user has permission
 *  - Lists namespaces outside the header's namespace filter in their own group, behind a "Show N other namespaces" /
 *    "Hide other namespaces" option
 *  - Delegates the create/select UI to LabeledSelectWithCreate
 *  - Emits `update:value` (the namespace string) and `isNamespaceNew`
 */
defineOptions({ name: 'NamespaceSelect' });

interface RawNamespace {
  id?: string;
  name?: string;
  nameDisplay?: string;
  [key: string]: any;
}

interface NormalizedNamespace extends RawNamespace {
  id: string;
  nameDisplay: string;
}

type Mapper = (ns: NormalizedNamespace) => SelectOption;

const SHOW_OTHER = '__show_other__';
const HIDE_OTHER = '__hide_other__';

interface Props {
  value?: string | null;
  mode?: string;
  label?: string;
  /** takes precedence over label if set */
  labelKey?: string | null;
  placeholder?: string;
  createPlaceholder?: string;
  disabled?: boolean;
  forceNamespace?: string | null;
  noDefaultNamespace?: boolean;
  override?: (string | RawNamespace)[] | null;
  options?: (string | RawNamespace)[] | null;
  mapper?: Mapper | null;
  createNamespaceOverride?: boolean;
  createAllowed?: boolean;
  /**
   * schema id of the resource being created; in create mode only namespaces the user may create it in are listed, and
   * an existing pre-selected namespace the user may not create it in is replaced by the first one listed, if any
   */
  resourceType?: string | null;
  rules?: Validator[];
  name?: string;
  appendToBody?: boolean;
  requireDirty?: boolean;
  required?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  value:                   null,
  mode:                    _CREATE,
  label:                   undefined,
  labelKey:                'nameNsDescription.namespace.label',
  placeholder:             'namespace.selectOrCreate',
  createPlaceholder:       'namespace.createNamespace',
  disabled:                false,
  forceNamespace:          null,
  noDefaultNamespace:      false,
  override:                null,
  options:                 null,
  mapper:                  null,
  createNamespaceOverride: false,
  createAllowed:           true,
  resourceType:            null,
  rules:                   () => [],
  name:                    undefined,
  appendToBody:            false,
  requireDirty:            true,
  required:                false,
});

const emit = defineEmits<{(e: 'update:value', value: string): void, (e: 'isNamespaceNew', value: boolean): void}>();

const store = useStore();
const { t } = useI18n(store);

const isCreate = computed(() => props.mode === _CREATE);

const storeNamespaces = computed(() => store.getters.namespaces());
const productNamespaces = computed(() => store.getters.productNamespaces());
const currentCluster = computed(() => store.getters.currentCluster);
const inStore = computed(() => store.getters['currentStore']());
const nsSchema = computed(() => store.getters[`${ inStore.value }/schemaFor`](NAMESPACE));

const typeToCheck = computed(() => {
  if (!isCreate.value || props.override || props.options || props.forceNamespace || !props.resourceType) {
    return null;
  }

  return store.getters[`${ inStore.value }/schemaFor`](props.resourceType)?.attributes?.namespaced ? props.resourceType : null;
});

const namespacesAllowingCreate = ref<Set<string> | null>(null);
const loadingNamespacesAllowingCreate = ref(false);

const canCreateNamespace = computed(() => {
  return (nsSchema.value?.collectionMethods || []).includes('POST') && currentCluster.value?.canUpdate;
});

const namespace = ref<string | null>(
  props.forceNamespace ??
    props.value ??
    (!props.noDefaultNamespace ? store.getters['defaultNamespace'] : null)
);

const allowingCreate = (ids: string[]) => {
  const allowed = namespacesAllowingCreate.value;

  return allowed ? ids.filter((id) => allowed.has(id)) : ids;
};

const toSortedOptions = (namespaces: (string | RawNamespace)[]): SelectOption[] => {
  const normalized: NormalizedNamespace[] = namespaces
    .map((ns) => {
      if (typeof ns === 'string') {
        return { nameDisplay: ns, id: ns };
      }

      const id = ns?.id || ns?.name;
      const nameDisplay = ns?.nameDisplay || ns?.name || id;

      return {
        ...ns,
        nameDisplay,
        id,
      };
    })
    .filter((ns): ns is NormalizedNamespace => !!ns.id);

  const mapped = normalized
    .map(props.mapper || ((obj: NormalizedNamespace) => ({
      label: obj.nameDisplay,
      value: obj.id,
    })));

  return sortBy(mapped, 'label');
};

const realNamespaceOptions = computed<SelectOption[]>(() => {
  let namespaces: (string | RawNamespace)[];

  if (props.override) {
    namespaces = props.override;
  } else if (props.options) {
    namespaces = props.options.map((ns) => (typeof ns === 'string' ? ns : (ns.name || ns.id))).filter(Boolean).sort() as string[];
  } else {
    namespaces = allowingCreate(Object.keys(storeNamespaces.value));
  }

  const sorted = toSortedOptions(namespaces);

  if (props.forceNamespace) {
    sorted.unshift({ label: props.forceNamespace, value: props.forceNamespace });
  }

  return sorted;
});

/**
 * Namespaces the product shows that the header's namespace filter leaves out
 */
const otherNamespaceOptions = computed<SelectOption[]>(() => {
  if (props.override || props.options || props.forceNamespace) {
    return [];
  }

  const filtered = storeNamespaces.value;

  return toSortedOptions(allowingCreate(Object.keys(productNamespaces.value).filter((id) => !filtered[id])));
});

const showOther = ref(false);
const otherShownMessage = computed(() => (showOther.value ? t('namespace.select.otherShown', { count: otherNamespaceOptions.value.length }) : ''));
const search = ref('');

const namespaceSelectOptions = computed<SelectOption[]>(() => {
  const sorted = [...realNamespaceOptions.value];
  const other = otherNamespaceOptions.value;

  // A namespace the user just created via the "create new" flow doesn't
  // exist in the store's namespace list yet - it isn't actually created
  // until save. Without a matching option, the underlying select has
  // nothing to display for the current value and falls back to blank.
  if (namespace.value && !sorted.some((o) => o.value === namespace.value) && !other.some((o) => o.value === namespace.value)) {
    sorted.unshift({ label: namespace.value, value: namespace.value });
  }

  if (!other.length) {
    return sorted;
  }

  const otherGroup: SelectOption[] = [
    {
      label: t('namespace.select.other'), kind: 'group', disabled: true
    },
    ...other
  ];

  if (!realNamespaceOptions.value.length) {
    return [...sorted, ...otherGroup];
  }

  // Also shown while searching, so a search finds a namespace outside the filter, and when the value is one, so it's in view
  const otherForced = !!search.value || other.some((o) => o.value === namespace.value);
  let otherPart: SelectOption[];

  if (otherForced) {
    otherPart = otherGroup;
  } else if (showOther.value) {
    otherPart = [{
      label: t('namespace.select.hideOther'), value: HIDE_OTHER, kind: 'highlighted'
    }, ...otherGroup];
  } else {
    otherPart = [{
      label: t('namespace.select.showOther', { count: other.length }), value: SHOW_OTHER, kind: 'highlighted'
    }];
  }

  return [
    {
      label: t('namespace.select.inFilter'), kind: 'group', disabled: true
    },
    ...sorted,
    {
      // LabeledSelect keys options by label, and LabeledSelectWithCreate adds its own 'divider'
      label: 'namespace-select-other-divider', kind: 'divider', disabled: true
    },
    ...otherPart
  ];
});

const lastIsNamespaceNew = ref<boolean | null>(null);

// Keep in sync when the parent changes value externally
watch(() => props.value, (val) => {
  if (val !== namespace.value) namespace.value = val ?? null;
});

const isNew = (val: string) => !val || ![...realNamespaceOptions.value, ...otherNamespaceOptions.value].find((o) => o.value === val);

function emitNamespaceNewIfChanged(nextIsNew: boolean) {
  if (lastIsNamespaceNew.value !== nextIsNew) {
    lastIsNamespaceNew.value = nextIsNew;
    emit('isNamespaceNew', nextIsNew);
  }
}

function emitChange(val: string) {
  namespace.value = val;
  emit('update:value', val);
  emitNamespaceNewIfChanged(isNew(val));
}

function dispatchCreateNamespace(creating: boolean) {
  store.dispatch('cru-resource/setCreateNamespace', creating);
}
const isCreatingNamespace = ref(false);
const selectRef = ref<InstanceType<typeof LabeledSelectWithCreate> | null>(null);

function onUpdate(val: string) {
  if (val === SHOW_OTHER || val === HIDE_OTHER) {
    // Picking an option closes the dropdown, so open it again with the other namespaces shown or hidden. Wait for the
    // key event to finish: focus back in the search before Enter's keypress would submit the form the select is in
    showOther.value = val === SHOW_OTHER;
    const highlight = showOther.value ? otherNamespaceOptions.value[0]?.value : SHOW_OTHER;

    setTimeout(() => {
      selectRef.value?.forceOpen();
      selectRef.value?.focusSearch();
      if (highlight) {
        selectRef.value?.highlightOption(highlight);
      }
    });

    return;
  }

  if (!isCreatingNamespace.value) {
    dispatchCreateNamespace(false);
  }
  emitChange(val);
}

function onCreating() {
  // The select is swapped for the create input, so it won't tell us its search was cleared
  search.value = '';
  isCreatingNamespace.value = true;
  dispatchCreateNamespace(true);
  emitNamespaceNewIfChanged(true);
}

// The select doesn't bring a selected option into view when it opens, and an other namespace can be far down the list
function onOpen() {
  const current = namespace.value;

  if (current && otherNamespaceOptions.value.some((o) => o.value === current)) {
    selectRef.value?.highlightOption(current);
  }
}

function onCancel() {
  isCreatingNamespace.value = false;
  dispatchCreateNamespace(false);
  const defaultNs = store.getters['defaultNamespace'] || realNamespaceOptions.value.find((o) => !!o.value)?.value;

  emitChange(defaultNs);
}

async function fetchNamespacesAllowingCreate(type: string): Promise<Set<string> | null> {
  const collection = nsSchema.value?.links?.collection;

  if (!collection) {
    return null;
  }

  try {
    const res = await store.dispatch(`${ inStore.value }/request`, { url: `${ collection }?checkPermissions=${ type }&include=metadata.name` });
    const namespaces: any[] = res?.data || [];

    if (namespaces.some((ns) => !ns.resourcePermissions)) {
      return null;
    }

    return new Set(namespaces
      .filter((ns) => !!ns.resourcePermissions[type]?.create)
      .map((ns) => ns.id));
  } catch (e) {
    // eslint-disable-next-line no-console
    console.warn(`Unable to check which namespaces allow creating ${ type }; listing all of them`, e);

    return null;
  }
}

function leaveNamespaceNotAllowingCreate(allowed: Set<string>) {
  const current = namespace.value;

  if (!current || allowed.has(current) || !store.getters[`${ inStore.value }/byId`](NAMESPACE, current)) {
    return;
  }

  const firstAllowed = realNamespaceOptions.value[0]?.value;

  if (firstAllowed) {
    emitChange(firstAllowed);
  }
}

watch(typeToCheck, async(type) => {
  namespacesAllowingCreate.value = null;
  loadingNamespacesAllowingCreate.value = !!type;

  if (!type) {
    return;
  }

  const allowed = await fetchNamespacesAllowingCreate(type);

  if (type === typeToCheck.value) {
    namespacesAllowingCreate.value = allowed;
    loadingNamespacesAllowingCreate.value = false;

    if (allowed) {
      leaveNamespaceNotAllowingCreate(allowed);
    }
  }
}, { immediate: true });

const createAllowedHere = computed(() => props.createAllowed && (canCreateNamespace.value || props.createNamespaceOverride));

const isReallyDisabled = computed(() => !!props.forceNamespace || props.disabled || props.mode === _EDIT);
</script>

<template>
  <div>
    <LabeledSelectWithCreate
      ref="selectRef"
      :value="namespace"
      :name="name"
      :clearable="createAllowedHere"
      :options="namespaceSelectOptions"
      :disabled="isReallyDisabled"
      :mode="mode"
      :label="label"
      :label-key="labelKey"
      :placeholder="t(placeholder)"
      :create-label="t('namespace.createNamespace')"
      :create-placeholder="t(createPlaceholder)"
      :create-allowed="createAllowedHere"
      :loading="loadingNamespacesAllowingCreate"
      :rules="rules"
      :append-to-body="appendToBody"
      :require-dirty="requireDirty"
      :required="required"
      @update:value="onUpdate"
      @creating="onCreating"
      @cancel="onCancel"
      @search="search = $event"
      @open="onOpen"
    />
    <div
      class="sr-only"
      role="status"
      aria-live="polite"
    >
      {{ otherShownMessage }}
    </div>
  </div>
</template>
