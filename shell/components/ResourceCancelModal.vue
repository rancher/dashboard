<script>
import AppModal from '@shell/components/AppModal.vue';
import { RcButton } from '@components/RcButton';

export default {
  emits: ['cancel-cancel', 'confirm-cancel'],

  components: { AppModal, RcButton },

  props: {
    isCancelModal: {
      type:    Boolean,
      default: false
    },
    isForm: {
      type:    Boolean,
      default: false
    },
  },

  data() {
    return { showModal: false };
  },

  watch: {},

  methods: {
    show() {
      this.showModal = true;
    },

    /**
     * Close the modal, no op
     */
    cancelCancel() {
      this.showModal = false;

      this.$emit('cancel-cancel');
    },

    /**
     * Close the modal, cancel has been confirmed
     */
    confirmCancel() {
      this.showModal = false;

      this.$emit('confirm-cancel', this.isCancelModal);
    },
  }
};
</script>

<template>
  <app-modal
    v-if="showModal"
    customClass="confirm-modal"
    name="cancel-modal"
    :width="440"
    height="auto"
    :trigger-focus-trap="true"
    @close="cancelCancel"
  >
    <template #default>
      <div class="header">
        <h4
          class="text-default-text"
          data-modal-title
        >
          <t
            v-if="isCancelModal"
            k="generic.cancel"
          />
          <span v-else>{{ t("cruResource.backToForm") }}</span>
        </h4>
      </div>
      <div class="body">
        <p v-if="isCancelModal">
          <t k="cruResource.cancelBody" />
        </p>
        <p v-else>
          <t k="cruResource.backBody" />
        </p>
      </div>
      <div class="footer">
        <RcButton
          variant="outline"
          size="large"
          @click="cancelCancel"
        >
          {{ isForm ? t("cruResource.reviewForm") : t("cruResource.reviewYaml") }}
        </RcButton>
        <RcButton
          variant="solid"
          size="large"
          @click="confirmCancel"
        >
          <span v-if="isCancelModal">{{ t("cruResource.confirmCancel") }}</span>
          <span v-else>{{ t("cruResource.confirmBack") }}</span>
        </RcButton>
      </div>
    </template>
  </app-modal>
</template>

<style lang='scss' scoped>
 .confirm-modal {
  .btn {
    margin: 0 10px;
  }

  .body {
    min-height: 75px;
    padding: 10px 0 0 15px;
    p {
      margin-top: 10px;
    }
  }
  .header {
    background-color: var(--error);
    padding: 15px 0 0 15px;
    height: 50px;

    h4 {
      color: white;
    }
  }
  .footer {
    border-top: 1px solid var(--border);
    text-align: center;
    padding: 10px 0 0 15px;
    height: 60px;
  }
}
</style>
