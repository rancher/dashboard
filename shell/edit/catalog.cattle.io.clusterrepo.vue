<script lang="ts">
import { useStore } from 'vuex';
import { useFormValidation } from '@shell/composables/useFormValidation';
import { useI18n } from '@shell/composables/useI18n';
import CreateEditView from '@shell/mixins/create-edit-view';
import AsyncButton from '@shell/components/AsyncButton.vue';
import Footer from '@shell/components/form/Footer.vue';
import { LabeledInput } from '@components/Form/LabeledInput';
import NameNsDescription from '@shell/components/form/NameNsDescription.vue';
import Labels from '@shell/components/form/Labels.vue';
import SelectOrCreateAuthSecret from '@shell/components/form/SelectOrCreateAuthSecret.vue';
import Banner from '@components/Banner/Banner.vue';
import { Checkbox } from '@components/Form/Checkbox';
import {
  MANAGEMENT, NAMESPACE, CLUSTER_REPO_TYPES, AUTH_TYPE,
  CLUSTER_REPO_APPCO_AUTH_GENERATE_NAME, CLUSTER_REPO_AUTH_GENERATE_NAME
} from '@shell/config/types';
import UnitInput from '@shell/components/form/UnitInput.vue';
import LabeledSelect from '@shell/components/form/LabeledSelect.vue';
import { getVersionData } from '@shell/config/version';
import { isSuseAppCollectionEnabled } from '@shell/utils/settings';
import { SECONDS_PER, secondsToLargestUnit } from '@shell/utils/duration';
import { RcItemCard } from '@components/RcItemCard';
import { _CREATE, _EDIT, TARGET, _VIEW } from '@shell/config/query-params.js';
import { RcIconType } from '@components/RcIcon/types';
import { requireAsset } from '@shell/utils/require-asset';
import formRulesGenerator from '@shell/utils/validators/formRules';

