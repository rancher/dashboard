<script>
import { mapGetters } from 'vuex';
import { AUTH_TYPE, NORMAN, SECRET } from '@shell/config/types';
import { clone, set } from '@shell/utils/object';
import CreateEditView from '@shell/mixins/create-edit-view';
import CruResource from '@shell/components/CruResource';
import Loading from '@shell/components/Loading';
import { base64Decode, base64Encode } from '@shell/utils/crypto';
import { _CREATE, _EDIT, _VIEW } from '@shell/config/query-params';
import { CATALOG, FLEET as FLEET_LABELS } from '@shell/config/labels-annotations';
import { SECRET_TYPES, GITHUB_APP_SECRET_KEYS } from '@shell/config/secret';
import FormValidation from '@shell/mixins/form-validation';
import { toSeconds } from '@shell/utils/duration';
import { getFleetPolicyDefaults } from '@shell/utils/fleet-policy';
import {
  existsInNamespace, fleetWorkspaceOptions, retargetToWorkspaceFromStore, sameReference, showFleetWorkspace
} from '@shell/utils/fleet-workspace';
import FleetUtils from '@shell/utils/fleet';
import { HARVESTER_CONTAINER } from '@shell/store/features';
import Tab from '@shell/components/Tabbed/Tab.vue';
import Tabbed from '@shell/components/Tabbed/index.vue';
import GitRepoMetadataTab from '@shell/components/fleet/GitRepoMetadataTab.vue';
import GitRepoRepositoryTab from '@shell/components/fleet/GitRepoRepositoryTab.vue';
import GitRepoTargetTab from '@shell/components/fleet/GitRepoTargetTab.vue';
import GitRepoAdvancedTab from '@shell/components/fleet/GitRepoAdvancedTab.vue';
import NameNsDescription from '@shell/components/form/NameNsDescription';

const MINIMUM_POLLING_INTERVAL = 15;
const DEFAULT_POLLING_INTERVAL = 60;

const _VERIFY = 'verify';
const _SKIP = 'skip';
const _SPECIFY = 'specify';

const SECRET_KEYS = ['clientSecretName', 'helmSecretName', 'ociRegistrySecret'];

