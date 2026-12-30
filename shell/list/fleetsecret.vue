<script lang="ts">
import { defineComponent } from 'vue';
import ListSecret from '@shell/list/secret.vue';
import { SECRET } from '@shell/config/types';
import { STORE } from '@shell/store/store-types';

export default defineComponent({
  name: 'ListFleetSecrets',

  components: { ListSecret },

  // ResourceList passes its own data as attributes, with this virtual type's schema (none) among them
  inheritAttrs: false,

  props: {
    resource: {
      type:     String,
      required: true,
    },

    useQueryParamsForSimpleFiltering: {
      type:    Boolean,
      default: false
    }
  },

  // ListSecret fetches its rows. Having a fetch tells ResourceList not to fetch this virtual type itself
  fetch() {},

  data() {
    return { SECRET };
  },

  computed: {
    schema() {
      return this.$store.getters[`${ STORE.MANAGEMENT }/schemaFor`](SECRET);
    },
  },
});
</script>

<template>
  <ListSecret
    v-if="schema"
    :resource="SECRET"
    :schema="schema"
    :use-query-params-for-simple-filtering="useQueryParamsForSimpleFiltering"
    hide-namespace
  />
</template>
