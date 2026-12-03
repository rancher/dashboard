<script>
import BackLink from '@shell/components/BackLink';
import { MANAGEMENT, NORMAN, EXT } from '@shell/config/types';
import { SETTING } from '@shell/config/settings';
import Loading from '@shell/components/Loading';
import Principal from '@shell/components/auth/Principal';
import BackRoute from '@shell/mixins/back-link';
import { mapGetters } from 'vuex';

import { Banner } from '@components/Banner';
import ResourceTable from '@shell/components/ResourceTable';
import CopyToClipboardText from '@shell/components/CopyToClipboardText';
import TabTitle from '@shell/components/TabTitle';
import { RcSeparator } from '@components/RcSeparator';
import { RcHeading } from '@components/RcHeading';
import { apiPagePath, canViewInApi } from '@shell/utils/view-in-api';

// The APIs a client can be pointed at: norman, and steve for the local cluster
const API_ENDPOINTS = [
  { id: 'norman', path: '/v3' },
  { id: 'steve', path: '/v1' },
];

export default {
  components: {
    CopyToClipboardText, BackLink, Banner, Loading, ResourceTable, Principal, TabTitle, RcSeparator, RcHeading
  },
  mixins: [BackRoute],
  async fetch() {
    this.canChangePassword = await this.calcCanChangePassword();

    if (this.apiKeySchema) {
      this.rows = await this.$store.dispatch('rancher/findAll', { type: NORMAN.TOKEN });
    }

    // Get all settings - the API host setting may not be set, so this avoids a 404 request if we look for the specific setting
    const allSettings = await this.$store.dispatch('management/findAll', { type: MANAGEMENT.SETTING });
    const apiHostSetting = allSettings.find((i) => i.id === SETTING.API_HOST);
    const serverUrlSetting = allSettings.find((i) => i.id === SETTING.SERVER_URL);

    this.apiHostSetting = apiHostSetting?.value;
    this.serverUrlSetting = serverUrlSetting?.value;

    const selfUser = await this.$store.dispatch('auth/getSelfUser');

    if (selfUser?.canGetUser && selfUser.status?.userID) {
      // Fetch the user info for ChangePassword (ChangePasswordDialog needs the user info for the user whose password is being changed)
      this.user = await this.$store.dispatch('management/find', {
        type: MANAGEMENT.USER,
        id:   selfUser.status?.userID
      });
    } else {
      throw new Error(this.t('changePassword.errors.cannotFetchSelf'));
    }
  },
  data() {
    return {
      apiHostSetting:    null,
      serverUrlSetting:  null,
      rows:              null,
      canChangePassword: false,
      user:              null
    };
  },
  computed: {
    ...mapGetters({ t: 'i18n/t' }),

    apiKeyheaders() {
      return this.apiKeySchema ? this.$store.getters['type-map/headersFor'](this.apiKeySchema) : [];
    },

    // Port of Ember code for API Url - see: https://github.com/rancher/ui/blob/8e07c492673171731f3b26af14c978bc103d1828/lib/shared/addon/endpoint/service.js#L58
    apiUrlBase() {
      let setting = this.apiHostSetting;

      if (setting && setting.indexOf('http') !== 0) {
        setting = `http://${ setting }`;
      }

      // Use Server Setting URL if the api host setting is not set
      let url = setting || this.serverUrlSetting;

      // If the URL is relative, add on the current base URL from the browser
      if ( url.indexOf('http') !== 0 ) {
        url = `${ window.location.origin }/${ url.replace(/^\/+/, '') }`;
      }

      // URL must end in a single slash
      url = `${ url.replace(/\/+$/, '') }/`;

      return url;
    },

    // The endpoints are shown with the API pages, to those who can see them
    showApiEndpoints() {
      return canViewInApi(this.$store.getters);
    },

    // Each API's url, and its page on the dashboard's own API pages
    apiEndpoints() {
      return API_ENDPOINTS.map(({ id, path }) => ({
        id,
        url:  `${ this.apiUrlBase }${ path.replace(/^\/+/, '') }`,
        page: apiPagePath(path, false),
      }));
    },

    apiKeySchema() {
      try {
        return this.$store.getters[`rancher/schemaFor`](NORMAN.TOKEN);
      } catch (e) {}

      return null;
    },

    principal() {
      const principalId = this.$store.getters['auth/principalId'];
      const principal = this.$store.getters['rancher/byId'](NORMAN.PRINCIPAL, principalId);

      if (!principal) {
        console.error('Failed to find principal with id: ', principalId); // eslint-disable-line no-console
      }

      return principal || {};
    },

    apiKeys() {
      // Filter out tokens that are not API Keys and are not expired UI Sessions
      const isApiKey = (key) => {
        const labels = key.labels;
        const expired = key.expired;
        const current = key.current;

        return ( !expired || !labels || !labels['ui-session'] ) && !current;
      };

      return !this.rows ? [] : this.rows.filter(isApiKey);
    }
  },

  methods: {
    addKey() {
      this.$router.push({ name: 'account-create-key' });
    },
    async calcCanChangePassword() {
      if (!this.$store.getters['auth/enabled']) {
        return false;
      }

      if (this.principal.provider === 'local') {
        return !!this.principal.loginName;
      }

      const passwordChangeRequest = await this.$store.dispatch('management/create', { type: EXT.PASSWORD_CHANGE_REQUESTS });

      return !!passwordChangeRequest?.canChangePassword;
    },
    showChangePasswordDialog() {
      this.$store.dispatch('management/promptModal', {
        component:      'ChangePasswordDialog',
        componentProps: { user: this.user },
        testId:         'change-password__modal',
        customClass:    'change-password-modal',
        modalWidth:     '500',
        height:         '465'
      });
    }
  }
};
</script>

