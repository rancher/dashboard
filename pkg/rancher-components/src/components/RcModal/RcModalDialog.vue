<script setup lang="ts">
import {
  computed, onBeforeUnmount, onMounted, ref, useSlots
} from 'vue';
import { useStore } from 'vuex';
import { useI18n } from '@shell/composables/useI18n';
import { DEFAULT_FOCUS_TRAP_OPTS, getFirstFocusableElement, useBasicSetupFocusTrap } from '@shell/composables/focusTrap';
import { generateRandomAlphaString } from '@shell/utils/string';
import RcButton from '@components/RcButton/RcButton.vue';
import { RcHeading } from '@components/RcHeading';
import { widthFor, type RcModalProps } from './types';

defineOptions({ inheritAttrs: false });

const props = defineProps<Omit<RcModalProps, 'show'>>();

const emit = defineEmits<{
  open: [];
  close: [];
  cancel: [];
  'primary-action': [];
}>();

const slots = useSlots();

const store = useStore();
const { t } = useI18n(store);

const uid = generateRandomAlphaString(12);
const dialogId = `rc-modal-${ uid }`;
const titleId = `rc-modal-title-${ uid }`;

const width = computed(() => widthFor(props.size));

const hasTitle = computed(() => !!props.title || !!slots.title);

const hasActions = computed(() => !!slots.actions || !!slots['primary-action']);

const dialog = ref<HTMLElement | null>(null);
const body = ref<HTMLElement | null>(null);
const actions = ref<HTMLElement | null>(null);

const bodyScrolls = ref(false);

const measureBody = () => {
  bodyScrolls.value = !!body.value && body.value.scrollHeight > body.value.clientHeight;
};

const bodyIsNamedRegion = computed(() => bodyScrolls.value && hasTitle.value);

function firstControlIn(region: HTMLElement | null): HTMLElement | null {
  const first = region && getFirstFocusableElement(region);

  return first && first !== document.body ? first : null;
}

function autofocusTarget(): HTMLElement | null {
  const marked = dialog.value?.querySelector<HTMLElement>('[autofocus]');

  if (!marked) {
    return null;
  }

  return marked.tabIndex >= 0 || marked.hasAttribute('tabindex') ? marked : firstControlIn(marked);
}

function initialFocus(): HTMLElement {
  return (autofocusTarget() || firstControlIn(body.value) || (bodyScrolls.value ? body.value : null) || firstControlIn(actions.value) || body.value || dialog.value) as HTMLElement;
}

let bodyResize: ResizeObserver | undefined;

let lastFocused: HTMLElement | null = null;
let parkedFrom: HTMLElement | null = null;
let focusWatch: MutationObserver | undefined;

function canHoldFocus(el: HTMLElement): boolean {
  return el.isConnected && !el.matches(':disabled') && !el.closest('[inert], [hidden]') && (el.checkVisibility?.() ?? true);
}

function onFocusin(event: FocusEvent) {
  if (event.target !== dialog.value) {
    lastFocused = event.target as HTMLElement;
    parkedFrom = null;
  }
}

function checkFocus() {
  const active = document.activeElement;

  if (lastFocused && (active === lastFocused || active === document.body) && !canHoldFocus(lastFocused)) {
    parkedFrom = lastFocused;
    lastFocused = null;
    dialog.value?.focus();
  } else if (parkedFrom && active === dialog.value && canHoldFocus(parkedFrom)) {
    parkedFrom.focus();
  }
}

onMounted(() => {
  emit('open');

  measureBody();

  if (body.value && typeof ResizeObserver !== 'undefined') {
    bodyResize = new ResizeObserver(measureBody);
    bodyResize.observe(body.value);
  }

  if (dialog.value && typeof MutationObserver !== 'undefined') {
    focusWatch = new MutationObserver(checkFocus);
    focusWatch.observe(dialog.value, {
      subtree: true, attributes: true, attributeFilter: ['disabled', 'hidden', 'inert', 'style', 'class']
    });
  }
});

onBeforeUnmount(() => {
  bodyResize?.disconnect();
  focusWatch?.disconnect();
});

useBasicSetupFocusTrap(`#${ dialogId }`, {
  ...DEFAULT_FOCUS_TRAP_OPTS,
  escapeDeactivates: false,
  fallbackFocus:     `#${ dialogId }`,
  initialFocus,
});

function close() {
  emit('close');
}

function cancel() {
  emit('cancel');
  close();
}

function primaryAction() {
  emit('primary-action');
}

const slotContext = {
  close,
  cancel,
  primaryAction,
};

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    event.stopPropagation();
    cancel();
  }
}

let pressedOnOverlay = false;

function onOverlayMousedown(event: MouseEvent) {
  const isOverlay = event.target === event.currentTarget;

  pressedOnOverlay = isOverlay && event.button === 0;

  if (isOverlay) {
    event.preventDefault();
  }
}

