<script setup lang="ts">
/**
 * Positions a select's floating content below its field, using floating-vue
 * as a positioner only: the content draws its own box.
 *
 * The anchor is passed as `reference-node` rather than put in floating-vue's
 * default slot, because floating-vue sets, then removes, `aria-describedby`
 * on the elements in that slot, which would drop the field's description.
 *
 * This is designed to construct selects and should not be commonly used for
 * Dashboard feature development.
 *
 * Example:
 *
 * <rc-select-popper :shown="open" :reference-node="fieldBox">
 *   <rc-select-listbox ... />
 * </rc-select-popper>
 */
const props = withDefaults(defineProps<{
  shown: boolean;
  /**
   * Returns the element the content lines up with.
   */
  referenceNode:() => Element | null | undefined;
  /**
   * Makes the content as wide as the reference element.
   */
  autoSize?: boolean;
  /**
   * Closes the content on a click outside it, by emitting `hide`.
   */
  autoHide?: boolean;
}>(), {
  autoSize: true,
  autoHide: false,
});

const emit = defineEmits<{
  hide: [];
  /**
   * The content is in the document and positioned.
   */
  shown: [];
}>();

const onUpdateShown = (shown: boolean) => {
  if (!shown) {
    emit('hide');
  }
};
</script>

<template>
  <!-- Inline, because a scoped style doesn't reach floating-vue's root element.
       Without it the anchor is a flex item in the field and adds a gap. -->
  <v-dropdown
    class="rc-select-popper-anchor"
    style="display: contents;"
    no-auto-focus
    :triggers="[]"
    :shown="props.shown"
    :auto-hide="props.autoHide"
    :distance="4"
    :reference-node="props.referenceNode"
    :auto-size="props.autoSize"
    placement="bottom-start"
    popper-class="rc-select-popper"
    @update:shown="onUpdateShown"
    @apply-show="emit('shown')"
  >
    <template #popper>
      <slot />
    </template>
  </v-dropdown>
</template>

<style lang="scss">
// floating-vue teleports the popper to <body>, out of this component's scope.
// Its theme and the shell's global popper rule draw a padded, bordered box and
// an arrow; the content draws the menu itself, so the popper only positions it.
.rc-select-popper.v-popper__popper {
  border: 0;
  background: none;
  box-shadow: none;

  .v-popper__wrapper, .v-popper__inner {
    overflow: visible;
    padding: 0;
    border: 0;
    border-radius: 0;
    background: none;
    box-shadow: none;
  }

  .v-popper__arrow-container {
    display: none;
  }
}
</style>
