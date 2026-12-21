<script setup lang="ts">
import { computed, ref } from 'vue';
import { useStore } from 'vuex';
import { useRouter } from 'vue-router';
import { RcDrawer, RcDrawerHeader } from '@components/RcDrawer';
import { useI18n } from '@shell/composables/useI18n';
import { GLOBAL_PATH } from '../routing';
import { HISTORY_LIMIT } from '../composables/useApiTabs';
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
const history = ref<string[]>([props.url]);
const at = ref(0);
const current = computed(() => history.value[at.value]);
const title = ref<string>();

function navigate(url: string) {
  history.value = [...history.value.slice(0, at.value + 1), url].slice(-HISTORY_LIMIT);
  at.value = history.value.length - 1;
}

function replace(url: string) {
  history.value[at.value] = url;
}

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
        :can-go-back="at > 0"
        :can-go-forward="at < history.length - 1"
        :history="history"
        :at="at"
        panel
        @navigate="navigate"
        @replace="replace"
        @back="at--"
        @forward="at++"
        @go-to="(index) => at = index"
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
