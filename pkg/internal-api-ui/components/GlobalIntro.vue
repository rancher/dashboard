<script setup lang="ts">
import { useStore } from 'vuex';
import { RcButton } from '@components/RcButton';
import { useI18n } from '@shell/composables/useI18n';

const emit = defineEmits<{
  /** Go to an API root */
  navigate: [url: string],
  /** Open an API root in a new tab (ctrl, meta or shift click) */
  open: [url: string],
}>();

const { t } = useI18n(useStore());

const roots = [
  { key: 'norman', path: '/v3' },
  { key: 'steve', path: '/v1' },
];

function follow(path: string, event: MouseEvent) {
  if (event.metaKey || event.ctrlKey || event.shiftKey) {
    emit('open', path);
  } else {
    emit('navigate', path);
  }
}
</script>

<template>
  <div
    class="global-intro"
    data-testid="api-ui-global-intro"
  >
    <h1>{{ t('internalApiUi.intro.title', {}, true) }}</h1>
    <p>{{ t('internalApiUi.intro.description', {}, true) }}</p>
    <ul class="roots">
      <li
        v-for="root in roots"
        :key="root.key"
      >
        <RcButton
          variant="link"
          :data-testid="`api-ui-root-${ root.key }`"
          @click="(event: MouseEvent) => follow(root.path, event)"
        >
          {{ t(`internalApiUi.intro.${ root.key }.label`, {}, true) }} <code>{{ root.path }}</code>
        </RcButton>
        <p class="text-muted">
          {{ t(`internalApiUi.intro.${ root.key }.description`, {}, true) }}
        </p>
      </li>
    </ul>
  </div>
</template>

<style lang="scss" scoped>
.global-intro {
  max-width: 800px;

  .roots {
    list-style: none;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: var(--gap-md);

    li p {
      margin: 4px 0 0;
    }
  }
}
</style>
