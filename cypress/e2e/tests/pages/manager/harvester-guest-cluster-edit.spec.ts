import ClusterManagerListPagePo from '@/cypress/e2e/po/pages/cluster-manager/cluster-manager-list.po';
import ClusterManagerEditGenericPagePo from '@/cypress/e2e/po/edit/provisioning.cattle.io.cluster/edit/cluster-edit-generic.po';
import HomePagePo from '@/cypress/e2e/po/pages/home.po';
import { HARVESTER_GUEST, harvesterGuestMgmtCluster, harvesterGuestProvCluster, interceptHarvesterGuestCluster } from '@/cypress/e2e/blueprints/manager/harvester-guest-cluster-mocks';

describe('Harvester guest cluster edit', { tags: ['@manager', '@adminUser'] }, () => {
  const clusterList = new ClusterManagerListPagePo();
  const editCluster = new ClusterManagerEditGenericPagePo('_', HARVESTER_GUEST.name);

  beforeEach(() => {
    ClusterManagerListPagePo.supplementListRequests(harvesterGuestProvCluster, harvesterGuestMgmtCluster);
    interceptHarvesterGuestCluster();

    cy.login();
    HomePagePo.goTo();
    ClusterManagerListPagePo.navTo();
    clusterList.waitForPage();

    clusterList.editCluster(HARVESTER_GUEST.name);
    editCluster.waitForPage('mode=edit');
  });

  it('keeps the user signed in and shows the Harvester error when Harvester rejects the kubeconfig request on upgrade', () => {
    cy.intercept({ method: 'POST', pathname: `/k8s/clusters/${ HARVESTER_GUEST.harvesterClusterId }/v1/harvester/kubeconfig` }, {
      statusCode: 401,
      headers:    { 'content-type': 'text/plain; charset=utf-8' },
      body:       'Unauthorized',
    }).as('harvesterKubeconfig');
    cy.intercept({ method: 'POST', pathname: '/v1/logout' }, { statusCode: 200, body: {} }).as('logout');
    cy.intercept({ method: 'PUT', pathname: `/v1/provisioning.cattle.io.clusters/${ HARVESTER_GUEST.namespace }/${ HARVESTER_GUEST.name }` }, (req) => req.reply({ statusCode: 200, body: req.body })).as('saveCluster');

    editCluster.basicsTab().kubernetesVersions().toggle();
    editCluster.basicsTab().kubernetesVersions().clickOption(1);
    editCluster.basicsTab().kubernetesVersions().self().should('not.contain', HARVESTER_GUEST.kubernetesVersion);

    editCluster.save();

    cy.wait('@harvesterKubeconfig');
    editCluster.resourceDetail().createEditView().errorBanner().should('contain', 'Error generating Harvester kubeconfig secret: Unauthorized');
    editCluster.waitForPage('mode=edit');
    cy.get('@logout.all').should('have.length', 0);
    cy.get('@saveCluster.all').should('have.length', 0);
  });
});
