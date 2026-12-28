<script setup lang="ts">
import { useStore } from 'vuex';
import { useI18n } from '@shell/composables/useI18n';
import { RcButton } from '@components/RcButton';
import Masthead from '@shell/components/ResourceList/Masthead.vue';
import { RcIcon } from '@components/RcIcon';

const store = useStore();
const { t } = useI18n(store);

const props = defineProps({
  subtitle: {
    type:    Boolean,
    default: false,
  },
  secretLabel: {
    type:    String,
    default: '',
  },
  showSecretInfo: {
    type:    Boolean,
    default: false,
  },
  /**
   * The workspace the access token and the App Bundle belong to, shown next to the access token
   */
  workspace: {
    type:    String,
    default: '',
  },
});
const emit = defineEmits(['edit-credentials']);

const SUSE_ACCESS_TOKENS_URL = 'https://docs.apps.rancher.io/get-started/authentication#create-an-access-token';
</script>

<template>
  <div class="appco-page-header">
    <Masthead
      resource="workload"
      :type-display="t('fleet.appCo.credentials.title')"
      :is-creatable="false"
      :show-favorite="false"
      component-testid="workload-dashboard"
    >
      <template
        v-if="props.subtitle"
        #subHeader
      >
        <p class="mmt-1 text-deemphasized">
          {{ t('fleet.appCo.credentials.infoText') }}<br>
          {{ t('generic.learnMoreAbout') }}
          <a
            :href="SUSE_ACCESS_TOKENS_URL"
            target="_blank"
            rel="noopener noreferrer"
          >
            {{ t('fleet.appCo.credentials.accessTokensLink') }}
            <RcIcon
              type="external-link"
              aria-hidden="true"
            />
          </a>
        </p>
      </template>
      <template #createButton>
        <div class="align-end">
          <div
            v-if="props.showSecretInfo && (props.secretLabel || props.workspace)"
            class="secret-info"
          >
            <div
              v-if="props.workspace"
              class="secret-text"
              data-testid="appco-header-workspace"
            >
              <span class="secret-label">{{ t('nameNsDescription.workspace.label') }}</span>
              <span class="secret-value">{{ props.workspace }}</span>
            </div>
            <div
              v-if="props.secretLabel"
              class="secret-text"
            >
              <span class="secret-label">{{ t('fleet.appCo.credentials.accessTokenLabel') }}</span>
              <span class="secret-value">{{ props.secretLabel }}</span>
            </div>
            <RcButton
              class="edit-btn"
              variant="secondary"
              size="medium"
              :aria-label="t('fleet.appCo.credentials.editCredentials')"
              data-testid="appco-header-edit-credentials"
              @click="emit('edit-credentials')"
            >
              <RcIcon type="edit" />
            </RcButton>
          </div>
        </div>
      </template>
    </Masthead>
  </div>
</template>

<style lang="scss" scoped>
.secret-info {
  display: grid;
  grid-auto-flow: column;
  gap: var(--gap-md);
  align-items: center;

  .secret-text {
    display: flex;
    flex-direction: column;
    gap: 2px;
    text-align: right;
  }

  .secret-label {
    color: var(--input-label);
    font-size: 14px;
  }

  .secret-value {
    font-size: 14px;
    line-height: 22px;
  }
}

.edit-btn {
  width: 40px;
}

.align-end {
  display: flex;
  justify-content: flex-end;
}
</style>
