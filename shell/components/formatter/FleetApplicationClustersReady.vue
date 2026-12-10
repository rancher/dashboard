<script>

export default {
  name: 'FleetApplicationClustersReady',

  components: {},

  props: {
    value: {
      type:    Number,
      default: 0
    },

    row: {
      type:     Object,
      required: true
    },

    col: {
      type:    Object,
      default: () => {}
    },

    rowKey: {
      type:    String,
      default: '',
    },

    getCustomDetailLink: {
      type:    Function,
      default: null
    },
  },

  methods: {
    parseTargetMode(row) {
      return row.targetInfo?.mode === 'clusterGroup' ? this.t('fleet.application.warningTooltip.clusterGroup') : this.t('fleet.application.warningTooltip.cluster');
    },
  },
};
</script>

<template>
  <span
    v-if="!row.clusterInfo"
    class="text-muted"
  >&mdash;</span>
  <span
    v-else-if="row.clusterInfo.unready"
    class="text-warning"
    data-testid="fleet-application-clusters-unready"
  >{{ row.clusterInfo.ready }}/{{
    row.clusterInfo.total }}</span>
  <span
    v-else
    class="cluster-count-info"
  >
    {{ row.clusterInfo.ready }}/{{ row.clusterInfo.total }}
    <i
      v-if="!row.clusterInfo.total"
      v-clean-tooltip.bottom="{ content: parseTargetMode(row), triggers: ['hover', 'touch', 'focus'] }"
      role="img"
      :aria-label="parseTargetMode(row)"
      tabindex="0"
      class="icon icon-warning"
      data-testid="fleet-application-no-clusters-warning"
    />
  </span>
</template>

<style lang="scss" scoped>
.cluster-count-info {
  display: flex;
  align-items: center;

  i {
    margin-left: 5px;
    font-size: 22px;
    color: var(--warning);
  }
}
</style>
