import ClusterManagerListPagePo from '@/cypress/e2e/po/pages/cluster-manager/cluster-manager-list.po';
import ClusterManagerCreateRke2CustomPagePo from '@/cypress/e2e/po/edit/provisioning.cattle.io.cluster/create/cluster-create-rke2-custom.po';
import { machineSelectorConfigPayload, registriesWithSecretPayload } from '@/cypress/e2e/blueprints/manager/registries-rke2-payload';

const registryHost = 'docker.io';
const registryAuthHost = 'a.registry.com';

const clusters = [];
const secrets = [];

describe('Registries for RKE2', { tags: ['@manager', '@adminUser'] }, () => {
  beforeEach(() => {
    cy.login();
    cy.createE2EResourceName('cluster').as('clusterName');
    cy.createE2EResourceName('cluster2').as('clusterName2');
  });

  after(() => {
    // Handle uncaught exceptions during cleanup to prevent test failures
    Cypress.on('uncaught:exception', (err, runnable) => {
      // Allow resource not found errors during cleanup
      if (err.message.includes('not found') && runnable.title.includes('after all')) {
        return false;
      }

      return true;
    });

    // Clean up clusters with error handling - don't fail on 404s
    clusters.forEach((name) => {
      cy.deleteRancherResource('v1', `provisioning.cattle.io.clusters/fleet-default`, `${ name }`, false);
    });

    // Clean up secrets with error handling - don't fail on 404s
    secrets.forEach((name) => {
      cy.deleteRancherResource('v1', `secrets/fleet-default`, `${ name }`, false);
    });
  });

  it('11135: Show Advanced should be decoupled from Enable cluster scoped container registry ... checkbox', () => {
    const clusterList = new ClusterManagerListPagePo();
    const createCustomClusterPage = new ClusterManagerCreateRke2CustomPagePo();

    clusterList.goTo();

    clusterList.checkIsCurrentPage();
    clusterList.createCluster();

    createCustomClusterPage.waitForPage();

    createCustomClusterPage.selectCustom(0);

    // navigate to Registries tab
    createCustomClusterPage.clusterConfigurationTabs().clickTabWithSelector('[data-testid="btn-registry"]');
    // enable registry (checkbox is on by default in Prime; only set when not Prime)
    cy.getRancherVersion().then((version) => {
      if (version.RancherPrime !== 'true') {
        createCustomClusterPage.registries().enableRegistryCheckbox().set();
      }
    });
    createCustomClusterPage.registries().enableRegistryCheckbox().isChecked();
    createCustomClusterPage.registries().showAdvanced().should('be.visible');
    // disable registry
    createCustomClusterPage.registries().enableRegistryCheckbox().set();
    createCustomClusterPage.registries().enableRegistryCheckbox().isUnchecked();
    createCustomClusterPage.registries().showAdvanced().should('be.visible');
  });

  it('HTTP Basic Auth: Should send the correct payload to the server', function() {
    const clusterList = new ClusterManagerListPagePo();
    const createCustomClusterPage = new ClusterManagerCreateRke2CustomPagePo();

    clusterList.goTo();

    clusterList.checkIsCurrentPage();
    clusterList.createCluster();

    createCustomClusterPage.waitForPage();

    createCustomClusterPage.selectCustom(0);

    // intercepts
    cy.intercept('POST', 'v1/provisioning.cattle.io.clusters').as('customRKE2ClusterCreation');
    cy.intercept('POST', 'v1/secrets/fleet-default').as('registrySecretCreation');

    // cluster name
    createCustomClusterPage.nameNsDescription().name().set(this.clusterName);
    // navigate to Registries tab
    createCustomClusterPage.clusterConfigurationTabs().clickTabWithSelector('[data-testid="btn-registry"]');
    // enable registry (checkbox is on by default in Prime; only set when not Prime)
    cy.getRancherVersion().then((version) => {
      if (version.RancherPrime !== 'true') {
        createCustomClusterPage.registries().enableRegistryCheckbox().set();
      }
    });
    createCustomClusterPage.registries().enableRegistryCheckbox().isChecked();
    // add host
    createCustomClusterPage.registries().addRegistryHost(registryHost);
    // click show advanced
    createCustomClusterPage.registries().clickShowAdvanced();
    // scroll down to registry auth
    createCustomClusterPage.registries().registryConfigs().registryAuthHost(0).self()
      .scrollIntoView();
    // add url
    createCustomClusterPage.registries().registryConfigs().addRegistryAuthHost(0, registryAuthHost);
    // make sure it's not in loading state
    createCustomClusterPage.registries().registryConfigs().registryAuthSelectOrCreate(0).loading()
      .should('not.exist', { timeout: 1000 });
    // create basic secret
    createCustomClusterPage.registries().registryConfigs().registryAuthSelectOrCreate(0).createBasicAuth('test-user', 'test-pass');
    // save
    createCustomClusterPage.create();

    let registrySecret;

    // need to do a wait to make sure intercept doesn't fail on cy.wait for request
    // ci/cd pipelines are notoriously slow... let's wait longer than usual
    cy.wait('@registrySecretCreation', { requestTimeout: 10000 }).then((req) => {
      expect(req.response?.statusCode).to.equal(201);
      registrySecret = req.response?.body?.metadata?.name;

      secrets.push(registrySecret);
    });
    cy.wait('@customRKE2ClusterCreation', { requestTimeout: 10000 }).then((req) => {
      expect(req.response?.statusCode).to.equal(201);

      clusters.push(req.response?.body?.metadata.name);

      expect(req.request?.body?.spec.rkeConfig.machineSelectorConfig).to.deep.equal(machineSelectorConfigPayload(registryHost));
      expect(req.request?.body?.spec.rkeConfig.registries).to.deep.equal(
        registriesWithSecretPayload(
          registryAuthHost,
          registrySecret
        ));
      expect(req.request?.body?.spec.rkeConfig.registries.configs[registryHost]).to.equal(undefined);
    });
  });

  it('RKE Auth: Should send the correct payload to the server', function() {
    const clusterList = new ClusterManagerListPagePo();
    const createCustomClusterPage = new ClusterManagerCreateRke2CustomPagePo();

    clusterList.goTo();

    clusterList.checkIsCurrentPage();
    clusterList.createCluster();

    createCustomClusterPage.waitForPage();

    createCustomClusterPage.selectCustom(0);

    // intercepts
    cy.intercept('POST', 'v1/provisioning.cattle.io.clusters').as('customRKE2ClusterCreation');
    cy.intercept('POST', 'v1/secrets/fleet-default').as('registrySecretCreation');

    // cluster name
    createCustomClusterPage.nameNsDescription().name().set(this.clusterName2);
    // navigate to Registries tab
    createCustomClusterPage.clusterConfigurationTabs().clickTabWithSelector('[data-testid="btn-registry"]');
    // enable registry (checkbox is on by default in Prime; only set when not Prime)
    cy.getRancherVersion().then((version) => {
      if (version.RancherPrime !== 'true') {
        createCustomClusterPage.registries().enableRegistryCheckbox().set();
      }
    });
    createCustomClusterPage.registries().enableRegistryCheckbox().isChecked();
    // add host
    createCustomClusterPage.registries().addRegistryHost(registryHost);

    createCustomClusterPage.registries().advancedToggle().scrollIntoView();

    createCustomClusterPage.registries().registryAuthSelector().createRKEAuth('testuser', 'testpassword');

    // save
    createCustomClusterPage.create();

    let registrySecret;

    // need to do a wait to make sure intercept doesn't fail on cy.wait for request
    // ci/cd pipelines are notoriously slow... let's wait longer than usual
    cy.wait('@registrySecretCreation', { requestTimeout: 10000 }).then((req) => {
      expect(req.response?.statusCode).to.equal(201);
      registrySecret = req.response?.body?.metadata?.name;

      // Check registrySecret fields
      expect(req.request.body?.type).to.equal('rke.cattle.io/auth-config');
      expect(req.request.body?.data?.auth).to.equal('dGVzdHVzZXI6dGVzdHBhc3N3b3Jk');
      expect(req.request.body?.data?.username).to.equal(undefined);
      expect(req.request.body?.data?.password).to.equal(undefined);

      secrets.push(registrySecret);
    });

    cy.wait('@customRKE2ClusterCreation', { requestTimeout: 10000 }).then((req) => {
      expect(req.response?.statusCode).to.equal(201);

      clusters.push(req.response?.body?.metadata.name);

      expect(req.request?.body?.spec.rkeConfig.machineSelectorConfig).to.deep.equal(machineSelectorConfigPayload(registryHost));
      expect(req.request?.body?.spec.rkeConfig.registries).to.deep.equal(
        registriesWithSecretPayload(
          registryHost,
          registrySecret
        ));
    });
  });

  it('6921: Should require Registry Hostname when Mirror Endpoints are entered', function() {
    const clusterList = new ClusterManagerListPagePo();
    const createCustomClusterPage = new ClusterManagerCreateRke2CustomPagePo();

    clusterList.goTo();

    clusterList.checkIsCurrentPage();
    clusterList.createCluster();

    createCustomClusterPage.waitForPage();

    createCustomClusterPage.selectCustom(0);

    createCustomClusterPage.nameNsDescription().name().set(this.clusterName);
    createCustomClusterPage.clusterConfigurationTabs().clickTabWithSelector('[data-testid="btn-registry"]');
    createCustomClusterPage.registries().clickShowAdvanced();

    const mirrors = createCustomClusterPage.registries().registryMirrors();

    createCustomClusterPage.resourceDetail().createEditView().createButton().expectToBeEnabled();

    mirrors.addRegistryMirrorEndpoints(0, 'https://mirror.example.com:5000');

    mirrors.registryMirrorHost(0).getAttributeValue('aria-required').should('eq', 'true');
    mirrors.registryMirrorHost(0).getAttributeValue('aria-invalid').should('eq', 'true');
    createCustomClusterPage.resourceDetail().createEditView().createButton().expectToBeDisabled();

    mirrors.addRegistryMirrorHost(0, registryHost);

    mirrors.registryMirrorHost(0).getAttributeValue('aria-invalid').should('be.undefined');
    createCustomClusterPage.resourceDetail().createEditView().createButton().expectToBeEnabled();
  });
});
