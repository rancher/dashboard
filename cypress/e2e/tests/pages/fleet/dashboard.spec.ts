import { FleetDashboardListPagePo } from '@/cypress/e2e/po/pages/fleet/fleet-dashboard.po';
import { FleetApplicationCreatePo, FleetGitRepoCreateEditPo } from '~/cypress/e2e/po/pages/fleet/fleet.cattle.io.application.po';
import BurgerMenuPo from '@/cypress/e2e/po/side-bars/burger-side-menu.po';
import { gitRepoTargetAllClustersRequest } from '@/cypress/e2e/blueprints/fleet/gitrepos';
import FleetApplicationDetailsPo from '@/cypress/e2e/po/detail/fleet/fleet.cattle.io.application.po';
import { qase } from '@/cypress/support/qase';
import { LONG_TIMEOUT_OPT } from '@/cypress/support/utils/timeouts';

describe('Fleet Dashboard', { tags: ['@fleet', '@adminUser', '@jenkins'] }, () => {
  const fleetDashboardPage = new FleetDashboardListPagePo('_');
  const appBundleCreatePage = new FleetApplicationCreatePo();
  const gitRepoCreatePage = new FleetGitRepoCreateEditPo();

  let repoName;
  const gitRepoUrl = 'https://github.com/rancher/fleet-test-data';
  const branch = 'master';
  const paths = 'qa-test-apps/nginx-app';
  const localWorkspace = 'fleet-local';
  let removeGitRepo = false;
  const reposToDelete = [];

  const appBundleId = () => `${ localWorkspace }/${ repoName }`;

  beforeEach(() => {
    cy.login();
    cy.createE2EResourceName('git-repo').then((name) => {
      repoName = name;
    });
  });

  qase(9705, it('Has the correct title', () => {
    fleetDashboardPage.goTo();
    fleetDashboardPage.waitForPage();

    fleetDashboardPage.emptyState().should('be.visible');

    cy.getRancherVersion().then((version) => {
      const expectedTitle = version.RancherPrime === 'true' ? 'Rancher Prime - Continuous Delivery - Dashboard' : 'Rancher Community - Continuous Delivery - Dashboard';

      cy.title().should('eq', expectedTitle);
    });
  }));

  qase(6561, it('Create App Bundle in the empty dashboard takes you to the correct page', () => {
    fleetDashboardPage.goTo();
    fleetDashboardPage.waitForPage();

    fleetDashboardPage.emptyState().should('be.visible');
    fleetDashboardPage.emptyStateCreateButton().click();

    appBundleCreatePage.waitForPage();
    appBundleCreatePage.createGitRepo();

    gitRepoCreatePage.waitForPage();
    gitRepoCreatePage.mastheadTitle().then((title) => {
      expect(title.replace(/\s+/g, ' ')).to.contain('App Bundle: Create');
    });
  }));

  qase(9706, it('Should show a workspace with the state of its app bundles', () => {
    cy.createRancherResource('v1', 'fleet.cattle.io.gitrepos', gitRepoTargetAllClustersRequest(localWorkspace, repoName, gitRepoUrl, branch, paths)).then(() => {
      removeGitRepo = true;
      reposToDelete.push(appBundleId());
    });

    fleetDashboardPage.goTo();
    fleetDashboardPage.waitForPage();

    BurgerMenuPo.checkIfMenuItemLinkIsHighlighted('Continuous Delivery');

    fleetDashboardPage.viewMenuButton().should('be.visible');

    const workspace = fleetDashboardPage.workspace(localWorkspace);

    workspace.toggle().should('be.visible');
    // Fleet takes a while to deploy it, and it is ready only then
    workspace.badge('success', LONG_TIMEOUT_OPT).should('contain.text', '1');
    workspace.counts().should('contain.text', '1 cluster');
  }));

  qase(9707, it('Should show the app bundles of a workspace when it is expanded', () => {
    fleetDashboardPage.goTo();
    fleetDashboardPage.waitForPage();

    const workspace = fleetDashboardPage.workspace(localWorkspace);

    // Everything in it is ready, so it starts collapsed
    workspace.toggle().should('have.attr', 'aria-expanded', 'false');
    workspace.toggle().click();
    workspace.toggle().should('have.attr', 'aria-expanded', 'true');

    workspace.createButton().should('be.visible');
    workspace.bucketToggle('ready').should('contain.text', 'Ready');
    workspace.bucketToggle('ready').should('have.attr', 'aria-expanded', 'false');
    workspace.bucketToggle('ready').click();

    workspace.card(appBundleId()).should('be.visible');
  }));

  qase(9708, it('Should filter the app bundles', () => {
    fleetDashboardPage.goTo();
    fleetDashboardPage.waitForPage();

    const workspace = fleetDashboardPage.workspace(localWorkspace);

    // A state badge filters to that workspace and state, and shows them
    workspace.badge('success').click();
    fleetDashboardPage.query().should('contain.text', `workspace:${ localWorkspace }`);
    workspace.card(appBundleId()).should('be.visible');

    fleetDashboardPage.filter('type:HelmOp');
    fleetDashboardPage.noMatches().should('be.visible');

    fleetDashboardPage.clearFilterButton().click();
    workspace.self().should('be.visible');
  }));

  qase(9709, it('Should change the layout', () => {
    fleetDashboardPage.goTo();
    fleetDashboardPage.waitForPage();

    const workspace = fleetDashboardPage.workspace(localWorkspace);

    workspace.toggle().click();
    workspace.bucketToggle('ready').click();
    workspace.card(appBundleId()).should('be.visible');

    fleetDashboardPage.setLayout('list');

    workspace.card(appBundleId()).should('not.exist');
    workspace.list('ready').should('be.visible').and('contain.text', repoName);

    fleetDashboardPage.setLayout('cards');
    workspace.card(appBundleId()).should('be.visible');
  }));

  qase(9710, it('Should open the details of an app bundle', () => {
    fleetDashboardPage.goTo();
    fleetDashboardPage.waitForPage();

    const workspace = fleetDashboardPage.workspace(localWorkspace);

    workspace.toggle().click();
    workspace.bucketToggle('ready').click();
    workspace.cardTitle(appBundleId()).click();

    fleetDashboardPage.details().should('be.visible');
    fleetDashboardPage.detailsLink().should('contain.text', repoName);
    fleetDashboardPage.detailsClusters().should('contain.text', 'local');
  }));

  qase(9711, it('Should navigate to App Bundles details page from Fleet Dashboard', () => {
    const appDetails = new FleetApplicationDetailsPo(localWorkspace, repoName, 'fleet.cattle.io.gitrepo');

    fleetDashboardPage.goTo();
    fleetDashboardPage.waitForPage();

    const workspace = fleetDashboardPage.workspace(localWorkspace);

    workspace.toggle().click();
    workspace.bucketToggle('ready').click();
    workspace.cardTitle(appBundleId()).click();

    fleetDashboardPage.details().should('be.visible');
    fleetDashboardPage.detailsLink().click();

    appDetails.waitForPage(null, 'bundles');
  }));

  after(() => {
    if (removeGitRepo) {
      reposToDelete.forEach((r) => cy.deleteRancherResource('v1', 'fleet.cattle.io.gitrepo', r));
    }
  });
});
