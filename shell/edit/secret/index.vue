<script>
import { SECRET_TYPES as TYPES, GITHUB_APP_SECRET_KEYS } from '@shell/config/secret';
import { requireAsset } from '@shell/utils/require-asset';
import {
  SECRET_SCOPE, SECRET_QUERY_PARAMS,
  CLOUD_CREDENTIAL, _CLONE, _CREATE, _EDIT, _FLAGGED
} from '@shell/config/query-params';
import { MANAGEMENT, NAMESPACE, DEFAULT_WORKSPACE, VIRTUAL_TYPES } from '@shell/config/types';
import { CAPI, UI_PROJECT_SECRET, FLEET as FLEET_LABELS } from '@shell/config/labels-annotations';
import { useStore } from 'vuex';
import { useFormValidation } from '@shell/composables/useFormValidation';
import { useI18n } from '@shell/composables/useI18n';
import CreateEditView from '@shell/mixins/create-edit-view';
import NameNsDescription from '@shell/components/form/NameNsDescription';
import { LabeledInput } from '@components/Form/LabeledInput';
import { Banner } from '@components/Banner';
import LabeledSelect from '@shell/components/form/LabeledSelect';
import CruResource from '@shell/components/CruResource';
import Loading from '@shell/components/Loading';
import Tabbed from '@shell/components/Tabbed';
import Tab from '@shell/components/Tabbed/Tab';
import Labels from '@shell/components/form/Labels';
import { HIDE_SENSITIVE } from '@shell/store/prefs';
import { clear, uniq } from '@shell/utils/array';
import SelectIconGrid from '@shell/components/SelectIconGrid';
import { sortBy } from '@shell/utils/sort';
import { ucFirst } from '@shell/utils/string';
import BasicData from '@shell/edit/secret/basic';
import GenericData from '@shell/edit/secret/generic';
import RegistryData from '@shell/edit/secret/registry';
import SshData from '@shell/edit/secret/ssh';
import TlsData from '@shell/edit/secret/tls';
import { Checkbox } from '@components/Form/Checkbox';
import { fleetWorkspaceOptions } from '@shell/utils/fleet-workspace';
import FleetSecretUsedBy from '@shell/components/fleet/FleetSecretUsedBy.vue';

const dataComponents = {
  basic:    BasicData,
  generic:  GenericData,
  registry: RegistryData,
  ssh:      SshData,
  tls:      TlsData,
};

// In Fleet, a GitHub App is an Opaque secret with three known keys, offered as a kind of its own
const FLEET_GITHUB_APP = 'fleet-github-app';

const creatableTypes = [
  TYPES.OPAQUE,
  TYPES.DOCKER_JSON,
  TYPES.TLS,
  TYPES.SSH,
  TYPES.BASIC,
];

