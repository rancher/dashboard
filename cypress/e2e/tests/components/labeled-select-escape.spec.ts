import { ConfigMapCreateEditPagePo } from '@/cypress/e2e/po/pages/explorer/config-map.po';

describe('Searchable LabeledSelect Escape behavior', { tags: ['@components', '@adminUser'] }, () => {
  beforeEach(() => {
    cy.login();
  });

  it('keeps focus in the search input on Escape and reopens the dropdown when typing again', () => {
    const createPage = new ConfigMapCreateEditPagePo('local');

    createPage.goTo();
    createPage.waitForPage();

    const namespaceSelect = createPage.resourceDetail().createEditView().nameNsDescription().namespace()
      .select();

    namespaceSelect.toggle();
    namespaceSelect.searchInput().should('be.focused');
    namespaceSelect.searchInput().type('kube');
    namespaceSelect.isOpened();

    cy.realPress('Escape');

    namespaceSelect.isClosed();
    namespaceSelect.searchInput().should('be.focused');
    namespaceSelect.searchInput().should('have.value', '');

    cy.realType('sys');

    namespaceSelect.isOpened();
    namespaceSelect.searchInput().should('be.focused');
    namespaceSelect.searchInput().should('have.value', 'sys');
    namespaceSelect.selectableOptions().should('have.length.at.least', 1);
  });
});
