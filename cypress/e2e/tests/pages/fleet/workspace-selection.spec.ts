import { FleetApplicationListPagePo } from '@/cypress/e2e/po/pages/fleet/fleet.cattle.io.application.po';
import HomePagePo from '@/cypress/e2e/po/pages/home.po';
import { HeaderPo } from '@/cypress/e2e/po/components/header.po';
import { FleetWorkspaceListPagePo } from '@/cypress/e2e/po/pages/fleet/fleet.cattle.io.fleetworkspace.po';
import { FleetDashboardListPagePo } from '@/cypress/e2e/po/pages/fleet/fleet-dashboard.po';
import ProductNavPo from '@/cypress/e2e/po/side-bars/product-side-nav.po';
import PromptRemove from '@/cypress/e2e/po/prompts/promptRemove.po';
import { FLEET_DEFAULT_WORKSPACE } from '@/cypress/e2e/blueprints/fleet/gitrepos';
import { FleetClusterGroupsListPagePo } from '@/cypress/e2e/po/pages/fleet/fleet.cattle.io.clustergroup.po';
import { ALL_WORKSPACES } from '@/cypress/e2e/po/components/workspace-switcher.po';

const defaultWorkspace = FLEET_DEFAULT_WORKSPACE;

describe('Fleet workspace selection', { tags: ['@fleet', '@adminUser'] }, () => {
  const appBundlesPage = new FleetApplicationListPagePo();
  const fleetDashboardPage = new FleetDashboardListPagePo('_');
  const homePage = new HomePagePo();
  const headerPo = new HeaderPo();

  let workspace = '';
  let workspaceCount = 0;
  let clusterGroups: string[] = [];

  // A preference write is a queued get-before-set against a document shared by every preference, so
  // seeing a PUT go by is not proof that ours landed - the next step can race our own write.
  // `should('eq', true)` is load bearing: the helper resolves false when it gives up, so without it a
  // wait that never matches would pass silently and take the race back.
  const expectStoredWorkspaces = (value: string[]) => cy.waitForRancherResource(
    'v1', 'userpreferences', '',
    (resp: Cypress.Response<any>) => resp?.status === 200 && Cypress._.isEqual(JSON.parse(resp?.body?.data?.[0]?.data?.workspaces || 'null'), value),
    20, { failOnStatusCode: false }
  ).should('eq', true);

  // The switcher is filled from the fleetworkspaces collection, whose cache lags behind the single
  // resource: "it exists" is not yet "it can be picked", nor, after a delete, "it is gone".
  const expectWorkspaceListed = (value: string, listed: boolean) => cy.waitForRancherResource(
    'v1', 'management.cattle.io.fleetworkspaces', '',
    (resp: Cypress.Response<any>) => resp?.status === 200 && resp?.body?.data?.some((ws: any) => ws.id === value) === listed,
    20, { failOnStatusCode: false }
  ).should('eq', true);

  const navToAppBundles = () => {
    FleetDashboardListPagePo.navTo();
    fleetDashboardPage.waitForPage();
    new ProductNavPo().navToSideMenuEntryByLabel('App Bundles');
    appBundlesPage.waitForPage();
  };

  beforeEach(() => {
    cy.login();

    // A name of its own per test (retries included): the last test's workspace namespace is still
    // terminating, and anything created in it under the same name is refused
    cy.createFleetWorkspace(`fleet-workspace-selection-${ ++workspaceCount }`, undefined, true, { createNameOptions: { prefixContext: true } }).then((resp: Cypress.Response<any>) => {
      workspace = resp.body.id;

      expectWorkspaceListed(workspace, true);
    });
  });

  it('should restore the selected workspace after a page reload', () => {
    appBundlesPage.goTo();
    appBundlesPage.waitForPage();

    cy.intercept('PUT', '/v1/userpreferences/*').as('workspacePreference');
    headerPo.selectWorkspace(workspace);
    cy.wait('@workspacePreference');

    expectStoredWorkspaces([workspace]);

    // The switcher renders from the workspace list, and waiting for the page is not waiting for
    // that request: assert too early and the selection still reads as the default with the options
    // empty. Wait for the list the switcher is filled from.
    cy.intercept('GET', '/v1/management.cattle.io.fleetworkspaces*').as('workspaceList');
    cy.reload();
    appBundlesPage.waitForPage();
    cy.wait('@workspaceList');
    headerPo.checkCurrentWorkspace(workspace);

    // Leave the stored preference on the default, so the next test does not start out pointing at the
    // workspace afterEach is about to delete - and wait for it, or the reset is not one.
    headerPo.selectWorkspace(defaultWorkspace);
    expectStoredWorkspaces([defaultWorkspace]);
  });

  it('should select the default workspace when the selected one is removed while the user is elsewhere', () => {
    appBundlesPage.goTo();
    appBundlesPage.waitForPage();

    cy.intercept('PUT', '/v1/userpreferences/*').as('workspacePreference');
    headerPo.selectWorkspace(workspace);
    cy.wait('@workspacePreference');
    expectStoredWorkspaces([workspace]);

    HomePagePo.goTo();
    homePage.waitForPage();

    cy.deleteRancherResource('v3', 'fleetworkspaces', workspace);
    expectWorkspaceListed(workspace, false);

    navToAppBundles();

    headerPo.checkCurrentWorkspace(defaultWorkspace);
    headerPo.workspaceSwitcher().self().should('not.contain.text', workspace);
  });

  it('should not keep a workspace that was deleted from the workspaces list', () => {
    const fleetWorkspacesListPage = new FleetWorkspaceListPagePo();

    appBundlesPage.goTo();
    appBundlesPage.waitForPage();

    cy.intercept('PUT', '/v1/userpreferences/*').as('workspacePreference');
    headerPo.selectWorkspace(workspace);
    cy.wait('@workspacePreference');
    expectStoredWorkspaces([workspace]);

    FleetWorkspaceListPagePo.navTo();
    fleetWorkspacesListPage.waitForPage();
    fleetWorkspacesListPage.list().resourceTable().sortableTable()
      .noRowsShouldNotExist();
    fleetWorkspacesListPage.list().actionMenu(workspace).getMenuItem('Delete')
      .click();

    const promptRemove = new PromptRemove();

    cy.intercept('DELETE', `/v3/fleetWorkspaces/${ workspace }`).as('deleteWorkspace');
    promptRemove.confirmField().set(workspace);
    promptRemove.remove();
    cy.wait('@deleteWorkspace');
    expectWorkspaceListed(workspace, false);

    navToAppBundles();

    headerPo.checkCurrentWorkspace(defaultWorkspace);
    headerPo.workspaceSwitcher().self().should('not.contain.text', workspace);
  });

  describe('with a cluster group in each workspace', () => {
    const clusterGroupsPage = new FleetClusterGroupsListPagePo();
    const table = () => clusterGroupsPage.list().resourceTable().sortableTable();
    let defaultGroup = '';
    let workspaceGroup = '';

    const createClusterGroup = (namespace: string, name: string) => cy.createRancherResource('v1', 'fleet.cattle.io.clustergroups', {
      type:     'fleet.cattle.io.clustergroup',
      metadata: { name, namespace },
      spec:     { selector: { matchLabels: { env: 'e2e' } } },
    }).then(() => clusterGroups.push(`${ namespace }/${ name }`));

    beforeEach(() => {
      cy.createE2EResourceName('ws-selection-default').then((name) => {
        defaultGroup = name;
        createClusterGroup(defaultWorkspace, name);
      });
      cy.createE2EResourceName('ws-selection-other').then((name) => {
        workspaceGroup = name;
        createClusterGroup(workspace, name);
      });

      FleetClusterGroupsListPagePo.goTo('_');
      clusterGroupsPage.waitForPage();
    });

    it('should list the resources of several workspaces, with a Workspace column, and keep them after a reload', () => {
      headerPo.selectWorkspace(workspace);
      table().rowElementWithName(workspaceGroup).should('exist');
      table().rowElementWithName(defaultGroup).should('not.exist');
      table().tableHeaderRow().self().should('not.contain', 'Workspace');

      cy.intercept('PUT', '/v1/userpreferences/*').as('workspacePreference');
      headerPo.workspaceSwitcher().select(workspace, defaultWorkspace);
      cy.wait('@workspacePreference');
      headerPo.workspaceSwitcher().checkSelected(workspace, defaultWorkspace);
      expectStoredWorkspaces([workspace, defaultWorkspace]);

      table().tableHeaderRow().self().should('contain', 'Workspace');
      table().rowElementWithName(workspaceGroup).should('contain', workspace);
      table().rowElementWithName(defaultGroup).should('contain', defaultWorkspace);

      cy.intercept('GET', '/v1/management.cattle.io.fleetworkspaces*').as('workspaceList');
      cy.reload();
      clusterGroupsPage.waitForPage();
      cy.wait('@workspaceList');
      headerPo.workspaceSwitcher().checkSelected(workspace, defaultWorkspace);
      table().rowElementWithName(workspaceGroup).should('exist');
      table().rowElementWithName(defaultGroup).should('exist');

      headerPo.workspaceSwitcher().select(ALL_WORKSPACES);
      headerPo.workspaceSwitcher().checkSelected(ALL_WORKSPACES);
      expectStoredWorkspaces([]);
      table().tableHeaderRow().self().should('contain', 'Workspace');
      table().rowElementWithName(workspaceGroup).should('exist');
      table().rowElementWithName(defaultGroup).should('exist');

      headerPo.selectWorkspace(defaultWorkspace);
      expectStoredWorkspaces([defaultWorkspace]);
    });

    it('should open with the w key, search the workspaces and clear the selection', () => {
      headerPo.selectWorkspace(defaultWorkspace);

      cy.get('body').type('w');
      headerPo.workspaceSwitcher().getOptions().should('be.visible');
      headerPo.workspaceSwitcher().self().find('.ns-filter-input').type(workspace);
      headerPo.workspaceSwitcher().getOptions().find('[role="option"]').should('have.length', 1)
        .and('contain', workspace);
      headerPo.workspaceSwitcher().self().find('.ns-filter-input').type('{enter}');
      headerPo.workspaceSwitcher().checkSelected(defaultWorkspace, workspace);
      table().rowElementWithName(workspaceGroup).should('exist');

      headerPo.workspaceSwitcher().self().find('.ns-clear').click();
      headerPo.workspaceSwitcher().close();
      headerPo.workspaceSwitcher().checkSelected(ALL_WORKSPACES);
      expectStoredWorkspaces([]);

      headerPo.selectWorkspace(defaultWorkspace);
      expectStoredWorkspaces([defaultWorkspace]);
    });

    it('should restore the single workspace an older version saved', () => {
      cy.setUserPreference({ workspace, workspaces: 'null' });
      cy.reload();
      clusterGroupsPage.waitForPage();

      headerPo.checkCurrentWorkspace(workspace);
      table().rowElementWithName(workspaceGroup).should('exist');
      table().rowElementWithName(defaultGroup).should('not.exist');

      headerPo.selectWorkspace(defaultWorkspace);
      expectStoredWorkspaces([defaultWorkspace]);
    });
  });

  afterEach(() => {
    clusterGroups.forEach((id) => cy.deleteRancherResource('v1', 'fleet.cattle.io.clustergroups', id, false));
    clusterGroups = [];
    cy.deleteRancherResource('v3', 'fleetworkspaces', workspace, false);
  });
});
