<script>
import ResourceDetail from '@shell/components/ResourceDetail';
import { SECRET } from '@shell/config/types';
import { STORE } from '@shell/store/store-types';

export default {
  name:       'FleetSecretsPage',
  components: { ResourceDetail },
  data() {
    return { STORE: STORE.MANAGEMENT, SECRET };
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
