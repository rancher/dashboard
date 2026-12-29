import ClusterDashboardPagePo from '@/cypress/e2e/po/pages/explorer/cluster-dashboard.po';
import { NamespaceFilterPo } from '@/cypress/e2e/po/components/namespace-filter.po';
import { WorkloadsPodsListPagePo } from '@/cypress/e2e/po/pages/explorer/workloads-pods.po';
import HomePagePo from '@/cypress/e2e/po/pages/home.po';

const namespacePicker = new NamespaceFilterPo();

describe('Namespace picker', { testIsolation: false }, () => {
  let removeProjectAndNs = false;
  let projectId: string;
  const projName = `project${ +new Date() }`;
  const nsName = `namespace${ +new Date() }`;

  before(() => {
    cy.login();
    HomePagePo.goTo();
  });

  beforeEach('set up', () => {
    HomePagePo.goTo();
    ClusterDashboardPagePo.navTo();

    // reset namespace picker to default state with proper wait
    namespacePicker.toggle();
    namespacePicker.clickOptionByLabelAndWaitForRequest('Only User Namespaces');
    namespacePicker.isChecked('Only User Namespaces');
    namespacePicker.closeDropdown();
  });

  it('can filter workloads by project/namespace from the picker dropdown', { tags: ['@explorer2', '@adminUser'] }, () => {
    // Verify 'Namespace: cattle-fleet-system' appears once when filtering by Namespace
    // Verify multiple namespaces within Project: System display when filtering by Project

    // group workloads by namespace - updateNamespaceFilter handles its own waiting internally
    cy.updateNamespaceFilter('local', 'metadata.namespace', '{"local":["all://user"]}');

    const workloadsPodPage = new WorkloadsPodsListPagePo('local');

    cy.intercept('GET', '/v1/pods?*').as('getPods');

    WorkloadsPodsListPagePo.navTo();
    workloadsPodPage.waitForPage();
    cy.wait('@getPods');

    // group by namespace
    workloadsPodPage.list().resourceTable().sortableTable().groupBy('Namespace');

    // Wait for the namespace picker to be ready before interacting with it
    namespacePicker.namespaceDropdown().should('be.visible');

    // Filter by Namespace: Select 'cattle-fleet-system'
    namespacePicker.toggle();
    // Wait for dropdown to open and options to be populated
    namespacePicker.getOptions().should('be.visible');
    namespacePicker.getOptions().find('#ns_cattle-fleet-system').should('exist');
    // Wait for the selection's userpreferences PUT to complete rather than asserting the
    // in-place checkmark, which is not reactive (it only refreshes on a fresh dropdown render
    // and races the async settle). The reactive filtered-table check below is the real proof.
    namespacePicker.clickOptionByLabelAndWaitForRequest('cattle-fleet-system');
    namespacePicker.closeDropdown();
    // Wait for dropdown to close completely before proceeding
    namespacePicker.self().should('be.visible');
    namespacePicker.getOptions().should('not.exist');

    // Wait for API call to complete and table to update after namespace filter change
    cy.wait('@getPods');
    workloadsPodPage.list().resourceTable().sortableTable().checkVisible();
    workloadsPodPage.list().resourceTable().sortableTable()
      .groupElementWithName('cattle-fleet-system')
      .scrollIntoView()
      .should('be.visible')
      .and('have.length', 1);

    // clear selection: from dropdown controller
    namespacePicker.toggle();
    // Wait for dropdown options to be available before interacting
    namespacePicker.getOptions().should('be.visible');
    // Use the clear-all control rather than the selected chip's close icon: on a page
    // that forces namespace filtering, the per-chip close icon is intentionally not
    // rendered while only one namespace is selected ("block removing the last
    // selection"), so `selectedValues().find('i')` finds nothing and flakes.
    // clearSelectionButtonAndWaitForRequest already waits for the clear's userpreferences PUT,
    // which re-applies the forced 'Only User Namespaces' default. Don't assert the non-reactive
    // checkmark here; the subsequent project selection + reactive table check below is the proof.
    namespacePicker.clearSelectionButtonAndWaitForRequest();

    // Filter by Project: Select 'Project: System'. Wait for its userpreferences PUT rather than
    // the non-reactive checkmark; the filtered-table assertion below verifies the selection took.
    namespacePicker.clickOptionByLabelAndWaitForRequest('Project: System');
    namespacePicker.closeDropdown();
    // Wait for dropdown to close completely
    namespacePicker.self().should('be.visible');
    namespacePicker.getOptions().should('not.exist');

    // Wait for API call to complete and table to update after project filter change
    cy.wait('@getPods');
    workloadsPodPage.list().resourceTable().sortableTable().checkVisible();
    workloadsPodPage.list().resourceTable().sortableTable().groupElementWithName('kube-system')
      .scrollIntoView()
      .should('be.visible');
    workloadsPodPage.list().resourceTable().sortableTable().groupElementWithName('cattle-fleet-system')
      .scrollIntoView()
      .should('be.visible');
  });

  it('can select only one of the top 3 namespace filters at a time', { tags: ['@explorer2', '@adminUser', '@standardUser'] }, () => {
    namespacePicker.toggle();

    // Select 'All Namespaces'
    namespacePicker.clickOptionByLabelAndWaitForRequest('All Namespaces');
    namespacePicker.isChecked('All Namespaces');
    namespacePicker.checkIcon().should('have.length', 1);

    // Select 'Only User Namespaces'
    namespacePicker.clickOptionByLabelAndWaitForRequest('Only User Namespaces');
    namespacePicker.isChecked('Only User Namespaces');
    namespacePicker.checkIcon().should('have.length', 1);

    // Select 'Only System Namespaces'
    namespacePicker.clickOptionByLabelAndWaitForRequest('Only System Namespaces');
    namespacePicker.isChecked('Only System Namespaces');
    namespacePicker.checkIcon().should('have.length', 1);
  });

  it('closes the menu with Escape after picking an option', { tags: ['@explorer2', '@adminUser', '@standardUser'] }, () => {
    namespacePicker.toggle();
    namespacePicker.menu().should('be.visible');
    namespacePicker.filterInput().should('be.focused');

    namespacePicker.clickOptionByLabelAndWaitForRequest('All Namespaces');
    namespacePicker.menu().should('be.visible');
    namespacePicker.filterInput().should('be.focused');

    cy.realPress('Escape');
    namespacePicker.menu().should('not.exist');
    namespacePicker.self().should('be.focused');
  });

  it('can select multiple projects/namespaces', { tags: ['@explorer2', '@adminUser'] }, () => {
    namespacePicker.toggle();

    // Select 'Project: Default'
    namespacePicker.clickOptionByLabelAndWaitForRequest('Project: Default');
    namespacePicker.isChecked('Project: Default');
    namespacePicker.checkIcon().should('have.length', 1);

    // Select 'default'
    namespacePicker.clickOptionByLabel('default');
    namespacePicker.isChecked('default');
    namespacePicker.checkIcon().should('have.length', 2);

    // Select 'Project: System'
    namespacePicker.clickOptionByLabelAndWaitForRequest('Project: System');
    namespacePicker.isChecked('Project: System');
    namespacePicker.checkIcon().should('have.length', 3);

    // Select 'cattle-fleet-clusters-system'
    namespacePicker.clickOptionByLabel('cattle-fleet-clusters-system');
    namespacePicker.isChecked('cattle-fleet-clusters-system');
    namespacePicker.checkIcon().should('have.length', 4);

    // Checks on dropdown controller: selected value displays, number of hidden selections display, tool top is available
    namespacePicker.selectedValues().find('.ns-value').should('have.length', 4);
    namespacePicker.selectedValues().find('.ns-value').contains('Project: Default').should('be.visible');
    namespacePicker.namespaceDropdown().find('.ns-more').should('contains.text', '+3');
    namespacePicker.closeDropdown();
    namespacePicker.selectedValues().realHover();
    namespacePicker.selectedValues().should('have.class', 'has-clean-tooltip');
    namespacePicker.moreOptionsSelected().realHover();
    namespacePicker.moreOptionsSelected().should('have.class', 'has-clean-tooltip');
  });

  it('keeps the selected project when reopened to add a namespace from another project', { tags: ['@explorer2', '@adminUser'] }, () => {
    namespacePicker.toggle();
    namespacePicker.clickOptionByLabelAndWaitForRequest('Project: Default');
    namespacePicker.closeDropdown();
    namespacePicker.getOptions().should('not.exist');
    namespacePicker.selectedValues().should('contain.text', 'Project: Default');

    namespacePicker.clickBesideCloseIcon(0, 'right');
    namespacePicker.isChecked('Project: Default');
    namespacePicker.clickOptionByLabelAndWaitForRequest('kube-system');

    namespacePicker.isChecked('Project: Default');
    namespacePicker.isChecked('kube-system');
    namespacePicker.checkIcon().should('have.length', 2);
  });

  it('removes a selection only from its close icon', { tags: ['@explorer2', '@adminUser', '@standardUser'] }, () => {
    namespacePicker.toggle();
    namespacePicker.clickOptionByLabelAndWaitForRequest('Project: Default');
    namespacePicker.closeDropdown();
    namespacePicker.getOptions().should('not.exist');

    namespacePicker.clickBesideCloseIcon(0, 'left');
    namespacePicker.isChecked('Project: Default');
    namespacePicker.closeDropdown();
    namespacePicker.getOptions().should('not.exist');

    namespacePicker.closeIcon(0).realClick();
    namespacePicker.isChecked('Only User Namespaces');
    namespacePicker.checkIcon().should('have.length', 1);
  });

  it('can deselect options', { tags: ['@explorer2', '@adminUser', '@standardUser'] }, () => {
    namespacePicker.toggle();

    // Select 'default' option
    namespacePicker.clickOptionByLabel('default');
    namespacePicker.isChecked('default');
    namespacePicker.checkIcon().should('have.length', 1);

    // clear selection from dropdown controller
    namespacePicker.selectedValues().find('i').trigger('click');

    // 'Only User Namespaces' option should be selected after clearing
    namespacePicker.isChecked('Only User Namespaces');
    namespacePicker.checkIcon().should('have.length', 1);

    // Select 'Project: Default' option
    namespacePicker.clickOptionByLabel('Project: Default');
    namespacePicker.isChecked('Project: Default');
    namespacePicker.checkIcon().should('have.length', 1);

    // clear selection from dropdown menu
    namespacePicker.clearSelectionButtonAndWaitForRequest();
    // 'Only User Namespaces' option should be selected after clearing (checkmark is not reactive and
    // the forced default is re-applied asynchronously, so reopen-and-recheck until it appears).
    namespacePicker.ensureOptionChecked('Only User Namespaces');
    namespacePicker.checkIcon().should('have.length', 1);
  });

  it('can filter after making a selection', { tags: ['@explorer2', '@adminUser', '@standardUser'] }, () => {
    namespacePicker.toggle();

    // Select 'Project: Default'
    namespacePicker.clickOptionByLabel('Project: Default');
    namespacePicker.isChecked('Project: Default');
    namespacePicker.checkIcon().should('have.length', 1);

    namespacePicker.searchByName('default');
    namespacePicker.getOptions().find('.ns-option').should('have.length.gte', 2);
  });

  it('can filter options by name', { tags: ['@explorer2', '@adminUser', '@standardUser'] }, () => {
    namespacePicker.toggle();

    // filter 'cattle-fleet'
    namespacePicker.searchByName('default');
    namespacePicker.getOptions().find('.ns-option').should('have.length.gte', 2);
    namespacePicker.clickOptionByLabel('Project: Default');
    namespacePicker.isChecked('Project: Default');
    namespacePicker.checkIcon().should('have.length', 1);

    // clear search
    namespacePicker.clearSearchFilter();
    namespacePicker.isChecked('Project: Default');
    namespacePicker.checkIcon().should('have.length', 1);

    // Reset: clear selection from dropdown menu
    namespacePicker.clearSelectionButtonAndWaitForRequest();
    namespacePicker.ensureOptionChecked('Only User Namespaces');
    namespacePicker.checkIcon().should('have.length', 1);
  });

  it('newly created project/namespace appears in namespace picker', { tags: ['@explorer2', '@adminUser'] }, () => {
    // get user id
    cy.getRancherResource('v1', 'ext.cattle.io.selfuser').then((resp: Cypress.Response<any>) => {
      const userId = resp.body.status.userID;

      // create project
      cy.createProject(projName, 'local', userId).then((resp: Cypress.Response<any>) => {
        projectId = resp.body.id.trim();

        // create ns
        cy.createNamespaceInProject(nsName, projectId);

        // check ns picker
        namespacePicker.toggle();
        cy.contains(projName).should('exist').scrollIntoView().and('be.visible');
        cy.contains(nsName).should('exist').scrollIntoView().and('be.visible');
        removeProjectAndNs = true;
      });
    });
  });

  it('deleted project/namespace gets removed from namespace picker', { tags: ['@explorer2', '@adminUser'] }, () => {
    const projNameToDelete = `project-to-delete${ +new Date() }`;
    const nsNameToDelete = `namespace-to-delete${ +new Date() }`;

    // get user id
    cy.getRancherResource('v1', 'ext.cattle.io.selfuser').then((resp: Cypress.Response<any>) => {
      const userId = resp.body.status.userID;

      // create project
      cy.createProject(projNameToDelete, 'local', userId).then((resp: Cypress.Response<any>) => {
        const projIdToDelete = resp.body.id.trim();

        // create ns
        cy.createNamespaceInProject(nsNameToDelete, projIdToDelete);

        // check ns picker
        namespacePicker.toggle();
        cy.contains(projNameToDelete).should('exist').scrollIntoView().and('be.visible');
        cy.contains(nsNameToDelete).should('exist').scrollIntoView().and('be.visible');

        // delete project and ns
        cy.deleteRancherResource('v1', 'namespaces', nsNameToDelete);
        cy.deleteRancherResource('v3', 'projects', projIdToDelete);

        // check ns picker
        namespacePicker.toggle();
        cy.contains(projNameToDelete, { timeout: 20000 }).should('not.exist');
        cy.contains(nsNameToDelete, { timeout: 20000 }).should('not.exist');
      });
    });
  });

  after('clean up', () => {
    cy.updateNamespaceFilter('local', 'none', '{"local":["all://user"]}', { delay: true });

    if (removeProjectAndNs) {
      // delete project and ns
      cy.deleteRancherResource('v1', 'namespaces', nsName);
      cy.deleteRancherResource('v3', 'projects', projectId);
    }
  });
});
