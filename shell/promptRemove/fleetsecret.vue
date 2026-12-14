<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useStore } from 'vuex';
import { Banner } from '@components/Banner';
import { LabeledInput } from '@components/Form/LabeledInput';
import { useI18n } from '@shell/composables/useI18n';
import { escapeHtml } from '@shell/utils/string';
import FleetSecretUsedBy, { FleetSecretUse } from '@shell/components/fleet/FleetSecretUsedBy.vue';

interface FleetSecret {
  id: string;
  metadata: { name: string; namespace: string };
  fleetUses: FleetSecretUse[];
  fleetAppBundles: unknown[];
  fetchFleetUses: () => Promise<string[]>;
}

const props = withDefaults(defineProps<{
  value: FleetSecret[];
  randomPosition?: number;
  error?: string;
}>(), { randomPosition: 0, error: '' });

const emit = defineEmits(['delete-disabled', 'errors', 'done']);

const store = useStore();
const { t } = useI18n(store);

const NAMES_SHOWN = 5;

const workspace = computed(() => props.value[0]?.metadata?.namespace || '');

// Until the workspace's App Bundles are read, every secret would look unused
const loading = ref(true);
const unreadable = ref<string[]>([]);

props.value[0]?.fetchFleetUses()
  .then((types) => {
    unreadable.value = types;
  })
  .finally(() => {
    loading.value = false;
  });

const inUse = computed(() => props.value.filter((secret) => secret.fleetAppBundles.length));
const policyOnly = computed(() => props.value.filter((secret) => secret.fleetUses.length && !secret.fleetAppBundles.length));
const unused = computed(() => props.value.filter((secret) => !secret.fleetUses.length));

function nameList(secrets: FleetSecret[]): string {
  const names = secrets.map((secret) => secret.metadata.name);
  const shown = names.slice(0, NAMES_SHOWN).join(', ');

  return names.length > NAMES_SHOWN ? `${ shown } ${ t('fleet.secrets.remove.more', { count: names.length - NAMES_SHOWN }) }` : shown;
}

const nameToMatch = computed(() => {
  const names = inUse.value.map((secret) => secret.metadata.name);

  return names[Math.floor(props.randomPosition * Math.min(names.length, NAMES_SHOWN))] || '';
});

const confirmName = ref('');
const confirmed = computed(() => !inUse.value.length || confirmName.value === nameToMatch.value);

watch(() => loading.value || !confirmed.value, (disabled) => emit('delete-disabled', disabled), { immediate: true });
</script>

<template>
  <div
    class="fleet-secret-remove"
    data-testid="fleet-secret-remove"
  >
    <p class="mb-10">
      {{ t('fleet.secrets.remove.intro', { count: value.length, names: nameList(value), workspace }, true) }}
    </p>

    <p
      v-if="loading"
      class="text-muted mb-10"
      data-testid="fleet-secret-remove-loading"
    >
      <i class="icon icon-spinner icon-spin mr-5" />{{ t('fleet.secrets.remove.loading', { workspace }, true) }}
    </p>
    <template v-else>
      <Banner
        v-if="unreadable.length"
        color="warning"
        data-testid="fleet-secret-remove-unreadable"
      >
        {{ t('fleet.secrets.usedBy.unreadable', { types: unreadable.join(', ') }, true) }}
      </Banner>

      <template v-if="inUse.length">
        <Banner
          color="warning"
          data-testid="fleet-secret-remove-in-use"
        >
          {{ t('fleet.secrets.remove.inUse', { count: inUse.length }, true) }}
        </Banner>
        <div
          v-for="secret in inUse"
          :key="secret.id"
          class="mb-10"
        >
          <h4 class="mb-5">
            {{ secret.metadata.name }}
          </h4>
          <FleetSecretUsedBy
            :uses="secret.fleetUses"
            effect="delete"
          />
        </div>
      </template>

      <template v-if="policyOnly.length">
        <Banner
          color="info"
          data-testid="fleet-secret-remove-policy"
        >
          {{ t('fleet.secrets.remove.policyOnly', { count: policyOnly.length }, true) }}
        </Banner>
        <div
          v-for="secret in policyOnly"
          :key="secret.id"
          class="mb-10"
        >
          <h4 class="mb-5">
            {{ secret.metadata.name }}
          </h4>
          <FleetSecretUsedBy
            :uses="secret.fleetUses"
            effect="delete"
          />
        </div>
      </template>

      <p
        v-if="unused.length"
        class="text-muted mb-10"
        data-testid="fleet-secret-remove-unused"
      >
        {{ unused.length === value.length ? t('fleet.secrets.remove.unused', { count: unused.length }, true) : t('fleet.secrets.remove.unusedSome', { count: unused.length }, true) }}
      </p>

      <div
        v-if="inUse.length"
        class="mt-10"
        data-testid="fleet-secret-remove-confirm"
      >
        <p
          v-clean-html="t('fleet.secrets.remove.confirm', { name: `<b>${ escapeHtml(nameToMatch) }</b>` }, true)"
          class="mb-5"
        />
        <LabeledInput
          v-model:value="confirmName"
          type="text"
          :aria-label="nameToMatch"
          data-testid="fleet-secret-remove-confirm-input"
        />
      </div>
    </template>

    <div
      v-if="error"
      class="text-error mt-10"
    >
      {{ error }}
    </div>
  </div>
</template>

<style lang="scss" scoped>
.fleet-secret-remove {
  max-height: 60vh;
  overflow-y: auto;
}
</style>
