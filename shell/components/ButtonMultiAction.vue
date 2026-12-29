<script setup lang="ts">
import { RcButton } from '@components/RcButton';

defineEmits(['click']);

type Props = {
  borderless?: boolean;
  invisible?: boolean;
}

defineProps<Props>();
</script>

<template>
  <RcButton
    :variant="borderless ? 'ghost' : 'outline'"
    class="actions"
    :class="{ borderless, invisible }"
    @click="(e: Event) => $emit('click', e)"
  >
    <i
      class="icon icon-actions"
      :alt="t('sortableTable.tableActionsImgAlt')"
    />
  </RcButton>
</template>

<style lang="scss" scoped>
.borderless {
  color: var(--primary);

  &:focus-visible {
    outline-offset: -2px;
  }

  &:hover, &:focus-visible {
    background-color: var(--accent-btn);
    box-shadow: none;
  }
}
</style>
