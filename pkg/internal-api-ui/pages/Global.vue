<script setup lang="ts">
import ApiTabs from '../components/ApiTabs.vue';
</script>

<template>
  <!-- The layout's outlet rule takes the root's padding, so the tabs aren't the root -->
  <div>
    <ApiTabs />
  </div>
</template>
