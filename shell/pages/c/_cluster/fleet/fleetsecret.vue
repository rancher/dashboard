<script>
import ResourceDetail from '@shell/components/ResourceDetail';
import { SECRET } from '@shell/config/types';
import { STORE } from '@shell/store/store-types';
import { showFleetWorkspace } from '@shell/utils/fleet-workspace';

export default {
  name:       'FleetSecretsPage',
  components: { ResourceDetail },
  data() {
    return { STORE: STORE.MANAGEMENT, SECRET };
  },

  created() {
    // As the App Bundle pages do: the header and the list behind the page show the secret's workspace
    showFleetWorkspace(this.$store, this.$route.params.namespace);
  }
};
</script>

<template>
  <ResourceDetail
    v-bind="$attrs"
    :resourceOverride="SECRET"
    :storeOverride="STORE"
  />
</template>