export default {
  name: 'CruSecret',

  emits: ['set-subtype', 'input'],

  components: {
    Banner,
    Checkbox,
    FleetSecretUsedBy,
    LabeledInput,
    LabeledSelect,
    Loading,
    NameNsDescription,
    CruResource,
    Tabbed,
    Tab,
    Labels,
    SelectIconGrid
  },

  mixins: [CreateEditView],

  setup() {
    const store = useStore();
    const { t } = useI18n(store);
    const {
      getRules, isFormValid, validateForm, veeErrors
    } = useFormValidation(
      t,
      [
        {
          path:           'metadata.name',
          rules:          ['required', 'subDomain'],
          translationKey: 'nameNsDescription.name.label',
        },
        {
          // Cloud credential names are not Kubernetes names
          path:           'cloudCredentialName',
          rules:          ['required'],
          translationKey: 'nameNsDescription.name.label',
        },
        {
          path:           'metadata.namespace',
          rules:          ['required', 'dnsLabel', 'noUpperCase'],
          translationKey: 'nameNsDescription.namespace.label',
        },
        {
          path:           'secretType',
          rules:          ['required'],
          translationKey: 'secret.type',
        },
        {
          path:           'secret._type',
          rules:          ['required'],
          translationKey: 'secret.customType',
        },
      ]
    );

    return {
      getRules,
      isFormValid,
      veeValidateForm: validateForm,
      veeErrors,
    };
  },

  async fetch() {
    if (this.isFleetScoped && this.mode !== _CREATE) {
      await this.value.fetchFleetUses();
    }

    if ( this.isCloud ) {
      this.nodeDrivers = await this.$store.dispatch('management/findAll', { type: MANAGEMENT.NODE_DRIVER });
    }

    const projectScopedLabel = this.value.metadata?.labels?.[UI_PROJECT_SECRET];
    const isProjectScoped = !!projectScopedLabel || (this.isCreate && this.$route.query[SECRET_SCOPE] === SECRET_QUERY_PARAMS.PROJECT_SCOPED);

    this.isProjectScoped = isProjectScoped;

    if (isProjectScoped) {
      // If ssp is enabled the store not have all projects. ensure we have them all
      await this.$store.dispatch('management/findAll', { type: MANAGEMENT.PROJECT });
      if (this.isCreate) {
        // Pick first project as default
        this.projectName = this.filteredProjects[0].metadata.name;

        this.value.metadata.labels = this.value.metadata.labels || {};

        // Set namespace and project-scoped label
        this.value.metadata.namespace = this.filteredProjects[0].status.backingNamespace;
        this.value.metadata.labels[UI_PROJECT_SECRET] = this.filteredProjects[0].metadata.name;
      } else {
        this.projectName = this.filteredProjects.find((p) => p.metadata.name === projectScopedLabel)?.metadata.name;
      }
    }
  },

  data() {
    const newCloudCred = this.$route.query[CLOUD_CREDENTIAL] === _FLAGGED;
    const editCloudCred = this.mode === _EDIT && this.value._type === TYPES.CLOUD_CREDENTIAL;
    const cloneCloudCred = this.realMode === _CLONE && this.liveValue._type === TYPES.CLOUD_CREDENTIAL;
    const isCloud = newCloudCred || editCloudCred || cloneCloudCred;

    if ( newCloudCred ) {
      this.value.metadata.namespace = DEFAULT_WORKSPACE;

      this.value.metadata['name'] = '';

      this.value['data'] = {};
    }

    const secretTypes = [
      {
        label: 'Custom',
        value: 'custom'
      },
      {
        label:    'divider',
        disabled: true,
        kind:     'divider'
      }
    ];

    Object.values(TYPES).forEach((t) => {
      secretTypes.push({
        label: t,
        value: t
      });
    });

    const isFleetScoped = this.$route?.params?.resource === VIRTUAL_TYPES.FLEET_SECRETS;

    if (isFleetScoped && this.mode === _CREATE) {
      this.value.metadata.namespace = this.$store.getters['workspace'] || this.value.metadata.namespace;
      // As the App Bundle forms do: Rancher Backups only backs up the secrets of a Fleet workspace that carry it
      this.value.metadata.labels = { ...(this.value.metadata.labels || {}), [FLEET_LABELS.MANAGED]: 'true' };
    }

    return {
      isCloud,
      isFleetScoped,
      forceUpdateUsers:  false,
      isProjectScoped:   false,
      nodeDrivers:       null,
      secretTypes,
      secretType:        this.value._type,
      initialSecretType: this.value._type,
      projectName:       null,
    };
  },

  created() {
    if (this.isFleetScoped) {
      this.registerAfterHook(this.forceUpdateFleetUsers, 'fleet-secret-force-update');
    }
  },

  computed: {
    fleetNamespaceProps() {
      if (!this.isFleetScoped) {
        return {};
      }

      return {
        namespaceLabel:         'nameNsDescription.workspace.label',
        namespaceOptions:       fleetWorkspaceOptions(this.$store.state?.allWorkspaces, this.$store.state?.allNamespaces).map((opt) => opt.value),
        namespaceCreateAllowed: false,
      };
    },

    fleetUses() {
      return this.isFleetScoped && !this.isCreate ? this.value.fleetUses : [];
    },

    fleetAppBundles() {
      return this.isFleetScoped && !this.isCreate ? this.value.fleetAppBundles : [];
    },

    clusterId() {
      return this.$store.getters['currentCluster'].id;
    },

    filteredProjects() {
      const allProjects = this.$store.getters['management/all'](MANAGEMENT.PROJECT);

      return allProjects.filter((p) => p.spec?.clusterName === this.clusterId);
    },

    projectOpts() {
      let projects = this.$store.getters['management/all'](MANAGEMENT.PROJECT);

      // Filter out projects not for the current cluster
      projects = projects.filter((c) => c.spec?.clusterName === this.clusterId);
      const out = projects.map((project) => {
        return {
          label: project.nameDisplay,
          value: project.metadata.name,
        };
      });

      return out;
    },
    // The API doesn't return the data of helm release secrets, so only their metadata can be edited
    isHelmRelease() {
      return !this.isCreate && this.value.isHelmRelease;
    },
    isCustomSecretCreate() {
      return this.mode === _CREATE && this.$route.query.type === 'custom';
    },
    showCustomSecretType() {
      return this.secretType === 'custom';
    },
    typeKey() {
      if ( this.isCloud ) {
        return 'cloud';
      }

      switch ( this.value._type ) {
      case TYPES.TLS: return 'tls';
      case TYPES.BASIC: return 'basic';
      case TYPES.DOCKER_JSON: return 'registry';
      case TYPES.SSH: return 'ssh';
      }

      return 'generic';
    },

    dataComponent() {
      return dataComponents[this.typeKey];
    },

    driverName() {
      const driver = this.value.metadata?.annotations?.[CAPI.CREDENTIAL_DRIVER];

      return driver;
    },

    cloudComponent() {
      if (this.$store.getters['type-map/hasCustomCloudCredentialComponent'](this.driverName)) {
        return this.$store.getters['type-map/importCloudCredential'](this.driverName);
      }

      return this.$store.getters['type-map/importCloudCredential']('generic');
    },

    // array of id, label, description, initials for type selection step
    secretSubTypes() {
      const out = [];

      // Cloud credentials
      if ( this.isCloud ) {
        const machineTypes = uniq(this.nodeDrivers
          .filter((x) => x.spec.active)
          .map((x) => x.spec.displayName || x.id)
          .map((x) => this.$store.getters['plugins/credentialDriverFor'](x))
        );

        for ( const id of machineTypes ) {
          let bannerImage, bannerAbbrv;

          try {
            bannerImage = requireAsset(`~shell/assets/images/providers/${ id }.svg`);
          } catch (e) {
            bannerImage = null;
            bannerAbbrv = this.initialDisplayFor(id);
          }

          out.push({
            id,
            label: this.typeDisplay(CAPI.CREDENTIAL_DRIVER, id),
            bannerImage,
            bannerAbbrv
          });
        }
      } else if (this.isFleetScoped) {
        return [
          { id: TYPES.BASIC, key: 'basic' },
          { id: TYPES.SSH, key: 'ssh' },
          { id: FLEET_GITHUB_APP, key: 'githubApp' },
          { id: TYPES.DOCKER_JSON, key: 'registry' },
          { id: TYPES.OPAQUE, key: 'generic' },
        ].map(({ id, key }) => ({
          id,
          label:       this.t(`fleet.secrets.create.${ key }.label`),
          bannerAbbrv: id === FLEET_GITHUB_APP ? 'GH' : this.initialDisplayFor(id),
          description: this.t(`fleet.secrets.create.${ key }.description`),
        }));
      } else {
        // Other kinds
        for ( const id of creatableTypes ) {
          out.push({
            id,
            label:       this.typeDisplay(id),
            bannerAbbrv: this.initialDisplayFor(id),
            description: this.t(`secret.typeDescriptions.'${ id }'.description`),
            docLink:     this.t(`secret.typeDescriptions.'${ id }'.docLink`)
          });
        }

        out.push({
          id:          'custom',
          label:       this.t('secret.customType'),
          bannerAbbrv: this.initialDisplayFor('custom'),
          description: this.t('secret.typeDescriptions.custom.description')
        });
      }

      return sortBy(out, 'label');
    },

    namespaces() {
      return this.$store.getters['cluster/all'](NAMESPACE).map((obj) => {
        return {
          label: obj.nameDisplay,
          value: obj.id,
        };
      });
    },

    hideSensitiveData() {
      return this.$store.getters['prefs/get'](HIDE_SENSITIVE);
    },

    nameRules() {
      return this.getRules(this.isCloud ? 'cloudCredentialName' : 'metadata.name');
    },

    dataTabHasError() {
      const topLevelFields = new Set(['metadata.name', 'metadata.namespace', 'secretType', 'secret._type']);

      return Object.keys(this.veeErrors).some((key) => !topLevelFields.has(key));
    },

    dataLabel() {
      switch (this.value._type) {
      case TYPES.TLS:
        return this.t('secret.certificate.certificate');
      case TYPES.SSH:
        return this.value.supportsSshKnownHosts ? this.t('secret.ssh.keysAndHosts') : this.t('secret.ssh.keys');
      case TYPES.BASIC:
        return this.t('secret.authentication');
      default:
        return this.t('secret.data');
      }
    },

    doneLocationOverride() {
      if (this.isProjectScoped) {
        return {
          ...this.value.listLocation,
          params: { resource: VIRTUAL_TYPES.PROJECT_SECRETS }
        };
      }

      return this.value.listLocation;
    },
  },

  methods: {
    async saveSecret(btnCb) {
      const { valid } = await this.veeValidateForm();

      if (!valid) {
        btnCb(false);

        return;
      }

      if ( this.errors ) {
        clear(this.errors);
      }

      if ( typeof this.$refs.cloudComponent?.test === 'function' ) {
        try {
          const res = await this.$refs.cloudComponent.test();

          if ( !res || res?.errors) {
            if (res?.errors) {
              this.errors = res.errors;
            } else {
              this.errors = ['Authentication test failed, please check your credentials'];
            }
            btnCb(false);

            return;
          }
        } catch (e) {
          this.errors = [e];
          btnCb(false);

          return;
        }
      }

      if (this.isProjectScoped) {
        // Always create project-scoped secrets in the upstream local cluster
        const url = this.$store.getters['management/urlFor'](this.value.type, this.value.id);

        return this.save(btnCb, url);
      }

      return this.save(btnCb);
    },

    selectType(type) {
      let driver;

      if (this.isFleetScoped && type === FLEET_GITHUB_APP) {
        this.value['_type'] = TYPES.OPAQUE;
        this.value.data = {
          [GITHUB_APP_SECRET_KEYS.APP_ID]:          '',
          [GITHUB_APP_SECRET_KEYS.INSTALLATION_ID]: '',
          [GITHUB_APP_SECRET_KEYS.PRIVATE_KEY]:     '',
        };
        this.secretType = TYPES.OPAQUE;
        this.$emit('set-subtype', this.t('fleet.secrets.create.githubApp.label'));

        return;
      }

      if ( this.isCloud ) {
        if ( type === TYPES.CLOUD_CREDENTIAL ) {
          // Clone goes through here
          driver = this.driverName;
        } else {
          driver = type;
          type = TYPES.CLOUD_CREDENTIAL;
        }

        if ( this.mode === _CREATE ) {
          this.value.setAnnotation(CAPI.CREDENTIAL_DRIVER, driver);
        }
      }

      this.value['_type'] = type;
      const fleetKind = this.isFleetScoped && this.secretSubTypes.find((subtype) => subtype.id === type);

      this.$emit('set-subtype', fleetKind ? fleetKind.label : this.typeDisplay(type, driver));

      this.secretType = type;

      if (this.mode === _CREATE && type === 'custom') {
        this.value['_type'] = '';
      }
    },

    typeDisplay(type, driver) {
      if ( type === CAPI.CREDENTIAL_DRIVER ) {
        return this.$store.getters['i18n/withFallback'](`cluster.provider."${ driver }"`, null, driver);
      } else {
        const fallback = type.replace(/^kubernetes.io\//, '');

        return this.$store.getters['i18n/withFallback'](`secret.types."${ type }"`, null, fallback);
      }
    },

    initialDisplayFor(type) {
      const fallback = (ucFirst(this.typeDisplay(type) || '').replace(/[^A-Z]/g, '') || type).substr(0, 3);

      return this.$store.getters['i18n/withFallback'](`secret.initials."${ type }"`, null, fallback);
    },

    selectCustomType(type) {
      if (type !== 'custom') {
        this.value['_type'] = type;
      }
    },

    // Fleet doesn't watch every secret an App Bundle uses (a HelmOp's Helm credentials), so offer to redeploy them now
    async forceUpdateFleetUsers() {
      if (!this.forceUpdateUsers) {
        return;
      }

      await Promise.all(this.fleetAppBundles.map((resource) => {
        resource.spec.forceSyncGeneration = (resource.spec.forceSyncGeneration || 1) + 1;

        return resource.save();
      }));
    },

    redirectAfterCancel() {
      this.$router.replace(this.doneLocationOverride);
    }
  },

  watch: {
    projectName(neu) {
      if (this.isCreate && neu) {
        this.value.metadata.labels = this.value.metadata.labels || {};
        this.value.metadata.labels[UI_PROJECT_SECRET] = neu;

        const projectScopedNamespace = this.filteredProjects.find((p) => p.metadata.name === neu).status.backingNamespace;

        this.value.metadata.namespace = projectScopedNamespace;
      }
    }
  }
};
</script>

<template>
  <form class="filled-height">
    <Loading v-if="$fetchState.pending" />
    <CruResource
      v-else
      :mode="mode"
      :validation-passed="isFormValid"
      :selected-subtype="value._type"
      :resource="value"
      :errors="errors"
      :subtypes="secretSubTypes"
      :cancel-event="true"
      :can-yaml="!isHelmRelease"
      :done-route="doneLocationOverride"
      @finish="saveSecret"
      @select-type="selectType"
      @error="e=>errors = e"
      @cancel="redirectAfterCancel"
    >
      <div
        v-if="fleetUses.length"
        class="mb-20"
        data-testid="fleet-secret-edit-usage"
      >
        <Banner color="info">
          {{ fleetAppBundles.length ? t('fleet.secrets.edit.used', { count: fleetAppBundles.length }, true) : t('fleet.secrets.edit.policyOnly', {}, true) }}
        </Banner>
        <FleetSecretUsedBy
          :uses="fleetUses"
          effect="change"
        />
        <Checkbox
          v-if="fleetAppBundles.length && isEdit"
          v-model:value="forceUpdateUsers"
          class="mt-10"
          :label="t('fleet.secrets.edit.forceUpdate', {}, true)"
          data-testid="fleet-secret-force-update"
        />
      </div>
      <NameNsDescription
        v-if="!isProjectScoped"
        v-bind="fleetNamespaceProps"
        :value="value"
        :mode="mode"
        :namespaced="!isCloud"
        :name-field-name="'metadata.name'"
        :namespace-field-name="'metadata.namespace'"
        :rules="{ name: nameRules, namespace: getRules('metadata.namespace'), description: [] }"
        @update:value="$emit('input', $event)"
      />
      <NameNsDescription
        v-else
        :value="value"
        :namespaced="false"
        :mode="mode"
        :name-field-name="'metadata.name'"
        :rules="{ name: nameRules, namespace: [], description: [] }"
      >
        <template #project-selector>
          <LabeledSelect
            v-model:value="projectName"
            class="mr-20"
            :disabled="!isCreate"
            :label="t('namespace.project.label')"
            :options="projectOpts"
            required
            data-testid="secret-project-select"
          />
        </template>
      </NameNsDescription>

      <div
        v-if="isCustomSecretCreate"
        class="row"
      >
        <div class="col span-3">
          <LabeledSelect
            v-model:value="secretType"
            name="secretType"
            :options="secretTypes"
            :searchable="false"
            :mode="mode"
            :multiple="false"
            :reduce="(e) => e.value"
            :rules="getRules('secretType')"
            label-key="secret.type"
            required
            @update:value="selectCustomType"
          />
        </div>

        <div class="col span-3">
          <LabeledInput
            v-if="showCustomSecretType"
            ref="customType"
            v-model:value="value._type"
            v-focus
            name="secret._type"
            label-key="secret.customType"
            :mode="mode"
            :rules="getRules('secret._type')"
            required
          />
        </div>
      </div>

      <div class="spacer" />
      <component
        :is="cloudComponent"
        v-if="isCloud"
        ref="cloudComponent"
        :driver-name="driverName"
        :value="value"
        :mode="mode"
        :hide-sensitive-data="hideSensitiveData"
      />
      <Tabbed
        v-else
        :side-tabs="true"
        :use-hash="useTabbedHash"
        :default-tab="defaultTab || 'data'"
      >
        <Tab
          name="data"
          :label="dataLabel"
          :weight="99"
          :error="dataTabHasError"
        >
          <Banner
            v-if="isHelmRelease"
            color="info"
            label-key="secret.helmRelease.dataNotEditable"
            data-testid="secret-helm-release-banner"
          />
          <component
            :is="dataComponent"
            v-else
            :value="value"
            :mode="mode"
            :hide-sensitive-data="hideSensitiveData"
          />
        </Tab>
        <Tab
          name="labels"
          label-key="generic.labelsAndAnnotations"
          :weight="-1"
        >
          <Labels
            :value="value"
            :mode="mode"
            @update:value="$emit('input', $event)"
          />
        </Tab>
      </Tabbed>
    </CruResource>
  </form>
</template>

<style lang='scss'>
</style>
