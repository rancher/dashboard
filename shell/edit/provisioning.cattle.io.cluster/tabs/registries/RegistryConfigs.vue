<script>
import { clone } from '@shell/utils/object';
import ArrayListGrouped from '@shell/components/form/ArrayListGrouped';
import { LabeledInput } from '@components/Form/LabeledInput';
import { Checkbox } from '@components/Form/Checkbox';
import SelectOrCreateAuthSecret from '@shell/components/form/SelectOrCreateAuthSecret';
import CreateEditView from '@shell/mixins/create-edit-view';
import SecretSelector from '@shell/components/form/SecretSelector';
import { SECRET_TYPES as TYPES } from '@shell/config/secret';
import { isBase64EncodedCert } from '@shell/utils/string';
import { base64Decode, base64Encode } from '@shell/utils/crypto';

export default {
  emits: ['updateConfigs', 'validation-changed'],

  components: {
    ArrayListGrouped,
    LabeledInput,
    Checkbox,
    SelectOrCreateAuthSecret,
    SecretSelector,
  },

  mixins: [CreateEditView],

  props: {
    mode: {
      type:     String,
      required: true,
    },

    value: {
      type:     Object,
      required: true,
    },

    clusterRegisterBeforeHook: {
      // We use this hook instead of the create hook from the CreateEditView
      // mixin because this is a form within a form, therefore we
      // need the hook from the parent component.
      type:     Function,
      required: true
    }
  },

  data() {
    return {
      entries:         [],
      defaultAddValue: {
        hostname:             '',
        authConfigSecretName: null,
        caBundle:             '',
        insecureSkipVerify:   false,
        tlsSecretName:        null,
      }
    };
  },

  computed: {
    TLS: {
      get() {
        return TYPES.TLS;
      },
    },

    caBundleRules() {
      return [
        (value) => {
          if (!value) {
            return undefined;
          }

          const isPem = value.trimStart().startsWith('-----BEGIN ');
          const isValidBase64 = isBase64EncodedCert(value);

          return (!isPem && !isValidBase64) ? this.t('registryConfig.caBundle.validationError') : undefined;
        }
      ];
    },

    // Derives validation state from entries directly, so it auto-updates when entries are added or removed
    allCaBundlesValid() {
      return this.entries.every((entry) => {
        return this.caBundleRules.every((rule) => !rule(entry.caBundle));
      });
    },
  },

  watch: {
    allCaBundlesValid: {
      handler(valid) {
        this.$emit('validation-changed', valid);
      },
      immediate: true,
    },
  },

  mounted() {
    window.z = this;
  },

  created() {
    const configMap = clone(this.value.spec.rkeConfig?.registries?.configs) || {};

    for ( const hostname in configMap ) {
      if (configMap[hostname]) {
        configMap[hostname].insecureSkipVerify = configMap[hostname].insecureSkipVerify ?? this.defaultAddValue.insecureSkipVerify;
        configMap[hostname].authConfigSecretName = configMap[hostname].authConfigSecretName ?? this.defaultAddValue.authConfigSecretName;

        const caBundle = configMap[hostname].caBundle ?? this.defaultAddValue.caBundle;

        // Decode base64 for display so the user sees readable PEM text
        configMap[hostname].caBundle = isBase64EncodedCert(caBundle) ? base64Decode(caBundle) : caBundle;

        configMap[hostname].tlsSecretName = configMap[hostname].tlsSecretName ?? this.defaultAddValue.tlsSecretName;
      }

      this.entries.push({
        hostname,
        ...configMap[hostname],
      });
    }
  },

  methods: {
    update() {
      const configs = {};

      for ( const entry of this.entries ) {
        const h = entry.hostname;

        if ( !h || configs[h] ) {
          continue;
        }

        configs[h] = {
          ...entry,
          // If the value is already base64, use as-is to avoid double-encoding
          caBundle: entry.caBundle ? (isBase64EncodedCert(entry.caBundle) ? entry.caBundle : base64Encode(entry.caBundle)) : null
        };

        delete configs[h].hostname;
      }

      this.value.spec.rkeConfig.registries.configs = configs;
      this.$emit('updateConfigs', configs);
    },

    wrapRegisterBeforeHook(fn, ...args) {
      async function wrapFn(...params) {
        const result = await fn(...params);

        return new Promise((resolve) => {
          setTimeout(() => {
            resolve(result);
          }, 50);
        });
      }
      this.clusterRegisterBeforeHook(wrapFn, ...args);
    }
  }
};
</script>

<template>
  <div>
    <h3>
      {{ t('registryConfig.header') }}
      <i
        v-clean-tooltip="t('registryConfig.toolTip')"
        class="icon icon-info"
      />
    </h3>
    <p class="mb-20">
      {{ t('registryConfig.description') }}
    </p>
    <ArrayListGrouped
      v-model:value="entries"
      :add-label="t('registryConfig.addLabel')"
      :default-add-value="defaultAddValue"
      :initial-empty-row="true"
      :mode="mode"
      data-testid="registry-authentication"
      @update:value="update"
    >
      <template #default="{row, i}">
        <div class="row">
          <div class="col span-6">
            <LabeledInput
              v-model:value="row.value.hostname"
              label="Registry Hostname"
              :mode="mode"
              :data-testid="`registry-auth-host-input-${i}`"
            />
            <SelectOrCreateAuthSecret
              v-model:value="row.value.authConfigSecretName"
              :register-before-hook="wrapRegisterBeforeHook"
              :append-unique-id-to-hook="true"
              in-store="management"
              :allow-ssh="false"
              :allow-rke="true"
              :vertical="true"
              :namespace="value.metadata.namespace"
              :mode="mode"
              generate-name="registryconfig-auth-"
              :data-testid="`registry-auth-select-or-create-${i}`"
              :cache-secrets="false"
              @update:value="update"
            />
          </div>
          <div class="col span-6">
            <SecretSelector
              v-model:value="row.value.tlsSecretName"
              in-store="management"
              :mode="mode"
              :types="[TLS]"
              :namespace="value.metadata.namespace"
              secret-name-label="TLS Secret"
              :data-testid="`registry-tls-secret-${i}`"
            />

            <LabeledInput
              v-model:value="row.value.caBundle"
              :data-testid="`registry-caBundle-${i}`"
              class="mt-20"
              type="multiline"
              label="CA Cert Bundle"
              :mode="mode"
              :rules="caBundleRules"
              :require-dirty="false"
              :tooltip="t('registryConfig.caBundle.tooltip')"
            />

            <div>
              <Checkbox
                v-model:value="row.value.insecureSkipVerify"
                class="mt-10"
                :mode="mode"
                label="Skip TLS Verifications"
              />
            </div>
          </div>
        </div>
      </template>
    </ArrayListGrouped>
  </div>
</template>