export default {
  name: 'CruCatalogRepo',

  emits: ['input'],

  components: {
    AsyncButton,
    Footer,
    LabeledInput,
    NameNsDescription,
    Labels,
    SelectOrCreateAuthSecret,
    Banner,
    Checkbox,
    UnitInput,
    LabeledSelect,
    RcItemCard,
  },

  mixins: [CreateEditView],

  setup() {
    const store = useStore();
    const { t } = useI18n(store);
    const { urlRepository, ociRegistry } = formRulesGenerator(t, {});
    const { getRules, isFormValid } = useFormValidation(
      t,
      [
        {
          path:           'metadata.name',
          rules:          ['required'],
          translationKey: 'nameNsDescription.name.label',
        },
        {
          path:           'gitRepo',
          rules:          ['required', 'gitRepoUrl'],
          translationKey: 'catalog.repo.gitRepo.label',
        },
        {
          path:           'helmUrl',
          rules:          ['required', 'httpUrl'],
          translationKey: 'catalog.repo.url.label',
        },
        {
          path:           'ociUrl',
          rules:          ['required', 'ociRepoUrl'],
          translationKey: 'catalog.repo.oci.urlLabel',
        },
      ],
      {
        gitRepoUrl: (val: string) => val ? urlRepository(val) : undefined,
        ociRepoUrl: (val: string) => val ? ociRegistry(val) : undefined,
      }
    );

    return { getRules, isFormValid };
  },

  data() {
    // Determine the cluster repo type based on existing values (for edit mode)
    let clusterRepoType = '';

    if (!!this.value.spec.gitRepo) {
      clusterRepoType = CLUSTER_REPO_TYPES.GIT_REPO;
    } else if (this.value.isOciType) {
      clusterRepoType = this.value?.isSuseAppCollectionFromUI ? CLUSTER_REPO_TYPES.SUSE_APP_COLLECTION : CLUSTER_REPO_TYPES.OCI_URL;
    } else {
      clusterRepoType = CLUSTER_REPO_TYPES.HELM_URL;
    }

    // Only an existing SUSE App Collection repo keeps its card whatever the ui-appco-enabled setting says, so that it
    // can still be edited. A clone of one starts as a plain OCI repository when the setting hides the card.
    const isExistingAppCoRepo = [_EDIT, _VIEW].includes(this.realMode) && clusterRepoType === CLUSTER_REPO_TYPES.SUSE_APP_COLLECTION;

    if (clusterRepoType === CLUSTER_REPO_TYPES.SUSE_APP_COLLECTION && !isExistingAppCoRepo && !isSuseAppCollectionEnabled(this.$store)) {
      clusterRepoType = CLUSTER_REPO_TYPES.OCI_URL;
    }

    const storedInterval = this.value.spec.refreshInterval;
    const refreshEnabled = storedInterval === undefined || storedInterval >= 0;

    let refreshDisplayValue: number | null = null;
    let refreshUnit: number = SECONDS_PER.h;

    if (storedInterval && storedInterval > 0) {
      const parsed = secondsToLargestUnit(storedInterval);

      refreshDisplayValue = parsed.value;
      refreshUnit = parsed.unit;
    }

    return {
      CLUSTER_REPO_TYPES,
      AUTH_TYPE,
      CLUSTER_REPO_APPCO_AUTH_GENERATE_NAME,
      CLUSTER_REPO_AUTH_GENERATE_NAME,
      clusterRepoType,
      ociMinWait:          this.value.spec.exponentialBackOffValues?.minWait,
      ociMaxWait:          this.value.spec.exponentialBackOffValues?.maxWait,
      ociMaxRetries:       this.value.spec.exponentialBackOffValues?.maxRetries,
      getVersionData,
      isView:              this.mode === _VIEW,
      isCreate:            this.mode === _CREATE,
      isExistingAppCoRepo,
      previousName:        '',
      previousDescription: '',
      refreshEnabled,
      refreshDisplayValue,
      refreshUnit,
    };
  },

  created() {
    // When creating a new repo with a target query parameter, initialize the form properly
    const targetFromQuery = this.mode === _CREATE ? this.$route.query[TARGET] : null;

    if (targetFromQuery && this.clusterRepoTargets.some(({ id }) => id === targetFromQuery)) {
      // Trigger onTargetChange to properly initialize form fields for the selected target
      this.onTargetChange(targetFromQuery);
    }
  },

  mounted() {
    const initialUrl = this.clusterRepoType === CLUSTER_REPO_TYPES.GIT_REPO ? this.value.spec.gitRepo : this.value.spec.url;

    if (this.mode !== _VIEW && initialUrl) {
      (this.$refs.urlInput as { touch?: () => void }).touch?.();
    }
  },

  computed: {
    clusterRepoTargets() {
      const targets = [
        {
          id:      CLUSTER_REPO_TYPES.HELM_URL,
          header:  { title: { key: 'catalog.repo.target.http.title' } },
          image:   { icon: 'helm' as RcIconType, alt: { key: 'catalog.repo.target.http.title' } },
          content: { key: 'catalog.repo.target.http.description' },
        },
        {
          id:      CLUSTER_REPO_TYPES.GIT_REPO,
          header:  { title: { key: 'catalog.repo.target.git.title' } },
          image:   { icon: 'git' as RcIconType, alt: { key: 'catalog.repo.target.git.title' } },
          content: { key: 'catalog.repo.target.git.description' },
        },
        {
          id:      CLUSTER_REPO_TYPES.OCI_URL,
          header:  { title: { key: 'catalog.repo.target.oci.title' } },
          image:   { src: requireAsset('@shell/assets/images/providers/oci-open-containers.svg'), alt: { text: '' } },
          content: { key: 'catalog.repo.target.oci.description' },
        },
      ];

      // Only show SUSE App Collection option for RancherPrime, when the ui-appco-enabled setting allows it
      if (getVersionData()?.RancherPrime === 'true' && (this.isExistingAppCoRepo || isSuseAppCollectionEnabled(this.$store))) {
        targets.push({
          id:      CLUSTER_REPO_TYPES.SUSE_APP_COLLECTION,
          header:  { title: { key: 'catalog.repo.target.suseAppCollection.title' } },
          image:   { src: requireAsset('@shell/assets/images/content/suse.svg'), alt: { text: '' } },
          content: { key: 'catalog.repo.target.suseAppCollection.description' },
        });
      }

      return targets;
    },

    inStore() {
      return this.$store.getters['currentProduct']?.inStore || MANAGEMENT;
    },
    unitOptions() {
      return [
        { label: this.t('unit.sec'), value: SECONDS_PER.s },
        { label: this.t('unit.min'), value: SECONDS_PER.m },
        { label: this.t('unit.hour', { count: 2 }), value: SECONDS_PER.h },
        { label: this.t('unit.day', { count: 2 }), value: SECONDS_PER.d },
      ];
    },
    refreshIntervalRules() {
      const { isPositive } = formRulesGenerator(this.$store.getters['i18n/t'], {});

      return [isPositive];
    },
    refreshIntervalPlaceholder() {
      const defaultHours = (this.clusterRepoType === CLUSTER_REPO_TYPES.OCI_URL || this.clusterRepoType === CLUSTER_REPO_TYPES.SUSE_APP_COLLECTION) ? 24 : 1;

      return this.t('catalog.repo.refreshInterval.placeholder', {
        value: defaultHours,
        unit:  this.t('unit.hour', { count: defaultHours }),
      });
    },
    secretNamespace() {
      const tryNames = ['cattle-system', 'default'];

      for ( const name of tryNames ) {
        if ( this.$store.getters[`${ this.inStore }/byId`](NAMESPACE, name) ) {
          return name;
        }
      }

      return this.$store.getters[`${ this.inStore }/all`](NAMESPACE)[0]?.id;
    }
  },

  watch: {
    clusterRepoTargets(targets: { id: string }[]) {
      // The ui-appco-enabled setting can hide the selected card while the form is open
      if (!targets.some(({ id }) => id === this.clusterRepoType)) {
        this.onTargetChange(CLUSTER_REPO_TYPES.HELM_URL);
      }
    },
  },

  methods: {
    onTargetChange(clusterRepoType) {
      // reset input fields when switching options
      const oldClusterRepoType = this.clusterRepoType;

      this.clusterRepoType = clusterRepoType;
      switch (clusterRepoType) {
      case CLUSTER_REPO_TYPES.GIT_REPO:
        this.resetOciValues();
        this.resetHelmValues();
        this.resetNameAndDescription(oldClusterRepoType, this.clusterRepoType);
        break;
      case CLUSTER_REPO_TYPES.OCI_URL:
        // set insecurePlainHttp to false as a secondary flag, alongside checking for 'oci://' in the URL, to determine OCI type later
        this.value.spec['insecurePlainHttp'] = false;
        this.resetGitRepoValues();
        this.resetHelmValues();
        this.resetNameAndDescription(oldClusterRepoType, this.clusterRepoType);
        break;
      case CLUSTER_REPO_TYPES.HELM_URL:
        this.resetOciValues();
        this.resetGitRepoValues();
        this.resetNameAndDescription(oldClusterRepoType, this.clusterRepoType);
        break;
      case CLUSTER_REPO_TYPES.SUSE_APP_COLLECTION:
        this.resetOciValues();
        this.resetGitRepoValues();
        this.resetHelmValues();
        this.value.spec['url'] = 'oci://dp.apps.rancher.io/charts';
        this.resetNameAndDescription(oldClusterRepoType, this.clusterRepoType);
        break;
      }
      this.resetClientSecret();
    },
    updateExponentialBackOffValues(key, newVal) {
      if (!Object.prototype.hasOwnProperty.call(this.value.spec, 'exponentialBackOffValues')) {
        this.value.spec['exponentialBackOffValues'] = {};
      }
      // when user removes the value we remove the key too, backend will set the default value
      if (newVal === '' || newVal === null) {
        delete this.value.spec.exponentialBackOffValues[key];

        return;
      }

      this.value.spec.exponentialBackOffValues[key] = Number(newVal);
    },
    syncRefreshIntervalToSpec() {
      if (!this.refreshEnabled) {
        this.value.spec.refreshInterval = -1;

        return;
      }

      if (this.refreshDisplayValue === null || this.refreshDisplayValue === 0) {
        delete this.value.spec.refreshInterval;

        return;
      }

      this.value.spec.refreshInterval = this.refreshDisplayValue * this.refreshUnit;
    },
    onRefreshEnabledChange(val: boolean) {
      this.refreshEnabled = val;
      this.syncRefreshIntervalToSpec();
    },
    onRefreshValueChange(val: string | null) {
      this.refreshDisplayValue = val === '' || val === null ? null : Number(val);
      this.syncRefreshIntervalToSpec();
    },
    onRefreshUnitChange(val: number) {
      this.refreshUnit = val;
      this.syncRefreshIntervalToSpec();
    },
    resetRefreshIntervalValues() {
      delete this.value.spec['refreshInterval'];
      this.refreshEnabled = true;
      this.refreshDisplayValue = null;
      this.refreshUnit = SECONDS_PER.h;
    },
    resetGitRepoValues() {
      delete this.value.spec['gitRepo'];
      delete this.value.spec['gitBranch'];
      this.resetRefreshIntervalValues();
    },
    resetOciValues() {
      delete this.value.spec['url'];
      delete this.value.spec['insecurePlainHttp'];
      delete this.value.spec['insecureSkipTLSVerify'];
      delete this.value.spec['caBundle'];
      delete this.value.spec['exponentialBackOffValues'];
      this.ociMinWait = undefined;
      this.ociMaxWait = undefined;
      this.ociMaxRetries = undefined;
      this.resetRefreshIntervalValues();
    },
    resetHelmValues() {
      delete this.value.spec['url'];
      this.resetRefreshIntervalValues();
    },
    resetClientSecret() {
      this.value.spec['clientSecret'] = null;
    },
    resetNameAndDescription(old, neu) {
      if (this.mode === _EDIT) {
        return;
      }

      if (!this.value?.metadata?.annotations) {
        this.value.metadata.annotations = {};
      }

      if (neu === CLUSTER_REPO_TYPES.SUSE_APP_COLLECTION) {
        this.previousName = this.value.metadata.name || '';
        this.previousDescription = this.value.metadata.annotations?.['field.cattle.io/description'] || '';
        this.value.metadata['name'] = CLUSTER_REPO_TYPES.SUSE_APP_COLLECTION;
        this.value.metadata.annotations['field.cattle.io/description'] = this.t('catalog.repo.target.suseAppCollection.description');
      } else if (old === CLUSTER_REPO_TYPES.SUSE_APP_COLLECTION) {
        this.value.metadata['name'] = this.previousName;
        this.value.metadata.annotations['field.cattle.io/description'] = this.previousDescription;
      }
    }
  },
};
</script>

