<script>
import { clone, set } from '@shell/utils/object';
import semver from 'semver';
import debounce from 'lodash/debounce';
import jsyaml from 'js-yaml';
import { saferDump } from '@shell/utils/create-yaml';
import { mapGetters } from 'vuex';
import { base64Encode } from '@shell/utils/crypto';
import {
  _CREATE, _EDIT, _VIEW, SUB_TYPE, WORKSPACE
} from '@shell/config/query-params';
import { checkSchemasForFindAllHash } from '@shell/utils/auth';
import {
  AUTH_TYPE, CONFIG_MAP, FLEET, AUTH_GENERATE_NAME, NORMAN, SECRET
} from '@shell/config/types';
import { FLEET_APPCO_AUTH_GENERATE_NAME, IMAGE_PULL_SECRET_SUFFIX, SUSE_APP_COLLECTION_REPO_URL, deriveRepoName } from '@shell/utils/fleet-appco';
import { CATALOG, FLEET as FLEET_LABELS } from '@shell/config/labels-annotations';
import { SOURCE_TYPE } from '@shell/config/product/fleet';
import CreateEditView from '@shell/mixins/create-edit-view';
import CruResource from '@shell/components/CruResource';
import Loading from '@shell/components/Loading';
import FormValidation from '@shell/mixins/form-validation';
import NameNsDescription from '@shell/components/form/NameNsDescription';

import { mapPref, DIFF } from '@shell/store/prefs';
import { SECRET_TYPES } from '@shell/config/secret';
import { toSeconds } from '@shell/utils/duration';
import { getFleetPolicyDefaults } from '@shell/utils/fleet-policy';
import {
  existsInNamespace, fleetWorkspaceOptions, retargetToWorkspaceFromStore, sameReference, showFleetWorkspace
} from '@shell/utils/fleet-workspace';
import FleetUtils from '@shell/utils/fleet';
import { fetchHelmOpChartDefaults, findCatalogChart } from '@shell/utils/fleet-chart-defaults';
import { HARVESTER_CONTAINER } from '@shell/store/features';
import { EDITOR_MODES } from '@shell/components/YamlEditor';
import Tab from '@shell/components/Tabbed/Tab.vue';
import Tabbed from '@shell/components/Tabbed/index.vue';
import HelmOpMetadataTab from '@shell/components/fleet/HelmOpMetadataTab.vue';
import HelmOpChartTab from '@shell/components/fleet/HelmOpChartTab.vue';
import HelmOpValuesTab from '@shell/components/fleet/HelmOpValuesTab.vue';
import HelmOpTargetTab from '@shell/components/fleet/HelmOpTargetTab.vue';
import HelmOpAdvancedTab from '@shell/components/fleet/HelmOpAdvancedTab.vue';
import HelmOpAppCoConfigTab from '@shell/components/fleet/HelmOpAppCoConfigTab.vue';

const MINIMUM_POLLING_INTERVAL = 15;

const VALUES_STATE = {
  YAML: 'YAML',
  DIFF: 'DIFF'
};

function checkIsSuseAppCollection(route, value) {
  // CREATE: route query param set by the subtype selector
  // EDIT: annotation set on the resource during create, or URL fallback for older resources
  return route.query[SUB_TYPE] === FLEET.SUSE_APP_COLLECTION ||
    value.isSuseAppCollectionFromUI;
}

function getInitialSourceType(route, value, modelSourceType) {
  if (checkIsSuseAppCollection(route, value)) {
    return SOURCE_TYPE.OCI;
  }

  // REPO is the default value
  return modelSourceType || SOURCE_TYPE.REPO;
}

