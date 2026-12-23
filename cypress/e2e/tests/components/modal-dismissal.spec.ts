import { HeaderPo } from '@/cypress/e2e/po/components/header.po';
import { ProjectsNamespacesListPagePo } from '@/cypress/e2e/po/pages/explorer/projects-namespaces.po';
import PromptRemove from '@/cypress/e2e/po/prompts/promptRemove.po';

describe('Modal dismissal', { tags: ['@components', '@adminUser'] }, () => {
  const projectsNamespacesPage = new ProjectsNamespacesListPagePo('local');
  const header = new HeaderPo();
  let namespaceName = '';

  before(() => {
    cy.login();

    cy.createE2EResourceName('modal-dismiss').then((name) => {
      namespaceName = name;

      cy.createRancherResource('v1', 'namespaces', JSON.stringify({
        type:     'namespace',
        metadata: { name: namespaceName }
      }));
    });
  });

  beforeEach(() => {
    cy.login();
    cy.viewport(1280, 720);
  });

  after(() => {
    if (namespaceName) {
      cy.deleteRancherResource('v1', 'namespaces', namespaceName, false);
      cy.waitForRancherResource('v1', 'namespaces', namespaceName, (resp: any) => resp?.status === 404, 30, { failOnStatusCode: false });
    }
  });

  it('keeps AppModal (Delete confirmation) open when a press inside is released on the background', () => {
    projectsNamespacesPage.goTo();
    projectsNamespacesPage.waitForPage();

    projectsNamespacesPage.list().actionMenu(namespaceName).getMenuItem('Delete').click();

    const promptRemove = new PromptRemove();

    promptRemove.checkVisible(undefined, { scrollIntoView: false });
    promptRemove.confirm('partial');

    promptRemove.confirmText().realMouseDown();
    promptRemove.overlay().realMouseUp({ position: 'topLeft' });

    promptRemove.checkVisible(undefined, { scrollIntoView: false });
    promptRemove.confirmField().value().should('eq', 'partial');

    promptRemove.overlay().realMouseDown({ position: 'topLeft' });
    promptRemove.confirmText().realMouseUp();

    promptRemove.checkVisible(undefined, { scrollIntoView: false });

    promptRemove.overlay().realClick({ position: 'topLeft' });
    promptRemove.checkNotExists();

    projectsNamespacesPage.list().actionMenu(namespaceName).getMenuItem('Delete').click();

    const reopenedPromptRemove = new PromptRemove();

    reopenedPromptRemove.checkVisible(undefined, { scrollIntoView: false });
    cy.realPress('Escape');
    reopenedPromptRemove.checkNotExists();
  });

  it('keeps RcModal (Import YAML) open when a press inside is released on the background', () => {
    projectsNamespacesPage.goTo();
    projectsNamespacesPage.waitForPage();

    header.importYamlHeaderAction().click();

    const importYaml = header.importYaml();

    importYaml.checkVisible();
    importYaml.importYamlEditor().set('apiVersion: v1');

    importYaml.importYamlEditor().self().realMouseDown();
    importYaml.overlay().realMouseUp({ position: 'topLeft' });

    importYaml.checkVisible();
    importYaml.importYamlEditor().value().should('contain', 'apiVersion: v1');

    importYaml.overlay().realMouseDown({ position: 'topLeft' });
    importYaml.importYamlEditor().self().realMouseUp();

    importYaml.checkVisible();

    importYaml.overlay().realClick({ position: 'topLeft' });
    importYaml.checkNotExists();

    header.importYamlHeaderAction().click();
    importYaml.checkVisible();
    importYaml.importYamlCancelClick();
    importYaml.checkNotExists();
  });
});
