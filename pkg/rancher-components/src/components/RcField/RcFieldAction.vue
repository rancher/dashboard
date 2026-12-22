<script setup lang="ts">
/**
 * An icon button that sits inside a field's box, such as Clear. Its label is also its tooltip.
 *
 * Example:
 *
 * <rc-field-action icon="close" :label="t('component.rcInput.clear')" size="medium" @click="clear" />
 */
import RcButton from '@components/RcButton/RcButton.vue';
import RcIcon from '@components/RcIcon/RcIcon.vue';
import type { RcIconType } from '@components/RcIcon/types';
import type { RcFieldSize } from '@components/RcField/types';

const props = withDefaults(defineProps<{
  /**
   * The icon to draw.
   */
  icon: RcIconType;

  /**
   * The accessible name of the button.
   */
  label: string;

  /**
   * The size of the field the button sits in.
   */
  size?: RcFieldSize;
}>(), { size: 'medium' });
</script>

<template>
  <rc-button
    v-clean-tooltip="props.label"
    type="button"
    variant="ghost"
    size="inherit"
    :class="['rc-field-action', `rc-field-action-${ props.size }`]"
    :aria-label="props.label"
  >
    <rc-icon
      :type="props.icon"
      size="inherit"
    />
  </rc-button>
</template>

<style lang="scss" scoped>
// RcIcon has no 12px size, so the icon takes the button's font size
.rc-field-action {
  &.rc-field-action-small {
    font-size: 12px;
  }

  &.rc-field-action-medium {
    font-size: 14px;
  }

  &.rc-field-action-large {
    font-size: 16px;
  }
}
</style>
