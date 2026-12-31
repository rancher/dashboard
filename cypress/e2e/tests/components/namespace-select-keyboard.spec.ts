import { ConfigMapCreateEditPagePo } from '@/cypress/e2e/po/pages/explorer/config-map.po';
import LabeledSelectWithCreatePo from '@/cypress/e2e/po/components/labeled-select-with-create.po';

describe('Namespace select keyboard use', { tags: ['@components', '@adminUser'] }, () => {
  const createLabel = 'Create a new Namespace';
  const createPage = new ConfigMapCreateEditPagePo();
  const namespace = (): LabeledSelectWithCreatePo => createPage.resourceDetail().createEditView().nameNsDescription().namespace();

  beforeEach(() => {
    cy.login();
    createPage.goTo();
    createPage.waitForPage();
    namespace().combobox().should('be.visible');
  });

  it('opens with Enter without pressing the submit button of the form it is in', () => {
    createPage.resourceDetail().cruResource().form().then(($form) => {
      const $submit = Cypress.$('<button type="submit">Submit</button>');

      $submit.on('click', cy.stub().as('submitClick'));
      $form.prepend($submit);
    });

    namespace().combobox().focus();
    cy.realPress('Enter');

    namespace().select().isOpened();
    namespace().combobox().should('have.attr', 'aria-expanded', 'true');
    cy.get('@submitClick').should('not.have.been.called');
  });

  it('starts creating a namespace with Enter, and keeps the typed name when Enter is pressed again', () => {
    namespace().combobox().focus();
    cy.realPress('ArrowDown');
    namespace().select().isOpened();
    cy.realType(createLabel);
    namespace().select().highlightedOption().should('contain.text', createLabel);
    cy.realPress('Enter');

    namespace().createInput().self().should('be.focused');
    cy.realType('my-namespace');
    cy.realPress('Enter');

    namespace().createInput().self().should('be.focused')
      .and('have.value', 'my-namespace');
  });

  it('shows focus on the cancel button, and moves focus back to the select when it is pressed', () => {
    namespace().selectCreateNew(createLabel);
    namespace().createInput().self().should('be.focused');
    cy.realPress('Tab');

    namespace().cancelButton().should('be.focused')
      .and('have.css', 'outline-style', 'solid');
    cy.realPress('Enter');

    namespace().combobox().should('be.focused')
      .and('have.attr', 'aria-expanded', 'false');
  });

  it('moves focus back to the select when creating is canceled with Escape', () => {
    namespace().selectCreateNew(createLabel);
    namespace().createInput().self().should('be.focused');
    cy.realPress('Escape');

    namespace().combobox().should('be.focused')
      .and('have.attr', 'aria-expanded', 'false');
  });
});
