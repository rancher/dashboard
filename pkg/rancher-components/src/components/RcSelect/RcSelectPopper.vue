<script setup lang="ts">
import { onBeforeUnmount, watch } from 'vue';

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
  /**
   * The content has finished fading out after `shown` turned false.
   */
  hidden: [];
}>();

const onUpdateShown = (shown: boolean) => {
  if (!shown) {
    emit('hide');
  }
};

// floating-vue's fade lasts .15s; the slide below matches it
const TRANSITION_MS = 150;
let hiddenTimer: ReturnType<typeof setTimeout> | undefined;

watch(() => props.shown, (shown) => {
  clearTimeout(hiddenTimer);

  if (!shown) {
    hiddenTimer = setTimeout(() => emit('hidden'), TRANSITION_MS);
  }
});

onBeforeUnmount(() => clearTimeout(hiddenTimer));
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

  // floating-vue fades the popper; the content also slides down from the field as it
  // opens, and back up as it closes. The popper's own transform positions it.
  .v-popper__wrapper {
    transition: transform 150ms ease-out;
  }

  &.v-popper__popper--show-from .v-popper__wrapper,
  &.v-popper__popper--hide-to .v-popper__wrapper {
    transform: translateY(-4px);
  }

  &.v-popper__popper--hide-to .v-popper__wrapper {
    transition-timing-function: ease-in;
  }

  @media (prefers-reduced-motion: reduce) {
    .v-popper__wrapper {
      transition: none;
      transform: none !important;
    }
  }
}
</style>