export default {
  name: 'CruGitRepo',

  inheritAttrs: false,

  emits: ['input'],

  components: {
    CruResource,
    Loading,
    Tabbed,
    Tab,
    GitRepoMetadataTab,
    GitRepoRepositoryTab,
    GitRepoTargetTab,
    GitRepoAdvancedTab,
    NameNsDescription,
  },

  mixins: [CreateEditView, FormValidation],

  async fetch() {
    this.currentUser = await this.value.getCurrentUser();
    await this.applyPolicyDefaults();
  },

  data() {
    let tlsMode = _VERIFY;
    let caBundle = null;

    if ( this.value.spec.insecureSkipTLSVerify ) {
      tlsMode = _SKIP;
    } else if ( this.value.spec.caBundle ) {
      try {
        caBundle = base64Decode(this.value.spec.caBundle);
        tlsMode = _SPECIFY;
      } catch (e) {
        // Hmm...
      }
    }

    const correctDriftEnabled = this.value.spec?.correctDrift?.enabled || false;

    let pollingInterval = toSeconds(this.value.spec.pollingInterval) || this.value.spec.pollingInterval;

    if (!pollingInterval) {
      if (this.realMode === _CREATE) {
        pollingInterval = DEFAULT_POLLING_INTERVAL;
        this.value.spec.pollingInterval = this.durationSeconds(pollingInterval);
      } else if (this.realMode === _EDIT || this.realMode === _VIEW) {
        pollingInterval = MINIMUM_POLLING_INTERVAL;
      }
    }

    const ref = ( this.value.spec?.revision ? 'revision' : 'branch' );
    const refValue = this.value.spec?.[ref] || '';

    return {
      currentUser:             {},
      tempCachedValues:        {},
      username:                null,
      password:                null,
      publicKey:               null,
      privateKey:              null,
      caBundle,
      tlsMode,
      correctDriftEnabled,
      pollingInterval,
      ref,
      refValue,
      displayHelmRepoUrlRegex: false,
      targetsCreated:          '',
      fvFormRuleSets:          [
        {
          step:           'stepMetadata',
          path:           'metadata.name',
          rules:          ['subDomain'],
          translationKey: 'nameNsDescription.name.label'
        },
        {
          step:  'stepRepo',
          path:  'spec.repo',
          rules: ['urlRepository'],
        },
      ],
      touched:             null,
      // What the workspace's Policy filled in, so moving workspace swaps it for the new one's
      policyDefaults:      {},
      workspaceNotice:     '',
      workspaceChange:     null,
      // The references as they were before the first workspace change, and as the last change left them
      workspaceReferences: null,
    };
  },

  computed: {
    ...mapGetters(['workspace']),

    _SPECIFY() {
      return _SPECIFY;
    },

    workspaceOptions() {
      return fleetWorkspaceOptions(this.$store.state?.allWorkspaces, this.$store.state?.allNamespaces).map((opt) => opt.value);
    },

    isGithubDotComRepository() {
      // It needs to be specifically https://github.com, if different it could have something like https://company-intranet.github.com/ or https://company.com/github.com/
      return this.value.spec.repo?.toLowerCase().includes('https://github.com');
    },

    gitAuthTypes() {
      const repo = (this.value.spec.repo || '').trim().toLowerCase();

      if (FleetUtils.HTTP_REGEX.test(repo)) {
        return [AUTH_TYPE._BASIC, AUTH_TYPE._GITHUB_APP];
      }

      if (/^ssh:\/\//.test(repo) || /^([^\s/@]+@)?[^\s/:@]+:(?!\/\/)/.test(repo)) {
        return [AUTH_TYPE._SSH];
      }

      return null;
    },

    isBasicAuthSelected() {
      return this.tempCachedValues.clientSecretName?.selected === AUTH_TYPE._BASIC;
    },

    steps() {
      return [
        {
          name:           'stepMetadata',
          title:          this.t('fleet.gitRepo.add.steps.metadata.title'),
          label:          this.t('fleet.gitRepo.add.steps.metadata.label'),
          subtext:        this.t('fleet.gitRepo.add.steps.metadata.subtext'),
          descriptionKey: 'fleet.gitRepo.add.steps.metadata.description',
          ready:          this.isView || (!!this.value.metadata.name && !!this.value.metadata.namespace && this.stepPathErrors('stepMetadata').length === 0),
          weight:         1
        },
        {
          name:           'stepRepo',
          title:          this.t('fleet.gitRepo.add.steps.repo.title'),
          label:          this.t('fleet.gitRepo.add.steps.repo.label'),
          subtext:        this.t('fleet.gitRepo.add.steps.repo.subtext'),
          descriptionKey: 'fleet.gitRepo.add.steps.repo.description',
          ready:          this.isView || (!!this.refValue && !!this.fvFormIsValid),
          weight:         1
        },
        {
          name:           'stepTarget',
          title:          this.t('fleet.gitRepo.add.steps.targetInfo.title'),
          label:          this.t('fleet.gitRepo.add.steps.targetInfo.label'),
          subtext:        this.t('fleet.gitRepo.add.steps.targetInfo.subtext'),
          descriptionKey: 'fleet.gitRepo.steps.add.targetInfo.description',
          ready:          this.isView || !!this.fvFormIsValid,
          weight:         1
        },
        {
          name:           'stepAdvanced',
          title:          this.t('fleet.gitRepo.add.steps.advanced.title'),
          label:          this.t('fleet.gitRepo.add.steps.advanced.label'),
          subtext:        this.t('fleet.gitRepo.add.steps.advanced.subtext'),
          descriptionKey: 'fleet.gitRepo.add.steps.advanced.description',
          ready:          !!this.fvFormIsValid,
          weight:         1,
        },
      ];
    },

    isTls() {
      return !(this.value?.spec?.repo || '').startsWith('http://');
    },

    tlsOptions() {
      return [
        { label: this.t('fleet.gitRepo.tls.verify'), value: _VERIFY },
        { label: this.t('fleet.gitRepo.tls.specify'), value: _SPECIFY },
        { label: this.t('fleet.gitRepo.tls.skip'), value: _SKIP },
      ];
    },

    showPollingIntervalWarning() {
      return !this.isView && this.value.isPollingEnabled && this.pollingInterval < MINIMUM_POLLING_INTERVAL;
    },
  },

  watch: {
    tlsMode: {
      handler:   'updateTls',
      immediate: true
    },
    caBundle: {
      handler:   'updateTls',
      immediate: true
    },
    workspace(neu, old) {
      const namespace = this.value.metadata.namespace;

      // Follow the header only until the user picks a workspace in the form
      if ( this.isCreate && (namespace === old || !this.workspaceOptions.includes(namespace)) ) {
        set(this.value, 'metadata.namespace', neu);
      }
    },

    'value.metadata.namespace'(neu, old) {
      if ( this.isCreate && neu && old && neu !== old ) {
        this.workspaceChange = this.moveToWorkspace(neu);
      }
    },
  },

  created() {
    this.registerBeforeHook(this.cleanTLS, 'cleanTLS');
    this.registerBeforeHook(this.doCreateSecrets, `registerAuthSecrets${ new Date().getTime() }`, 99);
    this.registerBeforeHook(this.updateBeforeSave);

    if (this.realMode === _EDIT || this.realMode === _VIEW) {
      showFleetWorkspace(this.$store, this.value.namespace);
    }

    if (this.isCreate) {
      this.registerAfterHook(() => showFleetWorkspace(this.$store, this.value.metadata.namespace), 'showSavedWorkspace');
    }
  },

  methods: {
    /**
     * A Policy in the workspace can name the credential a GitRepo falls back to, which Fleet
     * applies on save whether or not the form shows it. Filling it in leaves the user looking at
     * what will be used, and free to pick something else.
     */
    async applyPolicyDefaults() {
      if (this.mode !== _CREATE || this.value.spec.clientSecretName) {
        return;
      }

      const { clientSecretName } = await getFleetPolicyDefaults(this.$store, this.value.metadata?.namespace);

      if (clientSecretName) {
        set(this.value.spec, 'clientSecretName', clientSecretName);
        this.policyDefaults = { clientSecretName };
      }
    },

    /**
     * References are resolved in the resource's own workspace: drop the ones the new workspace
     * does not have rather than let the save fail. One the user has not changed since is worked
     * out again from what it was before the first change, so going back to a workspace brings
     * back what was dropped on the way.
     */
    async moveToWorkspace(workspace) {
      const spec = this.value.spec;

      if (!this.workspaceReferences) {
        const original = { targets: clone(spec.targets), helmRepoURLRegex: spec.helmRepoURLRegex };

        SECRET_KEYS.forEach((key) => {
          original[key] = spec[key] === this.policyDefaults[key] ? undefined : spec[key];
        });
        this.workspaceReferences = { original, last: clone(original) };
      }

      const { original, last } = this.workspaceReferences;
      const removed = [];

      const { targets, removedClusters, removedClusterGroups } = await retargetToWorkspaceFromStore(this.$store, this.referenceBase('targets', spec.targets), workspace);

      spec.targets = targets;
      last.targets = clone(targets);
      removedClusters.forEach((name) => removed.push(this.t('fleet.workspaces.moved.cluster', { name })));
      removedClusterGroups.forEach((name) => removed.push(this.t('fleet.workspaces.moved.clusterGroup', { name })));

      if (this.targetsCreated) {
        this.targetsCreated = FleetUtils.Application.getTargetMode(targets || [], workspace, this.$store.getters['features/get'](HARVESTER_CONTAINER));
      }

      for (const key of SECRET_KEYS) {
        // An existing secret picked in the form is cached as `<namespace>/<name>` and would be put back
        if (this.tempCachedValues[key]?.selected?.includes('/')) {
          delete this.tempCachedValues[key];
        }

        const name = this.referenceBase(key, spec[key], this.policyDefaults[key]);

        if (name && await existsInNamespace(this.$store, SECRET, workspace, name)) {
          spec[key] = name;
        } else {
          delete spec[key];

          if (name) {
            removed.push(this.t('fleet.workspaces.moved.secret', { name }));
          }
        }
        last[key] = spec[key];
      }

      if (spec.helmSecretName) {
        if (spec.helmSecretName === original.helmSecretName && !spec.helmRepoURLRegex) {
          spec.helmRepoURLRegex = original.helmRepoURLRegex;
        }
      } else if (!this.tempCachedValues.helmSecretName) {
        this.toggleHelmRepoURLRegex(false);
      }

      this.policyDefaults = {};
      await this.applyPolicyDefaults();

      if (this.value.metadata.namespace === workspace) {
        this.workspaceNotice = removed.length ? this.t('fleet.workspaces.moved.removed', { workspace, names: [...new Set(removed)].join(', ') }) : '';
      }
    },

    /**
     * What a reference is worked out from on a workspace change: its value from before the first
     * change while it still holds what a change, or the workspace's Policy, put there, and the
     * user's own value once they changed it.
     */
    referenceBase(field, current, filledIn) {
      const { original, last } = this.workspaceReferences;
      const untouched = sameReference(current, last[field]) || (!!filledIn && current === filledIn);

      return untouched ? clone(original[field]) : current;
    },

    stepPathErrors(stepName) {
      // Helper is used to check which validations is for each step
      const paths = this.fvFormRuleSets
        .filter((rule) => rule.step === stepName)
        .map((rule) => rule.path);

      return this.fvGetPathErrors(paths);
    },

    updatePaths(value) {
      const { paths, bundles } = value;

      this.value.spec.paths = paths;
      this.value.spec.bundles = bundles;
    },

    set,

    cleanTLS() {
      if (!this.isTls) {
        delete this.value.spec.insecureSkipTLSVerify;
        delete this.value.spec.caBundle;
      }
    },

    updateCachedAuthVal(val, key) {
      this.tempCachedValues[key] = typeof val === 'string' ? { selected: val } : { ...val };

      if (key === 'helmSecretName') {
        this.toggleHelmRepoURLRegex(val && val.selected !== AUTH_TYPE._NONE);
      }
    },

    updateAuth(val, key) {
      const spec = this.value.spec;

      if ( val ) {
        spec[key] = val;
      } else {
        delete spec[key];
      }

      this.updateCachedAuthVal(val, key);
    },

    updateTargets(value) {
      this.value.spec.targets = value;
    },

    toggleHelmRepoURLRegex(active) {
      this.displayHelmRepoUrlRegex = active;

      if (!active) {
        delete this.value.spec?.helmRepoURLRegex;
      }
    },

    changeRef({ text, selected }) {
      this.ref = selected;
      this.refValue = text;
      const spec = this.value.spec;

      if ( selected === 'branch' ) {
        spec.branch = text;
        delete spec.revision;
      } else {
        delete spec.branch;
        spec.revision = text;
      }
    },

    async doCreateSecrets() {
      if (this.tempCachedValues.clientSecretName) {
        await this.doCreate('clientSecretName', this.tempCachedValues.clientSecretName);
      }

      if (this.tempCachedValues.helmSecretName) {
        await this.doCreate('helmSecretName', this.tempCachedValues.helmSecretName);
      }
    },

    async doCreate(name, credentials) {
      const {
        selected,
        publicKey,
        privateKey,
        sshKnownHosts,
        githubAppId,
        githubAppInstallationId,
        githubAppPrivateKey,
      } = credentials;

      if ( ![AUTH_TYPE._SSH, AUTH_TYPE._BASIC, AUTH_TYPE._S3, AUTH_TYPE._GITHUB_APP].includes(selected) ) {
        return;
      }

      let secret;

      if ( selected === AUTH_TYPE._S3 ) {
        secret = await this.$store.dispatch(`rancher/create`, {
          type:               NORMAN.CLOUD_CREDENTIAL,
          s3credentialConfig: {
            accessKey: publicKey,
            secretKey: privateKey,
          },
        });
      } else {
        secret = await this.$store.dispatch(`${ CATALOG._MANAGEMENT }/create`, {
          type:     SECRET,
          metadata: {
            namespace:    this.value.metadata.namespace,
            generateName: 'auth-',
            labels:       { [FLEET_LABELS.MANAGED]: 'true' }
          }
        });

        let type, publicField, privateField;

        switch ( selected ) {
        case AUTH_TYPE._SSH:
          type = SECRET_TYPES.SSH;
          publicField = 'ssh-publickey';
          privateField = 'ssh-privatekey';
          break;
        case AUTH_TYPE._BASIC:
          type = SECRET_TYPES.BASIC;
          publicField = 'username';
          privateField = 'password';
          break;
        case AUTH_TYPE._GITHUB_APP:
          type = SECRET_TYPES.OPAQUE;
          break;
        default:
          throw new Error('Unknown type');
        }

        secret._type = type;

        if (selected === AUTH_TYPE._GITHUB_APP) {
          secret.data = {
            [GITHUB_APP_SECRET_KEYS.APP_ID]:          base64Encode(githubAppId),
            [GITHUB_APP_SECRET_KEYS.INSTALLATION_ID]: base64Encode(githubAppInstallationId),
            [GITHUB_APP_SECRET_KEYS.PRIVATE_KEY]:     base64Encode(githubAppPrivateKey),
          };
        } else {
          secret.data = {
            [publicField]:  base64Encode(publicKey),
            [privateField]: base64Encode(privateKey),
          };

          // Add ssh known hosts
          if (selected === AUTH_TYPE._SSH && sshKnownHosts) {
            secret.data.known_hosts = base64Encode(sshKnownHosts);
          }
        }
      }

      await secret.save();

      await this.$nextTick(() => {
        this.updateAuth(secret.metadata.name, name);
      });

      return secret;
    },

    updateTlsMode(event) {
      this.tlsMode = event;
    },

    updateTls() {
      const spec = this.value.spec;

      if ( this.tlsMode === _SPECIFY ) {
        spec.insecureSkipTLSVerify = false;
        const caBundle = (this.caBundle || '').trim();

        if ( caBundle ) {
          spec.caBundle = base64Encode(`${ caBundle }\n`);
        } else {
          delete spec.caBundle;
        }
      } else {
        if ( this.tlsMode === _SKIP ) {
          spec.insecureSkipTLSVerify = true;
        } else {
          spec.insecureSkipTLSVerify = false;
        }

        if ( this.liveValue.caBundle ) {
          spec.caBundle = this.liveValue.caBundle;
        } else {
          delete spec.caBundle;
        }
      }
    },

    enablePolling(value) {
      if (value) {
        delete this.value.spec.disablePolling;
      } else {
        this.value.spec.disablePolling = true;
      }
    },

    updatePollingInterval(value) {
      this.pollingInterval = value;
    },

    validatePollingInterval() {
      const value = this.pollingInterval;

      if (!value) {
        this.pollingInterval = DEFAULT_POLLING_INTERVAL;
        this.value.spec.pollingInterval = this.durationSeconds(DEFAULT_POLLING_INTERVAL);
      } else if (value === MINIMUM_POLLING_INTERVAL) {
        this.pollingInterval = MINIMUM_POLLING_INTERVAL;
        delete this.value.spec.pollingInterval;
      } else {
        this.value.spec.pollingInterval = this.durationSeconds(value);
      }
    },

    updateBeforeSave() {
      this.value.spec['correctDrift'] = { enabled: this.correctDriftEnabled };

      if (this.mode === _CREATE) {
        this.value.metadata.labels[FLEET_LABELS.CREATED_BY_USER_ID] = this.currentUser.id;
      }
    },

    async beforeNext(activeStep) {
      if (activeStep.name !== 'stepMetadata' || !this.isCreate) {
        return;
      }

      await this.workspaceChange;

      await this.value.dryRunCreate({
        type:     this.value.type,
        metadata: {
          name:      this.value.metadata.name,
          namespace: this.value.metadata.namespace,
        },
        spec: {
          repo:   'https://example.com/placeholder',
          branch: 'master',
          paths:  [],
        }
      });
    },

    durationSeconds(value) {
      return `${ value }s`;
    }
  }
};
</script>

