<script setup lang="ts">
/**
 * A button element used for performing actions, such as submitting forms or
 * opening dialogs.
 *
 * It's `type="button"` unless given another `type`, so it doesn't submit an
 * enclosing form. Pass `type="submit"` for a form's submit button.
 *
 * Example:
 *
 * <rc-button variant="primary" @click="doAction">Perform an Action</rc-button>
 *
 * <rc-button variant="primary" type="submit">Save</rc-button>
 *
 * Ghost and link buttons can take be sized based on their surrounding text. For
 * example, an action that sits in a line of text or inside a field:
 *
 * <rc-button variant="link" size="inherit" @click="reset">Reset</rc-button>
 */
import { computed, ref, resolveComponent, watchEffect } from 'vue';
import {
  ButtonVariantProps,
  ButtonSizeProps,
  ButtonVariantNewProps,
  ButtonSizeNewProps,
  ButtonSize,
  ButtonInheritVariant,
  ButtonVariant,
  ButtonColorProps,
  DeprecatedButtonVariant,
  IconProps,
  NavigationProps,
} from './types';
import RcIcon from '@components/RcIcon/RcIcon.vue';
import { warnOnce, DEPRECATED_API } from './deprecation';

const buttonVariants: { variant: ButtonVariant, className: string }[] = [
  { variant: 'solid', className: 'variant-primary' },
  { variant: 'outline', className: 'variant-secondary' },
  { variant: 'link', className: 'variant-link' },
  { variant: 'ghost', className: 'variant-ghost' },
];

const deprecatedVariants: Record<DeprecatedButtonVariant, { className: string, replacement?: ButtonVariant }> = {
  primary:     { className: 'variant-primary', replacement: 'solid' },
  secondary:   { className: 'variant-secondary', replacement: 'outline' },
  tertiary:    { className: 'variant-tertiary' },
  multiAction: { className: 'variant-multi-action' },
};

const deprecatedVariantProps: (keyof ButtonVariantProps)[] = ['primary', 'secondary', 'tertiary', 'link', 'multiAction', 'ghost'];

const buttonSizes: { size: keyof ButtonSizeProps, className: string }[] = [
  { size: 'small', className: 'btn-sm' },
];

const buttonSizesNew: { size: ButtonSize | 'inherit', className: string }[] = [
  { size: 'small', className: 'btn-small' },
  { size: 'medium', className: 'btn-medium' },
  { size: 'large', className: 'btn-large' },
  { size: 'inherit', className: 'btn-inherit' },
];

const inheritVariants: ButtonInheritVariant[] = ['ghost', 'link'];

const props = withDefaults(
  defineProps<
        ButtonVariantProps &
        ButtonSizeProps &
        ButtonVariantNewProps &
        ButtonSizeNewProps &
        ButtonColorProps &
        IconProps &
        NavigationProps
    >(),
  {
    size:    'medium',
    variant: 'solid',
    color:   'primary',
    to:      undefined,
    href:    undefined,
  }
);

const canInherit = computed(() => {
  const variant = deprecatedVariantProps.find((prop) => props[prop]) || props.variant;

  return inheritVariants.includes(variant as ButtonInheritVariant);
});

// Fall back to medium if a button variant does not support the `inherit` size
const size = computed(() => (props.size === 'inherit' && !canInherit.value ? 'medium' : props.size));

if (process.env.NODE_ENV !== 'production') {
  watchEffect(() => {
    if (props.to && props.href) {
      console.warn('[RcButton] "to" and "href" are mutually exclusive. Provide only one.'); // eslint-disable-line no-console
    }

    if (props.size === 'inherit' && !canInherit.value) {
      console.warn('[RcButton] size="inherit" needs variant="ghost" or variant="link". Using size="medium" instead.'); // eslint-disable-line no-console
    }
  });
}

const tag = computed(() => {
  if (props.to) {
    return resolveComponent('RouterLink');
  }
  if (props.href) {
    return 'a';
  }

  return 'button';
});

const role = computed(() => (props.to || props.href ? 'link' : 'button'));

const linkProps = computed(() => {
  if (props.to) {
    return { to: props.to };
  }

  if (props.href) {
    return { href: props.href };
  }

  // A native button defaults to submit. A `type` attribute from the caller replaces this.
  return { type: 'button' };
});

const activeVariantClassName = computed(() => {
  if (props.multiAction) {
    warnOnce('[RcButton] The "multiAction" prop is deprecated and will be removed in a future version.', DEPRECATED_API);

    return deprecatedVariants.multiAction.className;
  }

  const activeProp = deprecatedVariantProps.find((variant) => props[variant]);

  if (activeProp) {
    const deprecatedProp = deprecatedVariants[activeProp as DeprecatedButtonVariant];
    const replacement = deprecatedProp?.replacement ?? activeProp;

    warnOnce(
      `[RcButton] The "${ activeProp }" prop is deprecated and will be removed in a future version. ` +
      `Please use variant="${ replacement }" instead.`,
      DEPRECATED_API
    );

    return deprecatedProp?.className ?? buttonVariants.find(({ variant }) => variant === replacement)?.className ?? 'variant-primary';
  }

  const deprecated = deprecatedVariants[props.variant as DeprecatedButtonVariant];

  if (deprecated) {
    const advice = deprecated.replacement ? ` Please use variant="${ deprecated.replacement }" with color="primary" instead.` : '';

    warnOnce(`[RcButton] variant="${ props.variant }" is deprecated and will be removed in a future version.${ advice }`, DEPRECATED_API);

    return deprecated.className;
  }

  return buttonVariants.find(({ variant }) => variant === props.variant)?.className || 'variant-primary';
});

