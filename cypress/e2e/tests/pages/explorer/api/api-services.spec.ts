import { APIServicesPagePo } from '@/cypress/e2e/po/pages/explorer/api-services.po';

const apiServicesPage = new APIServicesPagePo('local');

describe('Cluster Explorer', { tags: ['@explorer', '@adminUser'] }, () => {
  beforeEach(() => {
    cy.login();
  });

  describe('API: APIServices', () => {
    it('Should be able to use shift+j to select rows and the count of selected is correct', () => {
      apiServicesPage.goTo();
      apiServicesPage.waitForRequests();

      apiServicesPage.title().should('contain', 'APIServices');

      const sortableTable = apiServicesPage.sortableTable();
      const count = 3;

      sortableTable.rowElements().should(($els) => {
        expect($els.length).to.be.greaterThan(count - 1);
      });

      // The table throttles the shortcut, so presses close together count as one: each waits for the last to be taken
      for (let selected = 1; selected < count; selected++) {
        cy.keyboardControls({ shiftKey: true, key: 'j' }, 1);
        sortableTable.selectedCountText().should(($el) => expect($el.text().toLowerCase()).to.contain(`${ selected } selected`));
      }
      cy.keyboardControls({ shiftKey: true, key: 'j' }, 1);

      sortableTable.selectedCountText().should(($el) => expect($el.text().toLowerCase()).to.contain(`${ count } selected`));

      sortableTable.selectedCount().should('eq', count);
    });
  });
});
