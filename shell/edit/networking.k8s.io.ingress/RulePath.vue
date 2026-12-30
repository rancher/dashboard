<script>
import InputWithSelect from '@shell/components/form/InputWithSelect';
import { LabeledInput } from '@components/Form/LabeledInput';
import Select from '@shell/components/form/Select';
import { getBackendServicePort, isIngressPathRequired } from '@shell/utils/ingress';
import { get, set } from '@shell/utils/object';
import formRulesGenerator from '@shell/utils/validators/formRules/index';
import debounce from 'lodash/debounce';

export default {
  emits:      ['update:value', 'remove'],
  components: {
    InputWithSelect, LabeledInput, Select
  },
  props: {
    value: {
      type:    Object,
      default: () => {
        return {};
      }
    },
    serviceTargets: {
      type:    Array,
      default: () => []
    },
    ingress: {
      type:     Object,
      required: true
    },
    rules: {
      default: () => ({
        path:   [],
        port:   [],
        target: []
      }),
      type: Object,
    }
  },
  setup() {
    const pathTypes = [
      'Prefix',
      'Exact',
      'ImplementationSpecific'
    ];

    return { pathTypes };
  },
  data() {
    return {
      serviceName: undefined,
      servicePort: undefined,
      pathType:    undefined,
      path:        undefined,
    };
  },
  computed: {
    portOptions() {
      const service = this.serviceTargets.find((s) => s.label === this.serviceName);

      return service?.ports || [];
    },
    serviceTargetStatus() {
      const serviceName = this.serviceName?.label || this.serviceName;
      const isValueAnOption = !serviceName || this.serviceTargets.find((target) => serviceName === target.value);

      return isValueAnOption ? null : 'warning';
    },
    serviceTargetTooltip() {
      if (this.serviceTargetStatus === 'warning' ) {
        return this.t('ingress.rules.target.doesntExist');
      }

      return this.t('ingress.rules.target.tooltip');
    },
    isPathRequired() {
      return isIngressPathRequired(this.ingress.showPathType, this.pathType);
    },
    showPathRequiredImmediately() {
      const serviceName = this.serviceName?.label ?? this.serviceName;
      const hasServicePort = this.servicePort !== undefined && this.servicePort !== null && this.servicePort !== '';

      return Boolean(serviceName || hasServicePort || this.pathType === 'Exact');
    },
    pathRules() {
      const rules = [...(this.rules.path || [])];

      if (this.isPathRequired) {
        const { required } = formRulesGenerator(this.t.bind(this), { key: this.t('ingress.rules.path.label') });
        const pathRequired = (val) => required(val);

        rules.unshift(this.showPathRequiredImmediately ? pathRequired : required);
      }

      return rules;
    },
  },
  created() {
    this.queueUpdate = debounce(this.update, 500);

    set(this.value, 'backend', this.value.backend || {});
    set(this.value, 'path', this.value.path || '');
    set(this.value, 'pathType', this.value.pathType || this.pathTypes[0]);
    set(this.value.backend, this.ingress.serviceNamePath, get(this.value.backend, this.ingress.serviceNamePath) || '');

    this.serviceName = get(this.value.backend, this.ingress.serviceNamePath);
    this.servicePort = getBackendServicePort(this.value.backend, this.ingress);
    this.pathType = this.value.pathType;
    this.path = this.value.path;
  },
  beforeUnmount() {
    this.queueUpdate?.cancel();
  },
  methods: {
    flushUpdate() {
      this.queueUpdate.cancel();
      this.update();
    },
    update() {
      const parsed = Number.parseInt(this.servicePort);
      const servicePort = Number.isNaN(parsed) ? this.servicePort : parsed;
      const serviceName = this.serviceName?.label ?? this.serviceName;
      const out = {
        id: this.value.id, backend: {}, path: this.path, pathType: this.pathType
      };

      const portPath = typeof servicePort === 'number' ? this.ingress.servicePortPath : this.ingress.servicePortNamePath;

      set(out.backend, portPath, servicePort);
      set(out.backend, this.ingress.serviceNamePath, serviceName);

      this.$emit('update:value', out);
    },
    updatePathTypeAndPath(values) {
      const pathTypeChanged = values.selected !== this.pathType;

      this.path = values.text;
      this.pathType = values.selected;

      if (pathTypeChanged) {
        this.flushUpdate();
      } else {
        this.queueUpdate();
      }
    },
    focus() {
      this.$refs.first.focus();
    },
    remove() {
      this.$emit('remove');
    }
  }
};
</script>
<template>
  <div
    class="rule-path row"
    data-testid="ingress-rule-path-row"
  >
    <div
      v-if="ingress.showPathType"
      class="col span-6"
      data-testid="ingress-rule-path"
    >
      <InputWithSelect
        ref="first"
        class="path-type"
        data-testid="ingress-rule-path-input"
        :joined-right="true"
        :options="pathTypes"
        :placeholder="t('ingress.rules.path.placeholder', undefined, true)"
        :select-value="value.pathType"
        :text-value="value.path"
        :searchable="false"
        :text-required="isPathRequired"
        :text-rules="pathRules"
        :require-dirty="!showPathRequiredImmediately"
        @update:value="updatePathTypeAndPath"
      />
    </div>
    <div
      v-else
      class="col span-4"
      data-testid="ingress-rule-path"
    >
      <input
        ref="first"
        v-model="path"
        data-testid="ingress-rule-path-input"
        :placeholder="t('ingress.rules.path.placeholder', undefined, true)"
        @input="queueUpdate"
      >
    </div>
    <div
      class="col"
      :class="{'span-3': ingress.showPathType, 'span-4': !ingress.showPathType}"
      data-testid="ingress-rule-target"
    >
      <Select
        v-model:value="serviceName"
        :class="{ 'target-select-joined': ingress.showPathType }"
        :options="serviceTargets"
        :status="serviceTargetStatus"
        :taggable="true"
        :searchable="true"
        :tooltip="serviceTargetTooltip"
        :hover-tooltip="true"
        @update:value="servicePort = ''; flushUpdate();"
      />
    </div>
    <div
      class="col"
      :class="{'span-2': ingress.showPathType, 'span-3': !ingress.showPathType}"
      data-testid="ingress-rule-port"
      :style="{'margin-right': '0px'}"
    >
      <LabeledInput
        v-if="portOptions.length === 0"
        v-model:value="servicePort"
        class="fullHeightInput"
        :placeholder="t('ingress.rules.port.placeholder')"
        :rules="rules.port"
        @update:value="queueUpdate"
      />
      <Select
        v-else
        v-model:value="servicePort"
        :options="portOptions"
        :placeholder="t('ingress.rules.port.placeholder')"
        :rules="rules.port"
        @update:value="flushUpdate"
      />
    </div>
    <button
      type="button"
      class="btn btn-sm role-link col"
      @click="remove"
    >
      {{ t('ingress.rules.removePath') }}
    </button>
  </div>
</template>
<style lang="scss" scoped>
// TODO #11952: Correct deep statement
$row-height: 40px;
.rule-path {
  :deep(.labeled-input) {
    padding: 0 !important;
    height: 100%;

    input.no-label {
      height: calc($row-height - 2px);
      padding: 10px;
    }
  }

  :deep(.col), INPUT {
    height: $row-height;
  }
  &, :deep(.input-container) {
    height: $row-height;
  }

  [data-testid="ingress-rule-path"].span-6 {
    margin-right: -1px;
    width: calc(49.125% + 1.75% + 1px);
  }

  .target-select-joined {
    border-top-left-radius: 0;
    border-bottom-left-radius: 0;
  }

  :deep(.input-container) :deep(.in-input.unlabeled-select) {
    width: initial;
  }

  button {
    line-height: $row-height;
  }

  :deep(.v-select) INPUT {
    height: 50px;
  }
  :deep(.labeled-input) {
    padding-top: 6px;
  }

  :deep(.unlabeled-select) {
    height: 100%;
  }

  :deep(.in-input.unlabeled-select) {
    min-width: 200px;
  }
}
</style>