<template>
  <Loading v-if="$fetchState.pending" />
  <CruResource
    v-else
    :done-route="doneRoute"
    :mode="mode"
    :resource="value"
    :subtypes="[]"
    :validation-passed="true"
    :errors="errors"
    :steps="!isView ? steps : undefined"
    :finish-mode="'finish'"
    :before-next="beforeNext"
    class="wizard"
    @cancel="done"
    @error="e=>errors = e"
    @finish="save"
  >
    <template #stepMetadata>
      <GitRepoMetadataTab
        :value="value"
        :mode="mode"
        :is-view="isView"
        :name-rules="fvGetAndReportPathRules('metadata.name')"
        :workspace-options="workspaceOptions"
        :workspace-notice="workspaceNotice"
        @input="$emit('input', $event)"
      />
    </template>
    <template #stepRepo>
      <GitRepoRepositoryTab
        :value="value"
        :mode="mode"
        :is-view="isView"
        :ref-type="ref"
        :ref-value="refValue"
        :touched="touched"
        :fv-get-and-report-path-rules="fvGetAndReportPathRules"
        @update:ref="changeRef"
        @update:paths="updatePaths"
        @touched="touched=$event"
      />
    </template>

    <template #stepAdvanced>
      <GitRepoAdvancedTab
        :value="value"
        :mode="mode"
        :is-view="isView"
        :workspace="value.metadata.namespace"
        :tls-mode="tlsMode"
        :tls-options="tlsOptions"
        :ca-bundle="caBundle"
        :is-tls="isTls"
        :display-helm-repo-url-regex="displayHelmRepoUrlRegex"
        :temp-cached-values="tempCachedValues"
        :correct-drift-enabled="correctDriftEnabled"
        :polling-interval="pollingInterval"
        :show-polling-interval-warning="showPollingIntervalWarning"
        :specify-option="_SPECIFY"
        :register-before-hook="registerBeforeHook"
        :is-github-dot-com-repository="isGithubDotComRepository"
        :is-basic-auth-selected="isBasicAuthSelected"
        :git-auth-types="gitAuthTypes"
        @update:tls-mode="updateTlsMode"
        @update:ca-bundle="caBundle = $event"
        @update:auth="updateAuth($event.value, $event.key)"
        @update:cached-auth="updateCachedAuthVal($event.value, $event.key)"
        @update:correct-drift="correctDriftEnabled = $event"
        @update:polling-enabled="enablePolling"
        @update:polling-interval="updatePollingInterval"
        @update:validate-polling-interval="validatePollingInterval"
      />
    </template>

    <template #stepTarget>
      <GitRepoTargetTab
        :value="value"
        :mode="mode"
        :real-mode="realMode"
        :targets-created="targetsCreated"
        @update:targets="updateTargets"
        @created="targetsCreated=$event"
      />
    </template>

    <template
      v-if="isView"
      #single
    >
      <NameNsDescription
        :value="value"
        :mode="mode"
        namespace-label="nameNsDescription.workspace.label"
        :namespace-options="workspaceOptions"
        :namespace-create-allowed="false"
        @update:value="$emit('input', $event)"
      />

      <Tabbed
        v-if="isView && steps.length === 4"
        :side-tabs="true"
        :use-hash="true"
      >
        <Tab
          v-if="steps[1]"
          :name="steps[1].name"
          :label="steps[1].label"
          :weight="3"
        >
          <GitRepoRepositoryTab
            :value="value"
            :mode="mode"
            :is-view="isView"
            :ref-type="ref"
            :ref-value="refValue"
            :touched="touched"
            :fv-get-and-report-path-rules="fvGetAndReportPathRules"
            @update:ref="changeRef"
            @update:paths="updatePaths"
            @touched="touched=$event"
          />
        </Tab>
        <Tab
          v-if="steps[2]"
          :name="steps[2].name"
          :label="steps[2].label"
          :weight="2"
        >
          <GitRepoTargetTab
            :value="value"
            :mode="mode"
            :real-mode="realMode"
            :targets-created="targetsCreated"
            @update:targets="updateTargets"
            @created="targetsCreated=$event"
          />
        </Tab>
        <Tab
          v-if="steps[3]"
          :name="steps[3].name"
          :label="steps[3].label"
          :weight="1"
        >
          <GitRepoAdvancedTab
            :value="value"
            :mode="mode"
            :is-view="isView"
            :workspace="value.metadata.namespace"
            :tls-mode="tlsMode"
            :tls-options="tlsOptions"
            :ca-bundle="caBundle"
            :is-tls="isTls"
            :display-helm-repo-url-regex="displayHelmRepoUrlRegex"
            :temp-cached-values="tempCachedValues"
            :correct-drift-enabled="correctDriftEnabled"
            :polling-interval="pollingInterval"
            :show-polling-interval-warning="showPollingIntervalWarning"
            :specify-option="_SPECIFY"
            :register-before-hook="registerBeforeHook"
            :git-auth-types="gitAuthTypes"
            @update:tls-mode="updateTlsMode"
            @update:ca-bundle="caBundle = $event"
            @update:auth="updateAuth($event.value, $event.key)"
            @update:cached-auth="updateCachedAuthVal($event.value, $event.key)"
            @update:correct-drift="correctDriftEnabled = $event"
            @update:polling-enabled="enablePolling"
            @update:polling-interval="updatePollingInterval"
            @update:validate-polling-interval="validatePollingInterval"
          />
        </Tab>
        <Tab
          name="labels"
          label-key="generic.labelsAndAnnotations"
          :weight="4"
        >
          <GitRepoMetadataTab
            :value="value"
            :mode="mode"
            :is-view="isView"
            @input="$emit('input', $event)"
          />
        </Tab>
      </Tabbed>
    </template>
  </CruResource>
</template>

<style lang="scss" scoped>
  :deep() .input-container .in-input.labeled-select {
    min-width: 110px;
    width: 20%;
  }
</style>
