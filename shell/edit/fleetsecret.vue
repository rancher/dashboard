<script>
/**
 * Lets Fleet > Secrets create and edit with the standard Secret form, as edit/projectsecret.vue does for Project Secrets
 */
import Secret from '@shell/edit/secret/index.vue';

export default {
  name:         'FleetSecretProxy',
  components:   { Secret },
  inheritAttrs: false,
};
</script>

<template>
  <Secret v-bind="$attrs" />
</template>
