<script setup lang="ts">
import { ref } from 'vue';
import { useStore } from 'vuex';
import { useRouter } from 'vue-router';
import { RcDrawer, RcDrawerHeader } from '@components/RcDrawer';
import { useI18n } from '@shell/composables/useI18n';
import { GLOBAL_PATH } from '../routing';
import { ApiHistory, useApiHistory } from '../composables/useApiHistory';
import ApiUi from './ApiUi.vue';

const props = defineProps<{
  /** The resource's api url */
  url: string,
}>();

const emit = defineEmits<{
  close: [],
}>();

const { t } = useI18n(useStore());
const router = useRouter();

// Where the panel has been, as a tab's history but not kept: it starts again from the resource each time it opens
const history = ref<ApiHistory>({ history: [props.url], at: 0 });
const {
  url: current, navigate, replace, canGoBack, canGoForward, back, forward, goTo
} = useApiHistory(history);
const title = ref<string>();

// Ctrl+Enter: the API page, in a new browser tab
function open(url: string) {
  window.open(router.resolve({ path: GLOBAL_PATH, query: { api: url } }).href, '_blank');
}
</script>

<template>
  <RcDrawer @close="emit('close')">
    <template #header>
      <RcDrawerHeader :title="title || t('internalApiUi.resourceAction', {}, true)" />
    </template>
    <div class="api-slide-in">
      <ApiUi
        :url="current"
        :can-go-back="canGoBack"
        :can-go-forward="canGoForward"
        :history="history.history"
        :at="history.at"
        panel
        @navigate="navigate"
        @replace="replace"
        @back="back"
        @forward="forward"
        @go-to="goTo"
        @open="open"
        @title="(neu) => title = neu"
        @done="emit('close')"
      />
    </div>
  </RcDrawer>
</template>

<style lang="scss" scoped>
.api-slide-in {
  display: flex;
  flex-direction: column;
  height: 100%;
}
</style>