// Only the solid and outline shapes carry color rules, so a color on any other
// shape would be dropped without trace.
const colorableClassNames = ['variant-primary', 'variant-secondary'];

if (process.env.NODE_ENV !== 'production') {
  watchEffect(() => {
    if (props.color && props.color !== 'primary' && !colorableClassNames.includes(activeVariantClassName.value)) {
      warnOnce(`[RcButton] color="${ props.color }" has no effect on variant="${ props.variant }". Color applies to the solid and outline variants.`);
    }
  });
}

const activeSizeClassName = computed(() => {
  const activeSize = buttonSizes.find(({ size }) => props[size]);

  if (activeSize) {
    warnOnce(
      `[RcButton] The "${ activeSize.size }" prop is deprecated and will be removed in a future version. ` +
      `Please use size="${ activeSize.size }" instead.`,
      DEPRECATED_API
    );

    return activeSize.className;
  } else {
    const sizeConfig = buttonSizesNew.find((config) => config.size === size.value);

    return sizeConfig?.className || '';
  }
});

const buttonClass = computed(() => {
  return {
    'rc-button':                    true,
    btn:                            true,
    [activeVariantClassName.value]: true,
    [activeSizeClassName.value]:    !!activeSizeClassName.value,
    [`color-${ props.color }`]:     !!props.color,
  };
});

const RcFocusTarget = ref<HTMLElement | null>(null);

const focus = () => {
  RcFocusTarget?.value?.focus();
};

const preventScroll = (event: KeyboardEvent) => {
  if (tag.value === 'button') {
    return;
  }

  event.preventDefault();
};

const handleSpace = (event: KeyboardEvent) => {
  if (tag.value === 'button') {
    return;
  }

  (event.target as HTMLElement).click();
};

defineExpose({ focus });
</script>

<template>
  <component
    :is="tag"
    ref="RcFocusTarget"
    :role="role"
    v-bind="linkProps"
    :class="{ ...buttonClass }"
    @keydown.space="preventScroll"
    @keyup.space="handleSpace"
  >
    <slot
      v-if="$slots.before || props.leftIcon"
      name="before"
    >
      <RcIcon
        v-if="props.leftIcon"
        class="left-icon"
        :type="props.leftIcon"
        size="inherit"
      />
    </slot>
    <slot>
      <!-- Empty Content -->
    </slot>
    <slot
      v-if="$slots.after || props.rightIcon"
      name="after"
    >
      <RcIcon
        v-if="props.rightIcon"
        class="right-icon"
        :type="props.rightIcon"
        size="inherit"
      />
    </slot>
  </component>
</template>

<style lang="scss" scoped>
@import '../_variables.scss';

