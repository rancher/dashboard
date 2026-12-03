<script setup lang="ts">
import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import ApiUi from '../components/ApiUi.vue';

const route = useRoute();
const router = useRouter();

// The api url is the page's `api` query param (the first, if it's repeated)
const url = computed(() => {
  const api = route.query.api;

  return (Array.isArray(api) ? api[0] : api) || '';
});

function show(apiUrl: string) {
  router.replace({ query: apiUrl ? { api: apiUrl } : {} });
}
</script>

<template>
  <ApiUi
    :url="url"
    @navigate="show"
    @replace="show"
    @open="show"
  />
</template>
