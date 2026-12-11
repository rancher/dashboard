<script>
import ArrayListGrouped from '@shell/components/form/ArrayListGrouped';
import KeyValue from '@shell/components/form/KeyValue';
import { LabeledInput } from '@components/Form/LabeledInput';
import { set } from '@shell/utils/object';
import { _VIEW } from '@shell/config/query-params';

const EMPTY_RULES = Object.freeze([]);

export default {
  emits: ['validation-changed'],

  components: {
    ArrayListGrouped, KeyValue, LabeledInput
  },

  props: {
    mode: {
      type:     String,
      required: true,
    },

    value: {
      type:     Object,
      required: true,
    },
  },

  data() {
    return {
      entries: [],
      EMPTY_RULES,
    };
  },

  created() {
    if (!this.value.spec.rkeConfig?.registries?.mirrors) {
      set(this.value, 'spec.rkeConfig.registries.mirrors', {});
    }

    const mirrorMap = this.value.spec.rkeConfig?.registries?.mirrors || {};

    for ( const hostname in mirrorMap ) {
      this.entries.push({
        hostname,
        endpoints: (mirrorMap[hostname].endpoint || []).join(', '),
        rewrite:   mirrorMap[hostname].rewrite || {},
      });
    }
  },

  computed: {
    defaultAddValue() {
      return {
        hostname:  '',
        endpoints: '',
        rewrite:   {}
      };
    },

    isView() {
      return this.mode === _VIEW;
    },

    requiredHostnameRules() {
      return [
        (val) => !val?.trim() ? this.t('validation.required', { key: this.t('registryMirror.hostnameLabel') }) : undefined
      ];
    },

    allMirrorsValid() {
      return this.entries.every((entry) => !this.hasMirrorContent(entry) || !!entry.hostname?.trim());
    },
  },

  watch: {
    allMirrorsValid: {
      handler(valid) {
        this.$emit('validation-changed', valid);
      },
      immediate: true,
    },
  },

  beforeUnmount() {
    if (!this.allMirrorsValid) {
      this.$emit('validation-changed', true);
    }
  },

  methods: {
    hasMirrorContent(entry) {
      return !!entry?.endpoints?.trim() || Object.keys(entry?.rewrite || {}).length > 0;
    },

    isHostnameInvalid(entry) {
      return !this.isView && this.hasMirrorContent(entry) && !entry.hostname?.trim();
    },

    update(entries) {
      const mirrors = {};

      for ( const entry of entries ) {
        const hostname = entry.hostname?.trim();

        if ( !hostname || mirrors[hostname] ) {
          continue;
        }

        mirrors[hostname] = { endpoint: (entry.endpoints || '').split(/\s*,\s*/).map((x) => x.trim()) };
        if (entry.rewrite) {
          mirrors[hostname].rewrite = entry.rewrite;
        }
      }
      set(this.value, 'spec.rkeConfig.registries.mirrors', mirrors);
    },
  }
};
</script>

<template>
  <div>
    <h3>
      {{ t('registryMirror.header') }}
      <i
        v-clean-tooltip="t('registryMirror.toolTip')"
        class="icon icon-info"
      />
    </h3>
    <p class="mb-20">
      {{ t('registryMirror.description') }}
    </p>
    <ArrayListGrouped
      v-model:value="entries"
      :add-label="t('registryMirror.addLabel')"
      :default-add-value="defaultAddValue"
      :initial-empty-row="true"
      :mode="mode"
      @update:value="update"
    >
      <template #default="{row, i}">
        <div class="row">
          <div class="col span-6">
            <LabeledInput
              v-model:value="row.value.hostname"
              :label="t('registryMirror.hostnameLabel')"
              :placeholder="t('registryMirror.hostnamePlaceholder')"
              :mode="mode"
              :required="!isView && hasMirrorContent(row.value)"
              :rules="hasMirrorContent(row.value) ? requiredHostnameRules : EMPTY_RULES"
              :require-dirty="false"
              :aria-invalid="isHostnameInvalid(row.value) ? 'true' : undefined"
              :data-testid="`registry-mirror-host-input-${i}`"
            />
          </div>
          <div class="col span-6">
            <LabeledInput
              v-model:value="row.value.endpoints"
              :label="t('registryMirror.endpointsLabel')"
              :placeholder="t('registryMirror.endpointsPlaceholder')"
              :mode="mode"
              :data-testid="`registry-mirror-endpoints-input-${i}`"
            />
          </div>
        </div>
        <div class="row mt-20">
          <div class="col span-12">
            <h3>
              {{ t('registryMirrorRewrite.header') }}
              <i
                v-clean-tooltip="t('registryMirrorRewrite.toolTip')"
                class="icon icon-info"
              />
            </h3>
            <KeyValue
              v-model:value="row.value.rewrite"
              :mode="mode"
              :add-label="t('registryMirrorRewrite.addLabel')"
              :read-allowed="false"
              :key-label="t('registryMirrorRewrite.keyLabel')"
              :key-placeholder="t('registryMirrorRewrite.keyPlaceholder')"
              :value-label="t('registryMirrorRewrite.valueLabel')"
              :value-placeholder="t('registryMirrorRewrite.valuePlaceholder')"
            />
          </div>
        </div>
      </template>
    </ArrayListGrouped>
  </div>
</template>