.rc-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;

  // Override global .btn > .icon:not(:only-child) { margin-right: 6px } from _button.scss.
  // RcButton uses flex gap for spacing instead. The :not(:only-child) clause matches the global
  // selector so we win on specificity regardless of stylesheet load order; :deep() is needed to
  // target slotted content.
  & > :deep(.icon:not(:only-child)) {
    margin-right: 0;
  }

  // Much of the styling in here came from _button.scss. Because we're making changes from role to variant and we don't want to impact existing use cases we're pulling in some of these styles. We should in the long run deprecate that file.
  // Variant styles
  &.variant-primary {
    background: var(--primary);
    color: var(--primary-text);

    &:hover, &._hover {
      background-color: var(--primary-hover-bg);
      color: var(--primary-text);
    }

    &:focus-visible, &.focused {
      background-color: var(--primary-hover-bg);
      color: var(--primary-text);
    }

    &:focus-visible {
      @include focus-outline;
      outline-offset: 2px;
    }

    &:disabled {
      &, &:hover, &:focus {
        color: var(--disabled-text);
        background: var(--disabled-bg);
        border-color: var(--disabled-bg);
        cursor: not-allowed;
      }
    }
  }

  &.variant-secondary {
    background: var(--secondary, transparent);
    color: var(--on-secondary, var(--primary));
    border: solid 1px var(--secondary-border, var(--primary));

    &:hover, &._hover {
      background: var(--secondary-hover, transparent);
      color: var(--on-secondary, var(--lightest));
    }

    &:focus-visible, &.focused {
      background-color: var(--secondary-hover, var(--primary-hover-bg));
      color: var(--on-secondary, var(--primary-text));
    }

    &:focus-visible {
      @include focus-outline;
      outline-offset: 2px;
    }

    &:disabled {
      &, &:hover, &:focus {
        color: var(--disabled-text);
        background: var(--disabled-bg);
        border-color: var(--disabled-bg);
        cursor: not-allowed;
      }
    }
  }

  &.variant-tertiary {
    background: var(--tertiary, var(--accent-btn));
    color: var(--on-tertiary, var(--primary));
    border: solid 1px var(--tertiary-border, var(--primary));

    &:hover {
      background: var(--tertiary-hover, var(--accent-btn));
      color: var(--on-tertiary-hover, var(--lightest));
    }

    &:focus-visible, &.focused {
      background-color: var(--tertiary-hover, var(--primary-hover-bg));
      color: var(--on-tertiary, var(--primary-text));
    }

    &:focus-visible {
      @include focus-outline;
      outline-offset: 2px;
    }

    &:disabled {
      &, &:hover, &:focus {
        color: var(--disabled-text);
        background: var(--disabled-bg);
        border-color: var(--disabled-bg);
        cursor: not-allowed;
      }
    }
  }

  &.variant-link {
    background: transparent;
    color: var(--link);

    &:hover, &._hover {
      color: var(--lightest);
      background-color: var(--accent-btn);
      box-shadow: none;
    }

    &:focus-visible {
      @include focus-outline;
      outline-offset: 2px;
    }
  }

  &.variant-multi-action {
    background: var(--accent-btn);
    border: solid thin var(--primary);
    color: var(--primary);
    border-radius: 2px;
  }

  &.variant-ghost {
    padding: 0;
    background-color: transparent;

    &:focus-visible {
      @include focus-outline;
      outline-offset: 0;
    }
  }

  &.variant-primary.color-destructive {
    background: var(--buttons-destructive);
    color: var(--buttons-on-destructive);

    &:hover, &._hover {
      background-color: var(--buttons-destructive-hover);
      color: var(--buttons-on-destructive);
    }

    &:focus-visible, &.focused {
      background-color: var(--buttons-destructive-hover);
      color: var(--buttons-on-destructive);
    }

    &:focus-visible {
      @include focus-outline;
      outline-offset: 2px;
    }

    &:disabled {
      &, &:hover, &:focus {
        color: var(--disabled-text);
        background: var(--disabled-bg);
        border-color: var(--disabled-bg);
        cursor: not-allowed;
      }
    }
  }

  &.variant-secondary.color-destructive {
    background: transparent;
    color: var(--buttons-destructive-quiet);
    border-color: var(--buttons-destructive-quiet);

    &:hover, &._hover {
      background: var(--buttons-destructive);
      color: var(--buttons-on-destructive);
      border-color: var(--buttons-destructive);
    }

    &:focus-visible, &.focused {
      background: var(--buttons-destructive);
      color: var(--buttons-on-destructive);
      border-color: var(--buttons-destructive);
    }

    &:focus-visible {
      @include focus-outline;
      outline-offset: 2px;
    }

    &:disabled {
      &, &:hover, &:focus {
        color: var(--disabled-text);
        background: var(--disabled-bg);
        border-color: var(--disabled-bg);
        cursor: not-allowed;
      }
    }
  }

  // Size styles
  &.btn-small {
    //:not(.btn-sm) is being used to make the style more specific to override global styles. We may want to get rid of those styles at some point.
    &, &:not(.btn-sm) {
      // Unitless ratio chosen so font-size * line-height (12px * 4/3 = 16px)
      // is a whole pixel value. A fractional computed line-height (e.g. the
      // previous 140% = 16.8px) shifts text ~1px off-center within the
      // flex-centered button in Chrome, but not in Firefox.
      line-height: calc(4 / 3);
      font-size: 12px;
      min-height: $rc-button-small-height;

      padding: var(--rc-button-padding, 0 8px);
      gap: 8px;
    }
  }

  &.btn-medium {
    //:not(.btn-sm) is being used to make the style more specific to override global styles. We may want to get rid of those styles at some point.
    &, &:not(.btn-sm) {
      // Unitless ratio chosen so font-size * line-height (14px * 10/7 = 20px)
      // is a whole pixel value. See note in .btn-small for why this matters.
      line-height: calc(10 / 7);
      font-size: 14px;
      min-height: $rc-button-medium-height;

      padding: var(--rc-button-padding, 0 12px);
      gap: 8px;
    }
  }

  &.btn-inherit {
    // Takes the size of the surrounding text. :not(.btn-sm) outranks the global
    // .btn rule, which sets a 40px min-height and line-height.
    &, &:not(.btn-sm) {
      min-height: 0;
      padding: var(--rc-button-padding, 0);
      gap: 0.5em;
      color: inherit;
      font: inherit;
      vertical-align: baseline;
    }

    &.variant-link {
      color: var(--link);

      &:hover, &._hover {
        background: none;
        color: var(--link);
        text-decoration: underline;
      }
    }
  }

  &.btn-large {
    // This is the default size brought by the global button styling
    &, &:not(.btn-sm) {
      // Unitless ratio chosen so font-size * line-height (16px * 1.5 = 24px)
      // is a whole pixel value. See note in .btn-small for why this matters.
      line-height: 1.5;
      font-size: 16px;
      min-height: $rc-button-large-height;

      padding: var(--rc-button-padding, 0 16px);
      gap: 12px;
    }
  }
}</style>
