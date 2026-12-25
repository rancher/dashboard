import HomePagePo from '@/cypress/e2e/po/pages/home.po';
import ClusterManagerListPagePo from '@/cypress/e2e/po/pages/cluster-manager/cluster-manager-list.po';
import ClusterManagerCreateRke2AzurePagePo from '@/cypress/e2e/po/edit/provisioning.cattle.io.cluster/create/cluster-create-rke2-azure.po';
import ClusterManagerDetailRke2AzurePagePo from '@/cypress/e2e/po/detail/provisioning.cattle.io.cluster/cluster-detail-rke2-azure.po';
import PromptRemove from '@/cypress/e2e/po/prompts/promptRemove.po';
import LoadingPo from '@/cypress/e2e/po/components/loading.po';
import TabbedPo from '@/cypress/e2e/po/components/tabbed.po';
import { LONG_TIMEOUT_OPT, MEDIUM_TIMEOUT_OPT, VERY_LONG_TIMEOUT_OPT } from '@/cypress/support/utils/timeouts';
import { qase } from '@/cypress/support/qase';

// will only run this in jenkins pipeline where cloud credentials are stored
describe('Deploy RKE2 cluster using node driver on Azure', { testIsolation: false, tags: ['@manager', '@adminUser', '@standardUser', '@jenkins', '@provisioning', '@azureRKE2'] }, () => {
  const clusterList = new ClusterManagerListPagePo();
  let removeCloudCred = false;
  let cloudcredentialId = '';
  let k8sVersion = '';
  let clusterId = '';

  before(() => {
    cy.login();
    HomePagePo.goTo();

    // clean up azure cloud credentials
    cy.getRancherResource('v3', 'cloudcredentials', null, null).then((resp: Cypress.Response<any>) => {
      const body = resp.body;

      if (body.pagination['total'] > 0) {
        body.data.forEach((item: any) => {
          if (item.azurecredentialConfig) {
            const id = item.id;

            cy.deleteRancherResource('v3', 'cloudcredentials', id);
          } else {
            cy.log('There are no existing azure cloud credentials to delete');
          }
        });
      }
    });
  });

  beforeEach(() => {
    cy.createE2EResourceName('rke2azure').as('rke2AzureClusterName');
    cy.createE2EResourceName('azurecloudcredential').as('azureCloudCredentialName');
  });

  qase(7401, it('can not create an Azure RKE2 cluster if invalid Azure credentials are provided', function() {
    const createRKE2ClusterPage = new ClusterManagerCreateRke2AzurePagePo();
    const cloudCredForm = createRKE2ClusterPage.cloudCredentialsForm();

    cy.intercept('GET', '/v1-rke2-release/releases').as('getRke2Releases');

    // create cluster
    ClusterManagerListPagePo.navTo();
    clusterList.waitForPage();
    clusterList.createCluster();
    createRKE2ClusterPage.selectCreate(1);
    createRKE2ClusterPage.rke2PageTitle().should('include', 'Create Azure');
    createRKE2ClusterPage.waitForPage('type=azure&rkeType=rke2');

    // create Azure cloud credential
    cloudCredForm.saveButton().expectToBeDisabled();
    cloudCredForm.nameNsDescription().name().set(this.azureCloudCredentialName);
    cloudCredForm.environment().toggle();
    cloudCredForm.environment().clickOptionWithLabel('AzurePublicCloud');
    cloudCredForm.subscriptionId().set('bad');
    cloudCredForm.clientId().set('bad', true);
    cloudCredForm.clientSecret().set('bad', true);
    cloudCredForm.saveButton().expectToBeEnabled();

    // wait for the api call to test credentials
    // verify it returns an error
    cloudCredForm.saveCreateForm().cruResource().saveAndWaitForRequests('POST', '/meta/aksCheckCredentials').then((req) => {
      expect(req.response?.statusCode).to.equal(400);
    });

    // verify that the error is shown
    createRKE2ClusterPage.errorsBanner().checkExists();

    // verify that the rke2 provisioning form is not shown
    createRKE2ClusterPage.nameNsDescription().description().checkNotVisible();
  }));

  qase(5602, it('can create a RKE2 cluster using Azure cloud provider', function() {
    const createRKE2ClusterPage = new ClusterManagerCreateRke2AzurePagePo();
    const cloudCredForm = createRKE2ClusterPage.cloudCredentialsForm();

    cy.intercept('GET', '/v1-rke2-release/releases').as('getRke2Releases');

    // create cluster
    ClusterManagerListPagePo.navTo();
    clusterList.waitForPage();
    clusterList.createCluster();
    createRKE2ClusterPage.selectCreate(1);
    createRKE2ClusterPage.rke2PageTitle().should('include', 'Create Azure');
    createRKE2ClusterPage.waitForPage('type=azure&rkeType=rke2');

    // create Azure cloud credential
    cloudCredForm.saveButton().expectToBeDisabled();
    cloudCredForm.nameNsDescription().name().set(this.azureCloudCredentialName);
    cloudCredForm.environment().toggle();
    cloudCredForm.environment().clickOptionWithLabel('AzurePublicCloud');
    cy.env(['azureSubscriptionId', 'azureClientId', 'azureClientSecret']).then(({ azureSubscriptionId, azureClientId, azureClientSecret }) => {
      cloudCredForm.subscriptionId().set(azureSubscriptionId);
      cloudCredForm.clientId().set(azureClientId, true);
      cloudCredForm.clientSecret().set(azureClientSecret, true);
    });
    cloudCredForm.saveButton().expectToBeEnabled();
    cloudCredForm.saveCreateForm().cruResource().saveAndWaitForRequests('POST', '/v3/cloudcredentials').then((req) => {
      expect(req.response?.statusCode).to.equal(201);
      cloudcredentialId = req.response?.body.id;
      removeCloudCred = true;
    });

    const loadingPo = new LoadingPo('.loading-indicator');

    loadingPo.checkNotExists();
    createRKE2ClusterPage.waitForPage('type=azure&rkeType=rke2', 'basic');
    createRKE2ClusterPage.nameNsDescription().name().set(this.rke2AzureClusterName);
    createRKE2ClusterPage.nameNsDescription().description().set(`${ this.rke2AzureClusterName }-description`);

    // validate pool name and pool quantity inputs
    // pool name is required
    createRKE2ClusterPage.machinePoolTab().poolName().clear();
    createRKE2ClusterPage.resourceDetail().createEditView().saveButtonPo().expectToBeDisabled();
    createRKE2ClusterPage.machinePoolTab().poolName().set('pool1');
    createRKE2ClusterPage.resourceDetail().createEditView().saveButtonPo().expectToBeEnabled();
    // pool quantity should be a number
    createRKE2ClusterPage.machinePoolTab().poolQuantity().set('abc');
    createRKE2ClusterPage.resourceDetail().createEditView().saveButtonPo().expectToBeDisabled();
    createRKE2ClusterPage.machinePoolTab().poolQuantity().set('1');
    createRKE2ClusterPage.resourceDetail().createEditView().saveButtonPo().expectToBeEnabled();
    // pool quantity should not be negative
    createRKE2ClusterPage.machinePoolTab().poolQuantity().set('-1');
    createRKE2ClusterPage.resourceDetail().createEditView().saveButtonPo().expectToBeDisabled();
    createRKE2ClusterPage.machinePoolTab().poolQuantity().set('1');
    createRKE2ClusterPage.resourceDetail().createEditView().saveButtonPo().expectToBeEnabled();

    // Get latest kubernetes version
    cy.wait('@getRke2Releases').then(({ response }) => {
      expect(response.statusCode).to.eq(200);
      const length = response.body.data.length - 1;

      k8sVersion = response.body.data[length].id;
      cy.wrap(k8sVersion).as('k8sVersion');
    });

    cy.get<string>('@k8sVersion').then((version) => {
      createRKE2ClusterPage.basicsTab().kubernetesVersions().toggle();
      createRKE2ClusterPage.basicsTab().kubernetesVersions().clickOptionWithLabel(version);

      cy.intercept('POST', 'v1/provisioning.cattle.io.clusters').as('createRke2Cluster');
      createRKE2ClusterPage.create();
      cy.wait('@createRke2Cluster').then(function({ response }) {
        expect(response?.statusCode).to.eq(201);
        expect(response?.body).to.have.property('kind', 'Cluster');
        expect(response?.body.metadata).to.have.property('name', this.rke2AzureClusterName);
        expect(response?.body.spec).to.have.property('kubernetesVersion', version);
        clusterId = response?.body.id;
      });
      clusterList.waitForPage();
      clusterList.list().state(this.rke2AzureClusterName).should('be.visible')
        .and(($el) => {
          const status = $el.text().trim();

          expect(['Reconciling', 'Updating']).to.include(status);
        });
    });
  }));

  qase(5603, it('can see details of cluster in cluster list', function() {
    ClusterManagerListPagePo.navTo();
    clusterList.waitForPage();

    // check states: the cluster may already be Active by the time we get here
    clusterList.list().state(this.rke2AzureClusterName).should(($el) => {
      expect(['Updating', 'Active']).to.include($el.text().trim());
    });
    clusterList.list().state(this.rke2AzureClusterName).contains('Active', VERY_LONG_TIMEOUT_OPT);

    // check k8s version
    clusterList.list().version(this.rke2AzureClusterName).then((el) => {
      expect(el.text().trim()).contains(k8sVersion);
    });

    // check provider
    clusterList.list().provider(this.rke2AzureClusterName).should('contain.text', 'Azure');
    clusterList.list().providerSubType(this.rke2AzureClusterName).should('contain.text', 'RKE2');

    // check machines
    clusterList.list().machines(this.rke2AzureClusterName).should('contain.text', '1');
  }));

  qase(5604, it('cluster details page', function() {
    const clusterDetails = new ClusterManagerDetailRke2AzurePagePo(undefined, this.rke2AzureClusterName);
    const tabbedPo = new TabbedPo('[data-testid="tabbed-block"]');

    ClusterManagerListPagePo.navTo();
    clusterList.waitForPage();

    // check cluster details page > machine pools
    clusterList.list().name(this.rke2AzureClusterName).click();
    clusterDetails.waitForPage(null, 'machine-pools');
    clusterDetails.resourceDetail().title().should('contain', this.rke2AzureClusterName);
    clusterDetails.poolsList('machine').details(`${ this.rke2AzureClusterName }-pool1-`, 1).should('contain', 'Running');

    // check cluster details page > recent events
    ClusterManagerListPagePo.navTo();
    clusterList.waitForPage();
    clusterList.goToDetailsPage(this.rke2AzureClusterName, '.cluster-link a');
    clusterDetails.waitForPage(null, 'machine-pools', MEDIUM_TIMEOUT_OPT);
    clusterDetails.selectTab(tabbedPo, '[data-testid="btn-events"]');
    clusterDetails.waitForPage(null, 'events');
    clusterDetails.recentEventsList().checkTableIsEmpty();
  }));

  qase(5605, it('can create snapshot', function() {
    const clusterDetails = new ClusterManagerDetailRke2AzurePagePo(undefined, this.rke2AzureClusterName);
    const tabbedPo = new TabbedPo('[data-testid="tabbed-block"]');

    // check cluster details page > snapshots
    ClusterManagerListPagePo.navTo();
    clusterList.waitForPage();
    clusterList.goToDetailsPage(this.rke2AzureClusterName, '.cluster-link a');
    clusterDetails.waitForPage(null, 'machine-pools');
    clusterDetails.selectTab(tabbedPo, '[data-testid="btn-snapshots"]');
    clusterDetails.waitForPage(null, 'snapshots');
    clusterDetails.snapshotsList().checkTableIsEmpty();

    // create on demand snapshot
    clusterDetails.snapshotsList().clickOnSnapshotNow();

    // wait for cluster to be active
    ClusterManagerListPagePo.navTo();
    clusterList.waitForPage();
    clusterList.list().state(this.rke2AzureClusterName).should('contain.text', 'Updating');
    clusterList.list().state(this.rke2AzureClusterName).contains('Active', VERY_LONG_TIMEOUT_OPT);

    // check snapshot exist
    clusterList.goToDetailsPage(this.rke2AzureClusterName, '.cluster-link a');
    clusterDetails.waitForPage(null, 'machine-pools');
    clusterDetails.selectTab(tabbedPo, '[data-testid="btn-snapshots"]');
    clusterDetails.waitForPage(null, 'snapshots');
    clusterDetails.snapshotsList().checkSnapshotExist(`on-demand-${ this.rke2AzureClusterName }`, VERY_LONG_TIMEOUT_OPT);
  }));

  qase(5606, it('can delete an Azure RKE2 cluster', function() {
    ClusterManagerListPagePo.navTo();
    clusterList.waitForPage();
    cy.intercept('DELETE', `/v1/provisioning.cattle.io.clusters/fleet-default/${ this.rke2AzureClusterName }`).as('deleteRke2Cluster');
    // the list can take a while to show the cluster after navigating
    clusterList.sortableTable().rowElementWithName(this.rke2AzureClusterName, LONG_TIMEOUT_OPT).should('be.visible');
    clusterList.list().actionMenu(this.rke2AzureClusterName).getMenuItem('Delete').click();

    const promptRemove = new PromptRemove();

    promptRemove.confirm(this.rke2AzureClusterName);
    promptRemove.remove();
    cy.wait('@deleteRke2Cluster').its('response.statusCode').should('eq', 200);

    clusterList.waitForPage();
    // state can still read 'Reconciling' briefly before it flips to 'Removing'
    clusterList.list().state(this.rke2AzureClusterName).should(($el) => {
      expect(['Reconciling', 'Removing']).to.include($el.text().trim());
    });
    clusterList.sortableTable().rowElements(VERY_LONG_TIMEOUT_OPT).should(($rows) => {
      const tableText = Cypress.$.makeArray<any>($rows).map((row) => row.innerText).join(' ');

      expect(tableText).to.not.contain(this.rke2AzureClusterName);
    });
  }));

  after('clean up', () => {
    // delete cluster: needed here in case the delete test fails
    cy.deleteRancherResource('v1', 'provisioning.cattle.io.clusters', clusterId, false);
    if (removeCloudCred) {
      //  delete cloud cred
      // the cluster delete is async: wait until it is gone, otherwise the cloud credential is still "referenced" and delete returns 422
      cy.waitForRancherResource('v1', 'provisioning.cattle.io.clusters', clusterId, (resp) => resp.status === 404, 200, { failOnStatusCode: false });
      cy.deleteRancherResource('v3', 'cloudCredentials', cloudcredentialId, false);
    }
  });
});
