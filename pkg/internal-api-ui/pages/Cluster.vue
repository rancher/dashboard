<script setup lang="ts">
import ApiUi from '../components/ApiUi.vue';
import { API_UI_CONTEXT } from '../components/contexts';
</script>

<template>
  <ApiUi :context="API_UI_CONTEXT.CLUSTER" />
</template>
