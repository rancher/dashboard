import { continueWithResponse } from '@/cypress/support/utils/intercept';

export const HARVESTER_GUEST = {
  namespace:          'fleet-default',
  name:               'harvester-guest',
  mgmtClusterId:      'c-m-hvstgst',
  harvesterClusterId: 'c-m-hvstlab',
  cloudCredentialId:  'cattle-global-data:cc-hvstlab',
  machineConfigName:  'nc-harvester-guest-pool1-x7k2p',
  // Older than any version Rancher offers, so every option in the version select is an upgrade
  kubernetesVersion:  'v1.30.0+rke2r1',
};

const created = '2026-01-01T00:00:00Z';
const activeState = {
  name: 'active', error: false, transitioning: false, message: ''
};

const provClusterPath = `/v1/provisioning.cattle.io.clusters/${ HARVESTER_GUEST.namespace }/${ HARVESTER_GUEST.name }`;
const machineConfigPath = `/v1/rke-machine-config.cattle.io.harvesterconfigs/${ HARVESTER_GUEST.namespace }/${ HARVESTER_GUEST.machineConfigName }`;
const harvesterApi = `/k8s/clusters/${ HARVESTER_GUEST.harvesterClusterId }/v1`;

export const harvesterGuestProvCluster = {
  id:    `${ HARVESTER_GUEST.namespace }/${ HARVESTER_GUEST.name }`,
  type:  'provisioning.cattle.io.cluster',
  links: {
    remove: `https://localhost:8005${ provClusterPath }`,
    self:   `https://localhost:8005${ provClusterPath }`,
    update: `https://localhost:8005${ provClusterPath }`,
    view:   `https://localhost:8005${ provClusterPath }`,
  },
  apiVersion: 'provisioning.cattle.io/v1',
  kind:       'Cluster',
  metadata:   {
    name:              HARVESTER_GUEST.name,
    namespace:         HARVESTER_GUEST.namespace,
    uid:               'a6f2c3e4-1833-4800-9a1e-000000000001',
    generation:        2,
    creationTimestamp: created,
    annotations:       { 'field.cattle.io/creatorId': 'user-hvst' },
    finalizers:        ['wrangler.cattle.io/provisioning-cluster-remove'],
    state:             activeState,
  },
  spec: {
    cloudCredentialSecretName: HARVESTER_GUEST.cloudCredentialId,
    kubernetesVersion:         HARVESTER_GUEST.kubernetesVersion,
    localClusterAuthEndpoint:  {},
    rkeConfig:                 {
      chartValues: {
        'harvester-cloud-provider': {
          cloudConfigPath: '/var/lib/rancher/rke2/etc/config-files/cloud-provider-config',
          global:          { cattle: { clusterName: HARVESTER_GUEST.name } },
        },
        'rke2-calico': {},
      },
      etcd:                { snapshotRetention: 5, snapshotScheduleCron: '0 */5 * * *' },
      machineGlobalConfig: {
        cni: 'calico', 'disable-kube-proxy': false, 'etcd-expose-metrics': false, 'ingress-controller': 'traefik'
      },
      machinePools: [{
        name:                 'pool1',
        quantity:             1,
        etcdRole:             true,
        controlPlaneRole:     true,
        workerRole:           true,
        drainBeforeDelete:    true,
        unhealthyNodeTimeout: '0s',
        machineConfigRef:     { kind: 'HarvesterConfig', name: HARVESTER_GUEST.machineConfigName },
      }],
      machineSelectorConfig: [{
        config: {
          'cloud-provider-config':   `secret://${ HARVESTER_GUEST.namespace }:harvesterconfigq2w8z`,
          'cloud-provider-name':     'harvester',
          'protect-kernel-defaults': false,
        }
      }],
      registries:      {},
      upgradeStrategy: {
        controlPlaneConcurrency: '1', controlPlaneDrainOptions: {}, workerConcurrency: '1', workerDrainOptions: {}
      },
    },
  },
  status: {
    ready: true, observedGeneration: 2, clusterName: HARVESTER_GUEST.mgmtClusterId
  },
};

export const harvesterGuestMgmtCluster = {
  id:         HARVESTER_GUEST.mgmtClusterId,
  type:       'management.cattle.io.cluster',
  links:      { self: `https://localhost:8005/v1/management.cattle.io.clusters/${ HARVESTER_GUEST.mgmtClusterId }`, update: 'blocked' },
  apiVersion: 'management.cattle.io/v3',
  kind:       'Cluster',
  metadata:   {
    name:              HARVESTER_GUEST.mgmtClusterId,
    uid:               'a6f2c3e4-1833-4800-9a1e-000000000002',
    creationTimestamp: created,
    labels:            { 'provider.cattle.io': 'rke2' },
    relationships:     [{
      fromId: `${ HARVESTER_GUEST.namespace }/${ HARVESTER_GUEST.name }`, fromType: 'provisioning.cattle.io.cluster', rel: 'owner', state: 'active'
    }],
    state: activeState,
  },
  spec:   { displayName: HARVESTER_GUEST.name, fleetWorkspaceName: HARVESTER_GUEST.namespace },
  status: {
    driver:     'harvester',
    provider:   'rke2',
    info:       { machineProvider: 'Harvester' },
    version:    { gitVersion: HARVESTER_GUEST.kubernetesVersion },
    conditions: [{ type: 'Ready', status: 'True' }, { type: 'Provisioned', status: 'True' }],
  },
};

