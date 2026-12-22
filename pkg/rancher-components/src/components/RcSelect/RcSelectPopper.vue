<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue';

/**
 * Positions a select's floating content below its field using floating-vue for
 * positioning only; the content renders its own box.
 *
 * Pass the anchor via `reference-node` instead of floating-vue's default slot.
 * floating-vue sets and removes `aria-describedby` on elements in that slot,
 * which would drop the field's description.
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
   * Emits `hide` when the user clicks outside the content.
   */
  autoHide?: boolean;
}>(), {
  autoSize: true,
  autoHide: false,
});

const emit = defineEmits<{
  hide: [];
  /**
   * Emitted when the content is in the document and positioned.
   */
  shown: [];
  /**
   * Emitted after the content finishes fading out when `shown` becomes false.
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

// floating-vue repositions on scroll and window resize, but not when the anchor
// moves or changes size in the layout, such as a multiple select gaining a line
// of tokens or content above the field growing. Check the anchor each frame while shown.
const dropdown = ref<{ onResize:() => void } | null>(null);
let trackFrame: number | undefined;

const stopTracking = () => {
  if (trackFrame !== undefined) {
    cancelAnimationFrame(trackFrame);
    trackFrame = undefined;
  }
};

const trackAnchor = (anchor: Element, last?: DOMRect) => {
  const rect = anchor.getBoundingClientRect();

  if (last && (rect.x !== last.x || rect.y !== last.y || rect.width !== last.width || rect.height !== last.height)) {
    dropdown.value?.onResize();
  }

  trackFrame = requestAnimationFrame(() => trackAnchor(anchor, rect));
};

watch(() => props.shown, (shown) => {
  stopTracking();

  const anchor = props.referenceNode();

  if (shown && anchor) {
    trackAnchor(anchor);
  }
}, { immediate: true });

onBeforeUnmount(() => {
  clearTimeout(hiddenTimer);
  stopTracking();
});
</script>

<template>
  <!-- Inline, because a scoped style doesn't reach floating-vue's root element.
       Without it the anchor is a flex item in the field and adds a gap. -->
  <v-dropdown
    ref="dropdown"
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
