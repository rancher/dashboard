<script setup lang="ts">
import { computed } from 'vue';
import { useStore } from 'vuex';
import SortableTable from '@shell/components/SortableTable';
import { useI18n } from '@shell/composables/useI18n';

export interface FleetSecretUse {
  role: string;
  resource: {
    id: string;
    type: string;
    metadata: { name: string };
    stateDisplay?: string;
    stateBackground?: string;
    detailLocation?: object;
  };
}

const props = withDefaults(defineProps<{
  uses: FleetSecretUse[];
  effect?: 'change' | 'delete';
}>(), { effect: 'change' });

const store = useStore();
const { t } = useI18n(store);

const rows = computed(() => {
  const byResource = new Map<FleetSecretUse['resource'], string[]>();

  props.uses.forEach(({ role, resource }) => {
    const roles = byResource.get(resource) || [];

    byResource.set(resource, roles.includes(role) ? roles : [...roles, role]);
  });

  return Array.from(byResource.entries()).map(([resource, roles]) => ({
    key:             `${ resource.type }/${ resource.id }`,
    name:            resource.metadata.name,
    kind:            store.getters['type-map/labelFor'](store.getters['management/schemaFor'](resource.type), 1),
    roles:           roles.map((role) => t(`fleet.secrets.role.${ role }`, {}, true)).join(', '),
    effects:         roles.map((role) => t(`fleet.secrets.effect.${ props.effect }.${ role }`, {}, true)).join(' '),
    stateDisplay:    resource.stateDisplay || '',
    stateBackground: resource.stateBackground || '',
    detailLocation:  resource.detailLocation,
  }));
});

const headers = computed(() => [
  {
    name:      'state',
    labelKey:  'tableHeaders.state',
    value:     'stateDisplay',
    sort:      'stateDisplay',
    formatter: 'BadgeStateFormatter',
    width:     100,
  },
  {
    name:      'name',
    labelKey:  'tableHeaders.name',
    value:     'name',
    sort:      'name',
    formatter: 'LinkDetail',
  },
  {
    name:     'kind',
    labelKey: 'tableHeaders.type',
    value:    'kind',
    sort:     'kind',
  },
  {
    name:     'roles',
    labelKey: 'fleet.secrets.usedBy.headers.as',
    value:    'roles',
    sort:     'roles',
  },
  {
    name:     'effects',
    labelKey: `fleet.secrets.usedBy.headers.${ props.effect }`,
    value:    'effects',
  },
]);
</script>

<template>
  <div data-testid="fleet-secret-used-by">
    <p
      v-if="!rows.length"
      class="text-muted"
    >
      {{ t('fleet.secrets.usedBy.empty', {}, true) }}
    </p>
    <SortableTable
      v-else
      :rows="rows"
      :headers="headers"
      :table-actions="false"
      :row-actions="false"
      :search="false"
      key-field="key"
      default-sort-by="name"
    />
  </div>
</template>
