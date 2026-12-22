<script setup lang="ts">
import { onBeforeUnmount, onMounted, onUpdated, ref } from 'vue';
import RcButton from '@components/RcButton/RcButton.vue';
import RcIcon from '@components/RcIcon/RcIcon.vue';
import { RcTagProps } from './types';

const props = withDefaults(defineProps<RcTagProps>(), {
  disabled: false, showClose: false, highlight: undefined, size: undefined, closeFocusable: true
});
const emit = defineEmits(['close']);

const onCloseMousedown = (event: MouseEvent) => {
  if (!props.closeFocusable) {
    event.preventDefault();
  }
};

// A sized tag truncates its label, so it shows the full label as a tooltip
// while it's cut off. The tooltip reads its content as the pointer enters,
// so truncation is tracked as the label resizes rather than on hover.
const label = ref<HTMLElement | null>(null);
const truncatedText = ref<string | undefined>();

const checkTruncation = () => {
  const el = label.value;

  truncatedText.value = props.size && el && el.scrollWidth > el.clientWidth ? el.textContent?.trim() || undefined : undefined;
};

let resizeObserver: ResizeObserver | undefined;

onMounted(() => {
  checkTruncation();

  // jsdom has no ResizeObserver
  if (typeof ResizeObserver !== 'undefined' && label.value) {
    resizeObserver = new ResizeObserver(checkTruncation);
    resizeObserver.observe(label.value);
  }
});

// The label text or size can change without the label box resizing
onUpdated(checkTruncation);

onBeforeUnmount(() => resizeObserver?.disconnect());
</script>

<template>
  <div
    class="rc-tag"
    :class="{
      [props.type]: true,
      disabled: props.disabled,
      highlight: props.highlight,
      [`rc-tag-${ props.size }`]: !!props.size,
    }"
  >
    <span
      ref="label"
      v-clean-tooltip="truncatedText"
      class="rc-tag-label"
    ><slot name="default" /></span>
    <RcButton
      v-if="props.showClose"
      type="button"
      variant="ghost"
      size="inherit"
      class="rc-tag-close"
      :aria-label="props.closeAriaLabel"
      :disabled="props.disabled"
      :tabindex="props.closeFocusable ? undefined : -1"
      @mousedown="onCloseMousedown"
      @click="emit('close')"
    >
      <RcIcon
        type="close"
        size="inherit"
      />
    </RcButton>
  </div>
</template>

<style lang="scss" scoped>
.rc-tag {
    --rc-tag-close-size: 12px;

    display: inline-flex;
    min-height: 24px;
    padding: 2px 8px;
    align-items: center;
    gap: 8px;

    border-radius: 4px;
    border: 1px solid var(--rc-active-border);

    overflow: hidden;
    text-overflow: ellipsis;
    font-family: Lato;
    font-size: 13px;
    font-style: normal;
    font-weight: 400;
    line-height: 20px;
    color: var(--body-text);

    // Figma Rancher-DS, Multiple choice token (1819:6952). Padding subtracts
    // the 1px border from the design value.
    // Without a size, the label adds no layout box so the tag lays out content as before
    .rc-tag-label {
        display: contents;
    }

    &.rc-tag-small, &.rc-tag-medium, &.rc-tag-large {
        box-sizing: border-box;
        max-width: 100%;
        min-width: 0;
        min-height: 0;
        // A container can set --rc-tag-block-size to match its line height (for example,
        // text beside the tags) while keeping the size's padding and font.
        height: var(--rc-tag-block-size, var(--rc-tag-height));
        padding: 0 calc(var(--rc-tag-padding-x) - 1px);
        font-size: var(--rc-tag-font-size);
        // Cap line-height to the tag's inner height so text isn't clipped
        line-height: min(1.4em, calc(var(--rc-tag-block-size, var(--rc-tag-height)) - 2px));

        .rc-tag-label {
            display: block;
            overflow: hidden;
            min-width: 0;
            white-space: nowrap;
            text-overflow: ellipsis;
        }
    }

    &.rc-tag-small {
        --rc-tag-height: 16px;
        --rc-tag-padding-x: 4px;
        --rc-tag-font-size: 12px;
        --rc-tag-close-size: 10px;
    }

    &.rc-tag-medium {
        --rc-tag-height: 24px;
        --rc-tag-padding-x: 8px;
        --rc-tag-font-size: 14px;
        --rc-tag-close-size: 12px;
    }

    &.rc-tag-large {
        --rc-tag-height: 32px;
        --rc-tag-padding-x: 12px;
        --rc-tag-font-size: 16px;
        --rc-tag-close-size: 14px;
    }

    .rc-tag-close {
      flex: none;
      padding: 0;
      line-height: var(--rc-tag-close-size);
      min-height: var(--rc-tag-close-size);
      background: none;
      color: inherit;

      &, .rc-icon {
        width: var(--rc-tag-close-size);
        height: var(--rc-tag-close-size);
        font-size: var(--rc-tag-close-size);
      }
    }

    &.disabled .rc-tag-close {
      cursor: not-allowed;
    }

    &.active {
        border-color: var(--rc-active-border);
        background: var(--rc-active-background);
        cursor: pointer;

        &.highlight, &:hover {
            border-color: var(--rc-primary-hover);
            background: var(--rc-active-background);
        }

        &.disabled {
            border-color: var(--rc-active-border);
            background: var(--rc-active-disabled-background);
            color: var(--rc-disabled-text-color);

            cursor: not-allowed;
        }
    }

    &.inactive {
        background: var(--rc-inactive-background);
        border-color: var(--rc-inactive-border);

        &.disabled {
            border-color: var(--rc-inactive-disabled-border);
            color: var(--rc-disabled-text-color);
        }
    }
}
</style>