<template>
  <form>
    <h2>{{ t('catalog.repo.target.label') }}</h2>
    <div class="row mb-20">
      <div class="col span-12 target-groups">
        <RcItemCard
          v-for="card in clusterRepoTargets"
          :id="card.id"
          :key="card.id"
          :header="card.header"
          :image="card.image"
          :content="card.content"
          :selected="clusterRepoType === card.id"
          :clickable="true"
          :disabled="isView"
          variant="small"
          @card-click="onTargetChange(card.id)"
        />
      </div>
    </div>

    <NameNsDescription
      :key="clusterRepoType"
      :value="value"
      :mode="mode"
      :namespaced="isNamespaced"
      :name-col-span="6"
      name-field-name="metadata.name"
      :rules="{ name: getRules('metadata.name'), namespace: [], description: [] }"
      @update:value="$emit('input', $event)"
    />

    <template v-if="clusterRepoType === CLUSTER_REPO_TYPES.OCI_URL">
      <Banner
        label-key="catalog.repo.oci.warning"
        color="warning"
      />
      <Banner
        :label="t('catalog.repo.oci.info', {}, true)"
        color="info"
      />
    </template>

    <div class="row mb-10">
      <template v-if="clusterRepoType === CLUSTER_REPO_TYPES.GIT_REPO">
        <div class="col span-6">
          <LabeledInput
            ref="urlInput"
            :key="CLUSTER_REPO_TYPES.GIT_REPO"
            v-model:value.trim="value.spec.gitRepo"
            name="gitRepo"
            :required="true"
            :rules="getRules('gitRepo')"
            :label="t('catalog.repo.gitRepo.label')"
            :placeholder="t('catalog.repo.gitRepo.placeholder', {}, true)"
            :mode="mode"
            data-testid="clusterrepo-git-repo-input"
          />
        </div>
        <div class="col span-3">
          <LabeledInput
            v-model:value.trim="value.spec.gitBranch"
            :sub-label="!value.spec.gitBranch ? t('catalog.repo.gitBranch.defaultMessage', {}, true) : undefined"
            :label="t('catalog.repo.gitBranch.label')"
            :placeholder="t('catalog.repo.gitBranch.placeholder', {}, true)"
            :mode="mode"
            data-testid="clusterrepo-git-branch-input"
          />
        </div>
      </template>

      <template v-else-if="clusterRepoType === CLUSTER_REPO_TYPES.OCI_URL">
        <div class="col span-6">
          <LabeledInput
            ref="urlInput"
            :key="CLUSTER_REPO_TYPES.OCI_URL"
            v-model:value.trim="value.spec.url"
            name="ociUrl"
            :required="true"
            :rules="getRules('ociUrl')"
            :label="t('catalog.repo.oci.urlLabel')"
            :placeholder="t('catalog.repo.oci.placeholder', {}, true)"
            :mode="mode"
            data-testid="clusterrepo-oci-url-input"
          />
        </div>
      </template>

      <template v-else-if="clusterRepoType === CLUSTER_REPO_TYPES.SUSE_APP_COLLECTION">
        <div class="col span-6">
          <LabeledInput
            ref="urlInput"
            :key="CLUSTER_REPO_TYPES.SUSE_APP_COLLECTION"
            v-model:value.trim="value.spec.url"
            name="ociUrl"
            :required="true"
            :rules="getRules('ociUrl')"
            :label="t('catalog.repo.oci.urlLabel')"
            :placeholder="t('catalog.repo.oci.placeholder', {}, true)"
            :mode="mode"
            data-testid="clusterrepo-oci-url-input"
            :disabled="true"
          />
        </div>
      </template>

      <div
        v-else
        class="col span-6"
      >
        <LabeledInput
          ref="urlInput"
          :key="CLUSTER_REPO_TYPES.HELM_URL"
          v-model:value.trim="value.spec.url"
          name="helmUrl"
          :required="true"
          :rules="getRules('helmUrl')"
          :label="t('catalog.repo.url.label')"
          :placeholder="t('catalog.repo.url.placeholder', {}, true)"
          :mode="mode"
          data-testid="clusterrepo-helm-url-input"
        />
      </div>
    </div>

    <div
      class="mt-20"
      data-testid="clusterrepo-refresh-interval"
    >
      <Checkbox
        :value="refreshEnabled"
        class="mb-10"
        :mode="mode"
        :label="t('catalog.repo.refreshInterval.enableLabel')"
        @update:value="onRefreshEnabledChange"
      />
      <div class="row mb-10">
        <div class="col span-6">
          <div class="refresh-interval-controls">
            <LabeledInput
              class="refresh-interval-value"
              :value="refreshDisplayValue"
              :label="t('catalog.repo.refreshInterval.label')"
              :rules="refreshIntervalRules"
              type="number"
              min="0"
              :disabled="!refreshEnabled || isView"
              :placeholder="refreshIntervalPlaceholder"
              data-testid="clusterrepo-refresh-interval-input"
              @update:value="onRefreshValueChange"
            />
            <LabeledSelect
              class="refresh-interval-unit"
              :value="refreshUnit"
              :label="t('catalog.repo.refreshInterval.unitLabel')"
              :mode="mode"
              :options="unitOptions"
              :disabled="!refreshEnabled || isView"
              :clearable="false"
              :searchable="false"
              @update:value="onRefreshUnitChange"
            />
          </div>
        </div>
      </div>
    </div>

    <SelectOrCreateAuthSecret
      v-model:value="value.spec.clientSecret"
      :mode="mode"
      data-testid="clusterrepo-auth-secret"
      :register-before-hook="registerBeforeHook"
      :namespace="secretNamespace"
      :limit-to-namespace="false"
      :in-store="inStore"
      :allow-ssh="clusterRepoType !== CLUSTER_REPO_TYPES.OCI_URL"
      :pre-select="clusterRepoType === CLUSTER_REPO_TYPES.SUSE_APP_COLLECTION ? { selected: AUTH_TYPE._BASIC } : null"
      :allow-none="clusterRepoType !== CLUSTER_REPO_TYPES.SUSE_APP_COLLECTION"
      :generate-name="clusterRepoType === CLUSTER_REPO_TYPES.SUSE_APP_COLLECTION ? CLUSTER_REPO_APPCO_AUTH_GENERATE_NAME : CLUSTER_REPO_AUTH_GENERATE_NAME"
      :cache-secrets="true"
      :fixed-http-basic-auth="clusterRepoType === CLUSTER_REPO_TYPES.SUSE_APP_COLLECTION"
      :filter-basic-auth="CLUSTER_REPO_APPCO_AUTH_GENERATE_NAME"
    />

    <div v-if="clusterRepoType === CLUSTER_REPO_TYPES.OCI_URL">
      <div class="row">
        <div class="col span-6">
          <LabeledInput
            v-model:value="value.spec.caBundle"
            class="mt-20"
            type="multiline"
            label="CA Cert Bundle"
            :mode="mode"
            data-testid="clusterrepo-oci-cabundle-input"
          />
          <Checkbox
            v-model:value="value.spec.insecureSkipTLSVerify"
            class="mt-10"
            :mode="mode"
            :label="t('catalog.repo.oci.skipTlsVerifications')"
            data-testid="clusterrepo-oci-skip-tls-checkbox"
          />
          <Checkbox
            v-model:value="value.spec.insecurePlainHttp"
            class="mt-10"
            :mode="mode"
            :label="t('catalog.repo.oci.insecurePlainHttp')"
            data-testid="clusterrepo-oci-insecure-plain-http"
          />
        </div>
      </div>
      <h4 class="mb-10 mt-20">
        {{ t('catalog.repo.oci.exponentialBackOff.label') }}
      </h4>
      <div class="row mb-40 mt-10">
        <div
          class="col span-4"
          data-testid="clusterrepo-oci-min-wait-input"
        >
          <UnitInput
            v-model:value.trim="ociMinWait"
            :label="t('catalog.repo.oci.exponentialBackOff.minWait.label')"
            :placeholder="t('catalog.repo.oci.exponentialBackOff.minWait.placeholder')"
            :mode="mode"
            min="1"
            :suffix="t('suffix.seconds', { count: ociMinWait })"
            @update:value="updateExponentialBackOffValues('minWait', $event)"
          />
        </div>
        <div
          class="col span-4"
          data-testid="clusterrepo-oci-max-wait-input"
        >
          <UnitInput
            v-model:value.trim="ociMaxWait"
            :label="t('catalog.repo.oci.exponentialBackOff.maxWait.label')"
            :placeholder="t('catalog.repo.oci.exponentialBackOff.maxWait.placeholder')"
            :mode="mode"
            min="1"
            :suffix="t('suffix.seconds', { count: ociMaxWait })"
            @update:value="updateExponentialBackOffValues('maxWait', $event)"
          />
        </div>
        <div class="col span-4">
          <LabeledInput
            v-model:value.trim="ociMaxRetries"
            :label="t('catalog.repo.oci.exponentialBackOff.maxRetries.label')"
            :placeholder="t('catalog.repo.oci.exponentialBackOff.maxRetries.placeholder')"
            :mode="mode"
            type="number"
            min="0"
            data-testid="clusterrepo-oci-max-retries-input"
            @update:value="updateExponentialBackOffValues('maxRetries', $event)"
          />
        </div>
      </div>
    </div>

    <Labels
      default-section-class="mt-20"
      :value="value"
      :mode="mode"
      :display-side-by-side="false"
    />

    <Footer
      data-testid="clusterrepo-footer"
      :mode="mode"
      :errors="errors"
      :disable-save="!isFormValid"
      @save="save"
      @done="done"
    >
      <template
        v-if="isCreate"
        #save
      >
        <AsyncButton
          :action-label="t('catalog.repo.add')"
          :disabled="!isFormValid"
          @click="save"
        />
      </template>
    </Footer>
  </form>
</template>

<style lang="scss" scoped>
.target-groups {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  grid-gap: var(--gap-md);
  width: 100%;
  height: max-content;
  overflow: hidden;
}

.refresh-interval-controls {
  display: flex;
  align-items: flex-end;
  gap: var(--gap-md);
}

.refresh-interval-value {
  flex: 2;
}

.refresh-interval-unit {
  flex: 1;
}

</style>
