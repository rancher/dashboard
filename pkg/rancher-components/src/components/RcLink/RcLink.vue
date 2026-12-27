<script setup lang="ts">
/**
 * A text link that sits in a line of text and wraps with it. Use it to take the user somewhere, and
 * RcButton to perform an action.
 *
 * Example:
 *
 * <rc-link href="/docs">Read the docs</rc-link>
 *
 * <rc-link :to="{ name: 'clusters' }" left-icon="cluster">Clusters</rc-link>
 *
 * The `before` and `after` slots take a custom icon in place of `left-icon` and `right-icon`.
 */
import {
  Comment, computed, createTextVNode, resolveComponent, Text, useSlots, watchEffect
} from 'vue';
import RcIcon from '@components/RcIcon/RcIcon.vue';
import type { RcLinkProps } from './types';

const props = withDefaults(defineProps<RcLinkProps>(), {
  type:      'primary',
  size:      'inherit',
  to:        undefined,
  href:      undefined,
  target:    undefined,
  leftIcon:  undefined,
  rightIcon: undefined,
});

if (process.env.NODE_ENV !== 'production') {
  watchEffect(() => {
    if (props.to && props.href) {
      console.warn('[RcLink] "to" and "href" are mutually exclusive. Provide only one.'); // eslint-disable-line no-console
    }
  });
}

const tag = computed(() => (props.to ? resolveComponent('RouterLink') : 'a'));

const linkProps = computed(() => {
  if (props.to) {
    return { to: props.to };
  }

  return {
    href: props.href,
    rel:  props.target === '_blank' ? 'noopener noreferrer nofollow' : undefined,
  };
});

const slots = useSlots();

const trimmedLabel = () => {
  const nodes = slots.default?.() || [];
  const content = nodes.filter(({ type }) => type !== Comment);

  return nodes.map((node) => {
    if (node.type !== Text) {
      return node;
    }

    let text = String(node.children);

    if (node === content[0]) {
      text = text.trimStart();
    }

    if (node === content[content.length - 1]) {
      text = text.trimEnd();
    }

    return createTextVNode(text);
  });
};
</script>

<template>
  <component
    :is="tag"
    v-bind="linkProps"
    :target="props.target"
    class="rc-link"
    :class="[`type-${ props.type }`, `size-${ props.size }`]"
  >
    <slot name="before">
      <RcIcon
        v-if="props.leftIcon"
        :type="props.leftIcon"
        size="inherit"
      />
    </slot>
    <span class="rc-link-label">
      <component
        :is="node"
        v-for="(node, i) in trimmedLabel()"
        :key="node.key ?? `_${ i }`"
      />
    </span>
    <slot name="after">
      <RcIcon
        v-if="props.rightIcon"
        :type="props.rightIcon"
        size="inherit"
      />
    </slot>
  </component>
</template>

<style lang="scss" scoped>
.rc-link {
  --rc-link-gap: 4px;

  &, &:hover {
    text-decoration: none;
  }

  &:focus-visible {
    @include focus-outline;
    outline-offset: 2px;
  }

  &.type-primary {
    color: var(--link);

    &:hover {
      color: var(--body-text);
    }
  }

  &.type-secondary {
    color: inherit;
    border-bottom: 1px solid;

    &:hover {
      border-color: transparent;
    }
  }

  &.size-small {
    font-size: 12px;
    line-height: 1.4;
  }

  &.size-medium {
    font-size: 14px;
    line-height: 1.4;
  }

  &.size-large {
    --rc-link-gap: 8px;

    font-size: 16px;
    line-height: 1.4;
  }

  > :slotted(*) {
    vertical-align: -0.125em;
  }

  .rc-link-label {
    &:not(:first-child) {
      margin-inline-start: var(--rc-link-gap);
    }

    &:not(:last-child) {
      margin-inline-end: var(--rc-link-gap);
    }
  }
}
</style>
