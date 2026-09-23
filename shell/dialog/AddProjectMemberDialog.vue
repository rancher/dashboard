<script>
import { Card } from '@components/Card';
import ProjectMemberEditor from '@shell/components/form/ProjectMemberEditor';
import AsyncButton from '@shell/components/AsyncButton';
import Banner from '@components/Banner/Banner.vue';
import { NORMAN } from '@shell/config/types';
import { RcHeading } from '@components/RcHeading';
import { RcButton } from '@components/RcButton';

export default {
  emits: ['close'],

  components: {
    Card,
    ProjectMemberEditor,
    AsyncButton,
    Banner,
    RcHeading,
    RcButton
  },

  props: {
    resources: {
      type:     Array,
      required: true
    },

    onAdd: {
      type:    Function,
      default: () => {}
    },

    projectId: {
      type:    String,
      default: null
    },

    saveInModal: {
      type:    Boolean,
      default: false
    }
  },

  data() {
    return {
      member: {
        permissionGroup: 'member',
        custom:          {},
        principalId:     '',
        roleTemplateIds: ['project-member']
      },
      error: null
    };
  },

  computed: {
    principal() {
      const principalId = encodeURIComponent(this.member.principalId);

      return this.$store.dispatch('rancher/find', {
        type: NORMAN.PRINCIPAL,
        id:   this.member.principalId,
        opt:  { url: `/v3/principals/${ principalId }` }
      }, { root: true });
    },

    canSubmit() {
      return Boolean(this.member.principalId && this.member.roleTemplateIds?.length);
    },
  },

  methods: {
    async principalProperty() {
      const principal = await this.principal;

      return principal?.principalType === 'group' ? 'groupPrincipalId' : 'userPrincipalId';
    },

    close() {
      this.$emit('close');
    },

    async apply() {
      this.onAdd(await this.createBindings());
      this.close();
    },

    async createBindings() {
      const principalProperty = await this.principalProperty();
      const promises = this.member.roleTemplateIds.map((roleTemplateId) => this.$store.dispatch(`rancher/create`, {
        type:                NORMAN.PROJECT_ROLE_TEMPLATE_BINDING,
        roleTemplateId,
        [principalProperty]: this.member.principalId,
        projectId:           this.projectId,
      }));

      return Promise.all(promises);
    },

    saveBindings(btnCB) {
      this.error = null;
      this.createBindings()
        .then((bindings) => {
          return Promise.all(bindings.map((b) => b.save()));
        })
        .then(() => {
          btnCB(true);
          setTimeout(this.close, 500);
        })
        .catch((err) => {
          this.error = err;
          btnCB(false);
        });
    }
  }
};
</script>

<template>
  <Card
    class="prompt-rotate"
    :show-highlight-border="false"
    :sticky="true"
  >
    <template #title>
      <RcHeading
        v-clean-html="t('addProjectMemberDialog.title')"
        :size="4"
        class="text-default-text"
      />
    </template>

    <template #body>
      <div class="pl-10 pr-10">
        <Banner
          v-if="error"
          color="error"
        >
          {{ error }}
        </Banner>
        <ProjectMemberEditor
          v-model:value="member"
          :use-two-columns-for-custom="true"
        />
      </div>
    </template>

    <template #actions>
      <div class="buttons">
        <rc-button
          variant="secondary"
          size="large"
          class="mr-10"
          @click="close"
        >
          {{ t('generic.cancel') }}
        </rc-button>

        <AsyncButton
          v-if="saveInModal"
          mode="create"
          :disabled="!canSubmit"
          @click="cb=>saveBindings(cb)"
        />

        <rc-button
          v-else
          variant="primary"
          size="large"
          :disabled="!canSubmit"
          @click="apply"
        >
          {{ t('generic.add') }}
        </rc-button>
      </div>
    </template>
  </Card>
</template>
<style lang='scss' scoped>
  .prompt-rotate {
    margin: 0;
  }
  .buttons {
    display: flex;
    justify-content: flex-end;
    width: 100%;
  }
</style>

<style lang="scss">
  .card-container {
    border: 1px solid var(--border);
    box-shadow: none;
  }
</style>