export default {
  name: 'CruHelmOp',

  inheritAttrs: false,

  emits: ['input'],

  components: {
    CruResource,
    Loading,
    NameNsDescription,
    Tabbed,
    Tab,
    HelmOpMetadataTab,
    HelmOpChartTab,
    HelmOpValuesTab,
    HelmOpTargetTab,
    HelmOpAdvancedTab,
    HelmOpAppCoConfigTab,
  },

  mixins: [CreateEditView, FormValidation],

  async fetch() {
    // Fetch Secrets and ConfigMaps to mask the loading phase in FleetValuesFrom.vue
    checkSchemasForFindAllHash({
      allSecrets: {
        inStoreType: CATALOG._MANAGEMENT,
        type:        SECRET
      },

      allConfigMaps: {
        inStoreType: CATALOG._MANAGEMENT,
        type:        CONFIG_MAP
      }
    }, this.$store);
    this.currentUser = await this.value.getCurrentUser();
    await this.applyPolicyDefaults();
  },

  data() {
    const correctDriftEnabled = this.value.spec?.correctDrift?.enabled || false;

    const chartValues = saferDump(clone(this.value.spec.helm.values));

    return {
      VALUES_STATE,
      SOURCE_TYPE,
      currentUser:      null,
      pollingInterval:  toSeconds(this.value.spec.pollingInterval) || this.value.spec.pollingInterval,
      sourceTypeInit:   this.value.sourceType,
      sourceType:       getInitialSourceType(this.$route, this.value, this.value.sourceType),
      helmSpecInit:     clone(this.value.spec.helm),
      yamlForm:         VALUES_STATE.YAML,
      chartValues,
      chartValuesInit:  chartValues,
      correctDriftEnabled,
      tempCachedValues: {},
      doneRouteList:    'c-cluster-fleet-application',
      isRealModeEdit:   this.realMode === _EDIT,
      targetsCreated:   '',
      fvFormRuleSets:   [],

      // Raw chart index entries from the ClusterRepo, keyed by chart name
      appCoChartEntries:    {},
      // Chart-level deprecated flag from the catalog chart model
      appCoChartDeprecated: false,
      // True while fetching the chart index from the ClusterRepo
      appCoChartsLoading:   false,

      chartDefaults:        null,
      chartDefaultsLoading: true,
      savingAppCollection:  false,

      // What the workspace's Policy filled in, so moving workspace swaps it for the new one's
      policyDefaults:      {},
      workspaceNotice:     '',
      workspaceChange:     null,
      // The references as they were before the first workspace change, and as the last change left them
      workspaceReferences: null,
    };
  },

  created() {
    this.registerBeforeHook(this.doCreateSecrets, `registerAuthSecrets${ new Date().getTime() }`, 99);
    this.registerBeforeHook(this.updateBeforeSave);

    if (this.realMode === _EDIT || this.realMode === _VIEW) {
      showFleetWorkspace(this.$store, this.value.namespace);
    }

    if (this.isCreate) {
      this.registerAfterHook(() => showFleetWorkspace(this.$store, this.value.metadata.namespace), 'showSavedWorkspace');
    }

    this.queueFetchChartDefaults = debounce(this.fetchChartDefaults, 500);
  },

  beforeUnmount() {
    this.queueFetchChartDefaults.cancel();
  },

  mounted() {
    this.value.applyDefaults();
    this.updateValidationRules(this.sourceType);

    if (this.isSuseAppCollection) {
      const repo = this.value.spec?.helm?.repo || '';

      if (!repo) {
        set(this.value, 'spec.helm.repo', SUSE_APP_COLLECTION_REPO_URL);
      } else if (repo.startsWith(SUSE_APP_COLLECTION_REPO_URL) && repo.length > SUSE_APP_COLLECTION_REPO_URL.length) {
        const chart = repo.slice(SUSE_APP_COLLECTION_REPO_URL.length).replace(/^\//, '');

        set(this.value, 'spec.helm.repo', SUSE_APP_COLLECTION_REPO_URL);
        set(this.value, 'spec.helm.chart', chart);
      }

      if (this.realMode === _CREATE) {
        const queryChart = this.$route.query.chart;
        const querySecret = this.$route.query.secret;
        const queryVersion = this.$route.query.version;

        if (this.appCoWorkspace) {
          set(this.value, 'metadata.namespace', this.appCoWorkspace);
        }

        if (queryChart) {
          set(this.value, 'spec.helm.chart', queryChart);
        }

        if (queryVersion) {
          set(this.value, 'spec.helm.version', queryVersion);
        }

        if (querySecret) {
          const ns = this.value.metadata.namespace;

          this.updateAuth(`${ ns }/${ querySecret }`, 'helmSecretName');
          this.addAppCoImagePullSecretToSpec(`${ querySecret }${ IMAGE_PULL_SECRET_SUFFIX }`);

          this.appCoChartsRequest = this.fetchAppCoCharts(deriveRepoName(querySecret));
        }
      } else {
        const rawSecret = this.value.spec?.helmSecretName || '';
        const secretName = rawSecret.includes('/') ? rawSecret.split('/')[1] : rawSecret;

        if (secretName) {
          this.appCoChartsRequest = this.fetchAppCoCharts(deriveRepoName(secretName));
        }
      }
    }

    this.fetchChartDefaults();
  },

  computed: {
    ...mapGetters(['workspace']),

    workspaceOptions() {
      return fleetWorkspaceOptions(this.$store.state?.allWorkspaces, this.$store.state?.allNamespaces).map((opt) => opt.value);
    },

    steps() {
      if (this.isSuseAppCollection) {
        return [];
      }

      return [
        {
          name:           'basics',
          title:          this.t('fleet.helmOp.add.steps.metadata.title'),
          label:          this.t('fleet.helmOp.add.steps.metadata.label'),
          subtext:        this.t('fleet.helmOp.add.steps.metadata.subtext'),
          descriptionKey: 'fleet.helmOp.add.steps.metadata.description',
          ready:          this.isView || (!!this.value.metadata.name && !!this.value.metadata.namespace && this.stepPathErrors('basics').length === 0),
          weight:         1
        },
        {
          name:           'chart',
          title:          this.t('fleet.helmOp.add.steps.chart.title'),
          label:          this.t('fleet.helmOp.add.steps.chart.label'),
          subtext:        this.t('fleet.helmOp.add.steps.chart.subtext'),
          descriptionKey: 'fleet.helmOp.add.steps.chart.description',
          ready:          this.isView || !!this.fvFormIsValid,
          weight:         1
        },
        {
          name:           'values',
          title:          this.t('fleet.helmOp.add.steps.values.title'),
          label:          this.t('fleet.helmOp.add.steps.values.label'),
          subtext:        this.t('fleet.helmOp.add.steps.values.subtext'),
          descriptionKey: 'fleet.helmOp.add.steps.values.description',
          ready:          true,
          weight:         1
        },
        {
          name:           'target',
          title:          this.t('fleet.helmOp.add.steps.targetInfo.title'),
          label:          this.t('fleet.helmOp.add.steps.targetInfo.label'),
          subtext:        this.t('fleet.helmOp.add.steps.targetInfo.subtext'),
          descriptionKey: 'fleet.helmOp.steps.add.targetInfo.description',
          ready:          true,
          weight:         1
        },
        {
          name:           'advanced',
          title:          this.t('fleet.helmOp.add.steps.advanced.title'),
          label:          this.t('fleet.helmOp.add.steps.advanced.label'),
          subtext:        this.t('fleet.helmOp.add.steps.advanced.subtext'),
          descriptionKey: 'fleet.helmOp.add.steps.advanced.description',
          ready:          true,
          weight:         1,
        },
      ];
    },

    isSuseAppCollection() {
      return checkIsSuseAppCollection(this.$route, this.value);
    },

    /**
     * The workspace picked for the access token in the App Collection pages, which the bundle goes in too
     */
    appCoWorkspace() {
      return this.isSuseAppCollection && this.realMode === _CREATE ? this.$route.query[WORKSPACE] : undefined;
    },

    sourceTypeOptions() {
      return Object.values(SOURCE_TYPE).map((value) => ({
        value,
        label: this.t(`fleet.helmOp.source.types.${ value }`)
      }));
    },

    yamlFormOptions() {
      return [{
        labelKey: 'fleet.helmOp.values.yaml.options.edit',
        value:    VALUES_STATE.YAML,
      }, {
        labelKey: 'fleet.helmOp.values.yaml.options.diff',
        value:    VALUES_STATE.DIFF,
        disabled: this.chartValuesInit === this.chartValues,
      }];
    },

    diffMode: mapPref(DIFF),

    yamlDiffModeOptions() {
      return [{
        labelKey: 'resourceYaml.buttons.unified',
        value:    'unified',
      }, {
        labelKey: 'resourceYaml.buttons.split',
        value:    'split',
      }];
    },

    isYamlDiff() {
      return this.yamlForm === VALUES_STATE.DIFF;
    },

    editorMode() {
      if (this.isYamlDiff) {
        return EDITOR_MODES.DIFF_CODE;
      }

      return EDITOR_MODES.EDIT_CODE;
    },

    isNullOrStaticVersion() {
      return !this.value.spec.helm.version || semver.valid(this.value.spec.helm.version) !== null;
    },

    isPollingEnabled() {
      return !this.isNullOrStaticVersion && !!this.value.spec.pollingInterval;
    },

    showPollingIntervalMinValueWarning() {
      return !this.isView && this.isPollingEnabled && this.pollingInterval < MINIMUM_POLLING_INTERVAL;
    },

    enablePollingTooltip() {
      if (this.isNullOrStaticVersion) {
        return this.t('fleet.helmOp.polling.pollingInterval.versionTooltip', { version: this.value.spec.helm.version || '' }, true);
      }

      return null;
    },

    downstreamSecretsList() {
      return (this.value.spec.downstreamResources || []).filter((r) => r.kind === 'Secret').map((r) => r.name);
    },

    downstreamConfigMapsList() {
      return (this.value.spec.downstreamResources || []).filter((r) => r.kind === 'ConfigMap').map((r) => r.name);
    },

    appCoConfigProps() {
      return {
        value:                    this.value,
        mode:                     this.mode,
        realMode:                 this.realMode,
        appCoChartEntries:        this.appCoChartEntries,
        appCoChartDeprecated:     this.appCoChartDeprecated,
        appCoChartsLoading:       this.appCoChartsLoading,
        chartValues:              this.chartValues,
        chartValuesInit:          this.chartValuesInit,
        chartDefaults:            this.chartDefaults,
        chartDefaultsLoading:     this.chartDefaultsLoading,
        yamlForm:                 this.yamlForm,
        yamlFormOptions:          this.yamlFormOptions,
        yamlDiffModeOptions:      this.yamlDiffModeOptions,
        isYamlDiff:               this.isYamlDiff,
        editorMode:               this.editorMode,
        diffMode:                 this.diffMode,
        isRealModeEdit:           this.isRealModeEdit,
        targetsCreated:           this.targetsCreated,
        correctDriftEnabled:      this.correctDriftEnabled,
        downstreamSecretsList:    this.downstreamSecretsList,
        downstreamConfigMapsList: this.downstreamConfigMapsList,
        registerBeforeHook:       this.registerBeforeHook,
      };
    },

    appCoConfigListeners() {
      return {
        'update:value':        this.emitInput,
        'update:yaml-form':    this.updateYamlForm,
        'update:chart-values': this.updateChartValues,
        'update:diff-mode':    (e) => {
          this.diffMode = e;
        },
        'update:targets':  this.updateTargets,
        'targets-created': (e) => {
          this.targetsCreated = e;
        },
        'update:auth':          (e) => this.updateAuth(e.value, e.key),
        'update:cached-auth':   (e) => this.updateCachedAuthVal(e.value, e.key),
        'update:correct-drift': (e) => {
          this.correctDriftEnabled = e;
        },
        'update:downstream-resources': (e) => this.updateDownstreamResources(e.kind, e.list),
      };
    },

    chartSource() {
      const { repo, chart, version } = this.value.spec.helm;
      const appCoSecret = this.isSuseAppCollection ? this.value.spec.helmSecretName : '';

      return [this.sourceType, repo, chart, version, appCoSecret].join('|');
    },

    appCoViewTabs() {
      return [
        {
          name:   'chartConfig',
          label:  this.t('fleet.helmOp.appCoView.chartConfig'),
          weight: 3
        },
        {
          name:   'targetDetails',
          label:  this.t('fleet.helmOp.appCoView.targetDetails'),
          weight: 2
        },
        {
          name:   'advanced',
          label:  this.t('fleet.helmOp.appCoView.advanced'),
          weight: 1
        },
      ];
    },
  },

  watch: {
    workspace(neu, old) {
      const namespace = this.value.metadata.namespace;

      // Follow the header only until the user picks a workspace in the form, or picked one in the App Collection pages
      if (this.isCreate && !this.appCoWorkspace && (namespace === old || !this.workspaceOptions.includes(namespace))) {
        set(this.value, 'metadata.namespace', neu);
      }
    },

    chartSource() {
      if (!this.savingAppCollection) {
        this.queueFetchChartDefaults();
      }
    },

    'value.metadata.namespace'(neu, old) {
      if (this.isCreate && !this.isSuseAppCollection && neu && old && neu !== old) {
        this.workspaceChange = this.moveToWorkspace(neu);
      }
    },
  },

  methods: {
    /**
     * A Policy in the workspace can name the credential a HelmOp falls back to, which Fleet
     * applies on save whether or not the form shows it. Filling it in leaves the user looking at
     * what will be used, and free to pick something else. An App Collection bundle is left alone:
     * its credential is one this form creates, and its field offers no other.
     */
    async applyPolicyDefaults() {
      if (this.mode !== _CREATE || this.isSuseAppCollection || this.value.spec.helmSecretName) {
        return;
      }

      const { helmSecretName } = await getFleetPolicyDefaults(this.$store, this.value.metadata?.namespace);

      if (helmSecretName) {
        set(this.value.spec, 'helmSecretName', helmSecretName);
        this.policyDefaults = { helmSecretName };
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
        const original = {
          targets:             clone(spec.targets),
          helmSecretName:      spec.helmSecretName === this.policyDefaults.helmSecretName ? undefined : spec.helmSecretName,
          valuesFrom:          clone(spec.helm?.valuesFrom),
          downstreamResources: clone(spec.downstreamResources),
        };

        this.workspaceReferences = { original, last: clone(original) };
      }

      const { last } = this.workspaceReferences;
      const removed = [];
      const exists = (type, name) => existsInNamespace(this.$store, type, workspace, name);
      const label = (type, name) => this.t(`fleet.workspaces.moved.${ type === SECRET ? 'secret' : 'configMap' }`, { name });

      const { targets, removedClusters, removedClusterGroups } = await retargetToWorkspaceFromStore(this.$store, this.referenceBase('targets', spec.targets), workspace);

      spec.targets = targets;
      last.targets = clone(targets);
      removedClusters.forEach((name) => removed.push(this.t('fleet.workspaces.moved.cluster', { name })));
      removedClusterGroups.forEach((name) => removed.push(this.t('fleet.workspaces.moved.clusterGroup', { name })));

      if (this.targetsCreated) {
        this.targetsCreated = FleetUtils.Application.getTargetMode(targets || [], workspace, this.$store.getters['features/get'](HARVESTER_CONTAINER));
      }

      if (this.tempCachedValues.helmSecretName?.selected?.includes('/')) {
        delete this.tempCachedValues.helmSecretName;
      }

      const helmSecret = this.referenceBase('helmSecretName', spec.helmSecretName, this.policyDefaults.helmSecretName);
      // The App Collection flow stores it as `<namespace>/<name>` until save
      const helmSecretName = helmSecret?.split('/').pop();

      if (helmSecretName && await exists(SECRET, helmSecretName)) {
        spec.helmSecretName = helmSecret;
      } else {
        delete spec.helmSecretName;

        if (helmSecretName) {
          removed.push(label(SECRET, helmSecretName));
        }
      }
      last.helmSecretName = spec.helmSecretName;

      const valuesFrom = [];

      for (const entry of this.referenceBase('valuesFrom', spec.helm?.valuesFrom) || []) {
        const [refKey, type] = entry.secretKeyRef ? ['secretKeyRef', SECRET] : ['configMapKeyRef', CONFIG_MAP];
        const ref = entry[refKey];

        if (ref?.name && await exists(type, ref.name)) {
          valuesFrom.push({ [refKey]: { ...ref, namespace: workspace } });
        } else if (ref?.name) {
          removed.push(label(type, ref.name));
        }
      }

      if (spec.helm) {
        spec.helm.valuesFrom = valuesFrom.length ? valuesFrom : undefined;
      }
      last.valuesFrom = clone(spec.helm?.valuesFrom);

      const downstreamBase = this.referenceBase('downstreamResources', spec.downstreamResources);
      const downstreamResources = [];

      for (const resource of downstreamBase || []) {
        const type = resource.kind === 'Secret' ? SECRET : CONFIG_MAP;

        if (await exists(type, resource.name)) {
          downstreamResources.push(resource);
        } else {
          removed.push(label(type, resource.name));
        }
      }

      spec.downstreamResources = downstreamBase?.length ? downstreamResources : downstreamBase;
      last.downstreamResources = clone(spec.downstreamResources);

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

    emitInput(e) {
      this.$emit('input', e);
    },

    async handleSave(btnCb) {
      if (!this.isSuseAppCollection) {
        return this.save(btnCb);
      }

      const origRepo = this.value.spec?.helm?.repo;
      const origChart = this.value.spec?.helm?.chart;

      this.savingAppCollection = true;
      this.queueFetchChartDefaults.cancel();

      if (this.sourceType === SOURCE_TYPE.OCI && origChart) {
        const repo = (origRepo || '').replace(/\/$/, '');

        set(this.value, 'spec.helm.repo', `${ repo }/${ origChart }`);
        delete this.value.spec.helm.chart;
      }

      await this.save((success) => {
        if (!success && origChart) {
          set(this.value, 'spec.helm.repo', origRepo);
          set(this.value, 'spec.helm.chart', origChart);
        }

        if (!success) {
          this.savingAppCollection = false;
        }
        btnCb(success);
      });
    },

    refreshAppCoAdvancedYaml() {
      this.$refs.appCoAdvancedRef?.refreshYamlEditor?.();
    },

    onCancel() {
      if (this.isSuseAppCollection && this.realMode === _CREATE) {
        const querySecret = this.$route.query.secret;
        const queryChart = this.$route.query.chart;
        const repoName = deriveRepoName(querySecret || '');

        this.$router.push({
          name:   'c-cluster-fleet-application-appco-chart',
          params: { cluster: this.$route.params.cluster },
          query:  {
            'repo-type': 'cluster',
            repo:        repoName,
            chart:       queryChart,
            version:     this.$route.query.version,
            secret:      querySecret,
            [WORKSPACE]: this.appCoWorkspace,
          },
        });

        return;
      }

      this.done();
    },

    stepPathErrors(stepName) {
      // Helper is used to check which validations is for each step
      const paths = this.fvFormRuleSets
        .filter((rule) => rule.step === stepName)
        .map((rule) => rule.path);

      return this.fvGetPathErrors(paths);
    },

    onSourceTypeSelect(type) {
      if (this.isSuseAppCollection) {
        return;
      }
      this.sourceType = type;
      delete this.value.spec.helm.repo;
      delete this.value.spec.helm.chart;
      delete this.value.spec.helm.version;

      if (this.realMode !== _CREATE && this.sourceTypeInit === type) {
        const { repo, chart, version } = this.helmSpecInit;

        set(this.value, 'spec.helm.repo', repo);
        set(this.value, 'spec.helm.chart', chart);
        set(this.value, 'spec.helm.version', version);
      }

      this.updateValidationRules(type);
    },

    updateTargets(value) {
      this.value.spec.targets = value;
    },

    togglePolling(value) {
      if (value) {
        this.pollingInterval = this.pollingInterval ?? MINIMUM_POLLING_INTERVAL;
        this.value.spec.pollingInterval = this.value.spec.pollingInterval ?? this.durationSeconds(MINIMUM_POLLING_INTERVAL);
      } else {
        delete this.value.spec.pollingInterval;
      }
    },

    updatePollingInterval(value) {
      this.pollingInterval = value;
    },

    validatePollingInterval() {
      const value = this.pollingInterval;

      if (value) {
        this.value.spec.pollingInterval = this.durationSeconds(value);
      } else {
        this.pollingInterval = MINIMUM_POLLING_INTERVAL;
        this.value.spec.pollingInterval = this.durationSeconds(MINIMUM_POLLING_INTERVAL);
      }
    },

    updateCachedAuthVal(val, key) {
      this.tempCachedValues[key] = typeof val === 'string' ? { selected: val } : { ...val };
    },

    updateAuth(val, key) {
      const spec = this.value.spec;

      if ( val ) {
        spec[key] = val;
      } else {
        delete spec[key];
      }
    },

    async doCreateSecrets() {
      if (this.tempCachedValues.clientSecretName) {
        await this.doCreate('clientSecretName', this.tempCachedValues.clientSecretName);
      }

      if (!this.isSuseAppCollection && this.tempCachedValues.helmSecretName) {
        await this.doCreate('helmSecretName', this.tempCachedValues.helmSecretName);
      }
    },

    async doCreate(name, credentials) {
      const {
        selected,
        publicKey,
        privateKey,
        sshKnownHosts
      } = credentials;

      if ( ![AUTH_TYPE._SSH, AUTH_TYPE._BASIC, AUTH_TYPE._S3].includes(selected) ) {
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
            generateName: AUTH_GENERATE_NAME,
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
        default:
          throw new Error('Unknown type');
        }

        secret._type = type;
        secret.data = {
          [publicField]:  base64Encode(publicKey),
          [privateField]: base64Encode(privateKey),
        };

        // Add ssh known hosts
        if (selected === AUTH_TYPE._SSH && sshKnownHosts) {
          secret.data.known_hosts = base64Encode(sshKnownHosts);
        }
      }

      await secret.save();

      await this.$nextTick(() => {
        this.updateAuth(secret.metadata.name, name);
      });

      return secret;
    },

    /**
     * Adds the image-pull-secret to downstreamResources (Secret kind) and
     * to spec.helm.values.global.imagePullSecrets.
     */
    addAppCoImagePullSecretToSpec(imagePullSecretName) {
      // Replace downstream resources: remove stale fleet-appco-auth-* image-pull-secrets, add the current one
      const existingSecrets = (this.value.spec.downstreamResources || []).filter((r) => r.kind === 'Secret');
      const nonAppcoSecrets = existingSecrets.filter((r) => !r.name.startsWith(FLEET_APPCO_AUTH_GENERATE_NAME));

      this.updateDownstreamResources('Secret', [
        ...nonAppcoSecrets.map((r) => r.name),
        imagePullSecretName,
      ]);

      // Replace spec.helm.values.global.imagePullSecrets: remove stale fleet-appco-auth-* entries, add the current one
      const currentValues = this.value.spec.helm.values || {};

      const newValues = {
        ...currentValues,
        global: {
          ...(currentValues.global || {}),
          imagePullSecrets: [imagePullSecretName],
        },
      };

      set(this.value, 'spec.helm.values', newValues);
      this.chartValuesInit = saferDump(clone(newValues));
      this.chartValues = saferDump(clone(newValues));
    },

    updateYamlForm() {
      if (this.$refs.yaml) {
        this.$refs.yaml.updateValue(this.chartValues);
      }
    },

    updateChartValues(value) {
      this.chartValues = value;

      try {
        const chartValues = jsyaml.load(value);

        this.value.spec.helm.values = chartValues;
      } catch (err) {
      }
    },

    updateBeforeSave() {
      this.value.spec['correctDrift'] = { enabled: this.correctDriftEnabled };

      if (this.mode === _CREATE) {
        this.value.metadata.labels[FLEET_LABELS.CREATED_BY_USER_ID] = this.currentUser.id;

        if (this.isSuseAppCollection) {
          if (!this.value.metadata.annotations) {
            this.value.metadata.annotations = {};
          }

          this.value.metadata.annotations[CATALOG.SUSE_APP_COLLECTION] = 'true';
        }
      }

      const helmSecret = this.value.spec?.helmSecretName || '';

      if (helmSecret.includes('/')) {
        this.value.spec.helmSecretName = helmSecret.split('/').pop();
      }
    },

    durationSeconds(value) {
      return `${ value }s`;
    },

    updateValidationRules(sourceType) {
      const nameRule = {
        step:           'basics',
        path:           'metadata.name',
        rules:          ['subDomain'],
        translationKey: 'nameNsDescription.name.label'
      };

      switch (sourceType) {
      case SOURCE_TYPE.REPO:
        this.fvFormRuleSets = [nameRule, {
          step:  'chart',
          path:  'spec.helm.repo',
          rules: ['urlRepository'],
        }, {
          step:  'chart',
          path:  'spec.helm.chart',
          rules: ['required'],
        }, {
          step:  'chart',
          path:  'spec.helm.version',
          rules: ['semanticVersion'],
        }];
        break;
      case SOURCE_TYPE.OCI:
        this.fvFormRuleSets = [nameRule, {
          step:  'chart',
          path:  'spec.helm.repo',
          rules: ['ociRegistry'],
        },
        ...(this.isSuseAppCollection ? [{
          step:  'chart',
          path:  'spec.helm.chart',
          rules: ['required'],
        }] : []),
        {
          step:  'chart',
          path:  'spec.helm.version',
          rules: this.isSuseAppCollection ? ['required', 'semanticVersion'] : ['semanticVersion'],
        }];
        break;
      case SOURCE_TYPE.TARBALL:
        this.fvFormRuleSets = [nameRule, {
          step:  'chart',
          path:  'spec.helm.chart',
          rules: ['urlRepository'],
        }];
        break;
      }
    },

    async fetchChartDefaults() {
      const source = this.chartSource;
      const helmSecret = this.value.spec.helmSecretName || '';
      const appCoRepoName = this.isSuseAppCollection ? deriveRepoName(helmSecret.split('/').pop()) : '';

      await this.appCoChartsRequest;

      const defaults = await fetchHelmOpChartDefaults(this.$store, this.sourceType, this.value.spec.helm, appCoRepoName);

      if (source === this.chartSource) {
        this.chartDefaults = defaults;
        this.chartDefaultsLoading = false;
      }
    },

    async fetchAppCoCharts(repoName) {
      if (!repoName) {
        return;
      }

      this.appCoChartsLoading = true;

      try {
        const chartName = this.value.spec.helm.chart;
        const catalogChart = chartName ? await findCatalogChart(this.$store, repoName, chartName) : null;

        if (catalogChart?.versions?.length) {
          this.appCoChartEntries = { [chartName]: catalogChart.versions };
          this.appCoChartDeprecated = !!catalogChart.deprecated;
        }
      } catch (e) {
        console.error('Failed to fetch AppCo chart list:', e); // eslint-disable-line no-console
      } finally {
        this.appCoChartsLoading = false;
      }
    },

    updateDownstreamResources(kind, list) {
      switch (kind) {
      case 'Secret':
        this.value.spec.downstreamResources = [
          ...(this.value.spec.downstreamResources || []).filter((r) => r.kind !== 'Secret'),
          ...(list || []).map((name) => ({ name, kind: 'Secret' })),
        ];
        break;
      case 'ConfigMap':
        this.value.spec.downstreamResources = [
          ...(this.value.spec.downstreamResources || []).filter((r) => r.kind !== 'ConfigMap'),
          ...(list || []).map((name) => ({ name, kind: 'ConfigMap' })),
        ];
        break;
      }
    },

    async beforeNext(activeStep) {
      if (activeStep.name !== 'basics' || !this.isCreate) {
        return;
      }

      await this.workspaceChange;

      await this.value.validateNameAndWorkspace({
        helm: {
          chart: 'placeholder',
          repo:  'https://example.com',
        },
      });
    },
  },
};
</script>

<template>
  <Loading v-if="$fetchState.pending" />

  <CruResource
    v-else
    ref="cruResource"
    :done-route="doneRouteList"
    :mode="mode"
    :resource="value"
    :subtypes="[]"
    :validation-passed="fvFormIsValid"
    :errors="errors"
    :steps="!isView ? steps : undefined"
    :finish-mode="'finish'"
    :cancel-event="true"
    :before-next="beforeNext"
    class="wizard"
    data-testid="helmop-cru-resource"
    @cancel="onCancel"
    @error="e=>errors = e"
    @finish="handleSave"
  >
    <template
      v-if="!isSuseAppCollection"
      #basics
    >
      <HelmOpMetadataTab
        :value="value"
        :mode="mode"
        :is-view="isView"
        data-testid="helmop-metadata-tab"
        :name-rules="fvGetAndReportPathRules('metadata.name')"
        :workspace-options="workspaceOptions"
        :workspace-notice="workspaceNotice"
        @update:value="$emit('input', $event)"
      />
    </template>

    <template
      v-if="!isSuseAppCollection"
      #chart
    >
      <HelmOpChartTab
        :value="value"
        :mode="mode"
        :is-view="isView"
        :source-type="sourceType"
        :source-type-options="sourceTypeOptions"
        :fv-get-and-report-path-rules="fvGetAndReportPathRules"
        data-testid="helmop-chart-tab"
        @update:source-type="onSourceTypeSelect"
      />
    </template>

    <template
      v-if="!isSuseAppCollection"
      #values
    >
      <HelmOpValuesTab
        :value="value"
        :mode="mode"
        :real-mode="realMode"
        :chart-values="chartValues"
        :chart-values-init="chartValuesInit"
        :chart-defaults="chartDefaults"
        :chart-defaults-loading="chartDefaultsLoading"
        :yaml-form="yamlForm"
        :yaml-form-options="yamlFormOptions"
        :yaml-diff-mode-options="yamlDiffModeOptions"
        :is-yaml-diff="isYamlDiff"
        :editor-mode="editorMode"
        :diff-mode="diffMode"
        :is-real-mode-edit="isRealModeEdit"
        data-testid="helmop-values-tab"
        @update:yaml-form="updateYamlForm"
        @update:chart-values="updateChartValues"
        @update:diff-mode="diffMode = $event"
      />
    </template>

    <template
      v-if="!isSuseAppCollection"
      #target
    >
      <HelmOpTargetTab
        :value="value"
        :mode="mode"
        :real-mode="realMode"
        :targets-created="targetsCreated"
        data-testid="helmop-target-tab"
        @update:targets="updateTargets"
        @targets-created="targetsCreated=$event"
      />
    </template>

    <template
      v-if="!isSuseAppCollection"
      #advanced
    >
      <HelmOpAdvancedTab
        :value="value"
        :mode="mode"
        :is-view="isView"
        :source-type="sourceType"
        :is-suse-app-collection="isSuseAppCollection"
        :temp-cached-values="tempCachedValues"
        :correct-drift-enabled="correctDriftEnabled"
        :polling-interval="pollingInterval"
        :is-polling-enabled="isPollingEnabled"
        :show-polling-interval-min-value-warning="showPollingIntervalMinValueWarning"
        :enable-polling-tooltip="enablePollingTooltip"
        :is-null-or-static-version="isNullOrStaticVersion"
        :downstream-secrets-list="downstreamSecretsList"
        :downstream-config-maps-list="downstreamConfigMapsList"
        :register-before-hook="registerBeforeHook"
        data-testid="helmop-advanced-tab"
        @update:auth="updateAuth($event.value, $event.key)"
        @update:cached-auth="updateCachedAuthVal($event.value, $event.key)"
        @update:correct-drift="correctDriftEnabled = $event"
        @update:downstream-resources="updateDownstreamResources($event.kind, $event.list)"
        @toggle-polling="togglePolling"
        @update:polling-interval="updatePollingInterval"
        @update:validate-polling-interval="validatePollingInterval"
      />
    </template>

    <template
      v-if="isView || isSuseAppCollection"
      #single
    >
      <!-- Non-AppCo view -->
      <div v-if="!isSuseAppCollection">
        <NameNsDescription
          :value="value"
          :mode="mode"
          namespace-label="nameNsDescription.workspace.label"
          :namespace-options="workspaceOptions"
          :namespace-create-allowed="false"
          data-testid="helmop-view-name-ns-description"
          @update:value="$emit('input', $event)"
        />

        <Tabbed
          v-if="isView"
          :side-tabs="true"
          :use-hash="true"
        >
          <Tab
            v-if="steps[1]"
            :name="steps[1].name"
            :label="steps[1].label"
            :weight="4"
          >
            <HelmOpChartTab
              :value="value"
              :mode="mode"
              :is-view="isView"
              :source-type="sourceType"
              :source-type-options="sourceTypeOptions"
              :fv-get-and-report-path-rules="fvGetAndReportPathRules"
              data-testid="helmop-view-chart-tab"
              @update:source-type="onSourceTypeSelect"
            />
          </Tab>
          <Tab
            v-if="steps[2]"
            :name="steps[2].name"
            :label="steps[2].label"
            :weight="3"
          >
            <HelmOpValuesTab
              :value="value"
              :mode="mode"
              :real-mode="realMode"
              :is-view="isView"
              :chart-values="chartValues"
              :chart-values-init="chartValuesInit"
              :chart-defaults="chartDefaults"
              :chart-defaults-loading="chartDefaultsLoading"
              :yaml-form="yamlForm"
              :yaml-form-options="yamlFormOptions"
              :yaml-diff-mode-options="yamlDiffModeOptions"
              :is-yaml-diff="isYamlDiff"
              :editor-mode="editorMode"
              :diff-mode="diffMode"
              :is-real-mode-edit="isRealModeEdit"
              data-testid="helmop-view-values-tab"
              @update:yaml-form="updateYamlForm"
              @update:chart-values="updateChartValues"
              @update:diff-mode="diffMode = $event"
            />
          </Tab>
          <Tab
            v-if="steps[3]"
            :name="steps[3].name"
            :label="steps[3].label"
            :weight="2"
          >
            <HelmOpTargetTab
              :value="value"
              :mode="mode"
              :real-mode="realMode"
              :targets-created="targetsCreated"
              data-testid="helmop-view-target-tab"
              @update:targets="updateTargets"
              @targets-created="targetsCreated=$event"
            />
          </Tab>
          <Tab
            v-if="steps[4]"
            :name="steps[4].name"
            :label="steps[4].label"
            :weight="1"
          >
            <HelmOpAdvancedTab
              :value="value"
              :mode="mode"
              :is-view="isView"
              :source-type="sourceType"
              :is-suse-app-collection="isSuseAppCollection"
              :temp-cached-values="tempCachedValues"
              :correct-drift-enabled="correctDriftEnabled"
              :polling-interval="pollingInterval"
              :is-polling-enabled="isPollingEnabled"
              :show-polling-interval-min-value-warning="showPollingIntervalMinValueWarning"
              :enable-polling-tooltip="enablePollingTooltip"
              :is-null-or-static-version="isNullOrStaticVersion"
              :downstream-secrets-list="downstreamSecretsList"
              :downstream-config-maps-list="downstreamConfigMapsList"
              :register-before-hook="registerBeforeHook"
              data-testid="helmop-view-advanced-tab"
              @update:auth="updateAuth($event.value, $event.key)"
              @update:cached-auth="updateCachedAuthVal($event.value, $event.key)"
              @update:correct-drift="correctDriftEnabled = $event"
              @update:downstream-resources="updateDownstreamResources($event.kind, $event.list)"
              @toggle-polling="togglePolling"
              @update:polling-interval="updatePollingInterval"
              @update:validate-polling-interval="validatePollingInterval"
            />
          </Tab>
          <Tab
            name="labels"
            label-key="generic.labelsAndAnnotations"
            :weight="5"
          >
            <HelmOpMetadataTab
              :value="value"
              :mode="mode"
              :is-view="isView"
              data-testid="helmop-view-metadata-tab"
              @update:value="$emit('input', $event)"
            />
          </Tab>
        </Tabbed>
      </div>

      <!-- AppCo view -->
      <Tabbed
        v-else-if="isSuseAppCollection && isView"
        :side-tabs="true"
        :use-hash="true"
        data-testid="helmop-appco-view-tabbed"
      >
        <Tab
          :name="appCoViewTabs[0].name"
          :label="appCoViewTabs[0].label"
          :weight="appCoViewTabs[0].weight"
          :show-header="false"
        >
          <HelmOpAppCoConfigTab
            v-bind="appCoConfigProps"
            :hide-target="true"
            :hide-advanced="true"
            :hide-chart-config="false"
            data-testid="helmop-appco-view-chart-config"
            v-on="appCoConfigListeners"
          />
        </Tab>

        <Tab
          :name="appCoViewTabs[1].name"
          :label="appCoViewTabs[1].label"
          :weight="appCoViewTabs[1].weight"
          :show-header="false"
        >
          <HelmOpAppCoConfigTab
            v-bind="appCoConfigProps"
            :hide-chart-config="true"
            :hide-advanced="true"
            data-testid="helmop-appco-view-target-details"
            v-on="appCoConfigListeners"
          />
        </Tab>

        <Tab
          :name="appCoViewTabs[2].name"
          :label="appCoViewTabs[2].label"
          :weight="appCoViewTabs[2].weight"
          @active="refreshAppCoAdvancedYaml"
        >
          <HelmOpAppCoConfigTab
            ref="appCoAdvancedRef"
            v-bind="appCoConfigProps"
            :hide-chart-config="true"
            :hide-target="true"
            data-testid="helmop-appco-view-advanced"
            v-on="appCoConfigListeners"
          />
        </Tab>
      </Tabbed>
      <div
        v-else-if="isSuseAppCollection && (isEdit || isCreate)"
        data-testid="helmop-appco-edit"
      >
        <HelmOpAppCoConfigTab
          v-bind="appCoConfigProps"
          :name-rules="fvGetAndReportPathRules('metadata.name')"
          data-testid="helmop-appco-edit-config-tab"
          v-on="appCoConfigListeners"
        />
      </div>
    </template>
  </CruResource>
</template>

<style lang="scss" scoped>
</style>