function onOverlayMouseup(event: MouseEvent) {
  if (event.target !== event.currentTarget) {
    pressedOnOverlay = false;
  }
}

function onBackgroundClick() {
  const shouldClose = pressedOnOverlay;

  pressedOnOverlay = false;

  if (shouldClose && props.clickToClose) {
    cancel();
  }
}
</script>

<template>
  <div
    class="rc-modal-overlay"
    data-testid="rc-modal-overlay"
    @mousedown.capture="onOverlayMousedown"
    @mouseup.capture="onOverlayMouseup"
    @click.self="onBackgroundClick"
  >
    <div
      :id="dialogId"
      ref="dialog"
      v-bind="$attrs"
      class="rc-modal"
      role="dialog"
      aria-modal="true"
      :aria-labelledby="hasTitle ? titleId : undefined"
      tabindex="-1"
      @keydown="onKeydown"
      @focusin="onFocusin"
    >
      <div class="content">
        <RcHeading
          v-if="hasTitle"
          :id="titleId"
          :size="3"
          class="title"
          data-testid="rc-modal-title"
        >
          <slot name="title">
            {{ title }}
          </slot>
        </RcHeading>
        <div
          ref="body"
          class="body"
          :tabindex="bodyScrolls ? 0 : undefined"
          :role="bodyIsNamedRegion ? 'region' : undefined"
          :aria-labelledby="bodyIsNamedRegion ? titleId : undefined"
          data-testid="rc-modal-body"
        >
          <slot />
        </div>
      </div>
      <div
        v-if="hasActions"
        ref="actions"
        class="actions"
        data-testid="rc-modal-actions"
      >
        <slot
          name="actions"
          v-bind="slotContext"
        >
          <RcButton
            variant="tertiary"
            size="large"
            data-testid="rc-modal-cancel"
            @click="cancel"
          >
            {{ t('generic.cancel') }}
          </RcButton>
          <slot
            name="primary-action"
            v-bind="slotContext"
          />
        </slot>
      </div>
    </div>
  </div>
</template>

<style lang="scss" scoped>
// Room for a 2px focus ring around body content, including RadioButton's `left: -4px` label,
// so the body's `overflow: auto` doesn't clip it
$focus-ring-gutter: 6px;
$enter-duration: 200ms;
$leave-duration: 150ms;
$dialog-offset: 8px;

.rc-modal-overlay {
  --rc-modal-width: v-bind(width);

  position: fixed;
  inset: 0;
  padding: 40px;
  overflow: auto;
  overscroll-behavior: contain;
  background-color: var(--overlay-bg);
  display: flex;
  justify-content: center;
  align-items: center;
  z-index: z-index('modalOverlay');
}

// The classes RcModal's transition puts on the overlay
.rc-modal-overlay-enter-active {
  transition: opacity $enter-duration ease-out;

  .rc-modal {
    transition: transform $enter-duration cubic-bezier(0.2, 0, 0, 1);
  }
}

.rc-modal-overlay-leave-active {
  transition: opacity $leave-duration ease-in;

  .rc-modal {
    transition: transform $leave-duration ease-in;
  }
}

.rc-modal-overlay-enter-from,
.rc-modal-overlay-leave-to {
  opacity: 0;

  @media (prefers-reduced-motion: no-preference) {
    .rc-modal {
      transform: translateY($dialog-offset) scale(0.98);
    }
  }
}

.rc-modal {
  display: flex;
  flex-direction: column;
  gap: 40px;
  width: var(--rc-modal-width);
  min-width: 0;
  max-width: 100%;
  max-height: 100%;
  overflow: hidden;
  padding: 24px;
  background-color: var(--modal-bg);
  border-radius: var(--border-radius-lg);

  &:focus-visible {
    @include focus-outline;
    outline-offset: 2px;
  }

  .content {
    display: flex;
    flex-direction: column;
    gap: 16px;
    flex: 1 1 auto;
    min-height: 0;
  }

  .title {
    flex-shrink: 0;
    margin: 0;
    line-height: 1.4;
  }

  .body {
    display: flex;
    flex-direction: column;
    gap: 24px;
    min-height: 0;
    overflow: auto;
    overscroll-behavior: contain;
    line-height: 1.4;

    padding: $focus-ring-gutter;
    margin: -$focus-ring-gutter;

    &:focus-visible {
      @include focus-outline;
      outline-offset: -2px;
    }

    > :deep(:first-child) {
      margin-top: 0;
    }

    > :deep(:last-child) {
      margin-bottom: 0;
    }
  }

  .actions {
    display: flex;
    flex-direction: row;
    justify-content: flex-end;
    align-items: center;
    gap: 16px;
    flex-shrink: 0;
  }
}

</style>