const harvesterGuestMachineConfig = {
  id:         `${ HARVESTER_GUEST.namespace }/${ HARVESTER_GUEST.machineConfigName }`,
  type:       'rke-machine-config.cattle.io.harvesterconfig',
  links:      { self: `https://localhost:8005${ machineConfigPath }`, update: `https://localhost:8005${ machineConfigPath }` },
  apiVersion: 'rke-machine-config.cattle.io/v1',
  kind:       'HarvesterConfig',
  metadata:   {
    name:              HARVESTER_GUEST.machineConfigName,
    namespace:         HARVESTER_GUEST.namespace,
    generateName:      `nc-${ HARVESTER_GUEST.name }-pool1-`,
    uid:               'a6f2c3e4-1833-4800-9a1e-000000000003',
    creationTimestamp: created,
    state:             activeState,
  },
  cpuCount:   '2',
  memorySize: '4',
  diskInfo:   JSON.stringify({
    disks: [{
      imageName: 'default/image-ubuntu', bootOrder: 1, size: 40
    }]
  }),
  networkInfo: JSON.stringify({ interfaces: [{ networkName: 'default/vlan1', macAddress: '' }] }),
  vmNamespace: 'default',
  sshUser:     'ubuntu',
  userData:    '',
  networkData: '',
  vmAffinity:  '',
};

const harvesterCloudCredential = {
  id:                        HARVESTER_GUEST.cloudCredentialId,
  type:                      'cloudCredential',
  baseType:                  'cloudCredential',
  name:                      'harvester-lab',
  created,
  annotations:               { 'provisioning.cattle.io/driver': 'harvester' },
  labels:                    { 'cattle.io/creator': 'norman' },
  harvestercredentialConfig: {
    clusterId: HARVESTER_GUEST.harvesterClusterId, clusterType: 'imported', kubeconfigContent: ''
  },
  links: { self: `https://localhost:8005/v3/cloudCredentials/${ HARVESTER_GUEST.cloudCredentialId }` },
};

const collection = (data: any[]) => ({
  type: 'collection', revision: '1', count: data.length, data
});

const harvesterResources: { [path: string]: any[] } = {
  namespaces: [{
    id:       'default',
    type:     'namespace',
    links:    { self: `https://localhost:8005${ harvesterApi }/namespaces/default`, update: `https://localhost:8005${ harvesterApi }/namespaces/default` },
    metadata: { name: 'default', state: { name: 'active' } },
    status:   { phase: 'Active' },
  }],
  'harvesterhci.io.virtualmachineimages': [{
    id:       'default/image-ubuntu',
    type:     'harvesterhci.io.virtualmachineimage',
    metadata: {
      name: 'image-ubuntu', namespace: 'default', state: { name: 'active' }
    },
    spec:   { displayName: 'ubuntu-24.04-server-cloudimg-amd64.img', sourceType: 'download' },
    status: { progress: 100, conditions: [{ type: 'Imported', status: 'True' }] },
  }],
  'k8s.cni.cncf.io.network-attachment-definitions': [{
    id:       'default/vlan1',
    type:     'k8s.cni.cncf.io.network-attachment-definition',
    metadata: {
      name: 'vlan1', namespace: 'default', state: { name: 'active' }
    },
    spec: { config: '{"cniVersion":"0.3.1","name":"vlan1","type":"bridge","bridge":"mgmt-br","vlan":1,"ipam":{}}' },
  }],
};

/**
 * Intercept everything the cluster editor reads about the Harvester guest cluster, except the
 * cluster lists (see ClusterManagerListPagePo.supplementListRequests) and the Harvester
 * kubeconfig request, which each spec answers itself.
 */
export function interceptHarvesterGuestCluster() {
  cy.intercept({ method: 'GET', pathname: `/v1/management.cattle.io.clusters/${ HARVESTER_GUEST.mgmtClusterId }` }, { statusCode: 200, body: harvesterGuestMgmtCluster });

  cy.intercept({ method: 'GET', pathname: machineConfigPath }, { statusCode: 200, body: harvesterGuestMachineConfig });
  cy.intercept({ method: 'PUT', pathname: machineConfigPath }, (req) => req.reply({ statusCode: 200, body: req.body }));

  cy.intercept({ method: 'GET', pathname: '/v3/cloudcredentials' }, (req) => {
    continueWithResponse(req, (res) => {
      res.body.data.push(harvesterCloudCredential);
      res.send(res.body);
    });
  });
  cy.intercept({ method: 'GET', pathname: `/v3/cloudcredentials/${ HARVESTER_GUEST.cloudCredentialId }` }, { statusCode: 200, body: harvesterCloudCredential });

  cy.intercept({ method: 'GET', pathname: `${ harvesterApi }/**` }, (req) => {
    const resource = new URL(req.url).pathname.split('/').pop() || '';

    req.reply({ statusCode: 200, body: collection(harvesterResources[resource] || []) });
  });
}