<template>
  <Loading v-if="$fetchState.pending" />
  <div v-else>
    <BackLink :link="backLink" />
    <h1>
      <TabTitle breadcrumb="vendor-only">
        {{ t('accountAndKeys.title') }}
      </TabTitle>
    </h1>

    <RcHeading
      v-t="'accountAndKeys.account.title'"
      :size="2"
    />
    <div class="account">
      <Principal
        :value="principal.id"
        :use-muted="false"
        :show-labels="true"
      />
      <div>
        <button
          v-if="canChangePassword"
          role="button"
          :aria-label="t('accountAndKeys.account.change')"
          type="button"
          class="btn role-primary"
          data-testid="account_change_password"
          @click="showChangePasswordDialog"
        >
          {{ t("accountAndKeys.account.change") }}
        </button>
      </div>
    </div>

    <RcSeparator />
    <div class="keys-header">
      <div>
        <RcHeading
          v-t="'accountAndKeys.apiKeys.title'"
          :size="2"
        />
        <div
          v-if="showApiEndpoints"
          class="api-endpoints"
          data-testid="account-api-endpoints"
        >
          <span class="text-label">{{ t("accountAndKeys.apiKeys.endpoints.title") }}</span>
          <div class="endpoints">
            <template
              v-for="endpoint in apiEndpoints"
              :key="endpoint.id"
            >
              <span
                v-clean-tooltip="t(`accountAndKeys.apiKeys.endpoints.${ endpoint.id }.description`)"
                class="endpoint-label"
              >{{ t(`accountAndKeys.apiKeys.endpoints.${ endpoint.id }.label`) }}</span>
              <CopyToClipboardText
                :aria-label="t(`accountAndKeys.apiKeys.endpoints.${ endpoint.id }.copy`)"
                :text="endpoint.url"
                :data-testid="`account-api-endpoint-${ endpoint.id }`"
              />
              <router-link
                :to="endpoint.page"
                class="endpoint-page"
                :data-testid="`account-api-endpoint-${ endpoint.id }-page`"
              >
                <i
                  class="icon icon-code"
                  aria-hidden="true"
                />
                {{ t("accountAndKeys.apiKeys.browseInApi") }}
              </router-link>
            </template>
          </div>
        </div>
      </div>
      <button
        v-if="apiKeySchema"
        role="button"
        :aria-label="t('accountAndKeys.apiKeys.add.label')"
        class="btn role-primary add mb-20"
        data-testid="account_create_api_keys"
        @click="addKey"
      >
        {{ t('accountAndKeys.apiKeys.add.label') }}
      </button>
    </div>
    <div
      v-if="apiKeySchema"
      class="keys"
    >
      <ResourceTable
        :schema="apiKeySchema"
        :rows="apiKeys"
        :headers="apiKeyheaders"
        key-field="id"
        data-testid="api_keys_list"
        :search="true"
        :row-actions="true"
        :table-actions="true"
      />
    </div>
    <div v-else>
      <Banner
        color="warning"
        :label="t('accountAndKeys.apiKeys.notAllowed')"
      />
    </div>
  </div>
</template>

<style lang='scss' scoped>
  hr {
    margin: 20px 0;
  }

  .account {
    display: flex;
    justify-content: space-between
  }

  .keys-header {
    display: flex;
    align-items: flex-start;
    div {
      flex: 1;
    }
  }

  .keys {
    display: flex;
    flex-direction: column;
    .add {
      align-self: flex-end;
    }
  }

  .api-endpoints {
    // The heading's own 10px is the gap above
    margin-bottom: 10px;

    .endpoints {
      display: grid;
      grid-template-columns: max-content max-content max-content;
      align-items: center;
      column-gap: 16px;
      row-gap: 4px;
      margin-top: 4px;
    }

    .endpoint-label {
      font-weight: 600;
    }

    .endpoint-page {
      display: flex;
      align-items: center;
      gap: 4px;
    }
  }
</style>
