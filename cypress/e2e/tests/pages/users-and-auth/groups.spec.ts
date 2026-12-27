import AssignGroupRolesPo from '@/cypress/e2e/po/pages/users-and-auth/assign-group-roles.po';

describe('Groups', { tags: ['@usersAndAuths', '@adminUser'] }, () => {
  const assignGroupRoles = new AssignGroupRolesPo();
  let customRoleId: string;

  beforeEach(() => {
    cy.login();
    cy.createGlobalRole('custom-role', ['events.k8s.io'], [], ['events'], ['get'], false).then((resp: Cypress.Response<any>) => {
      customRoleId = resp.body.id;
    });
  });

  it('describes custom global roles as additions to the built-in ones', () => {
    assignGroupRoles.goTo('mode=edit');
    assignGroupRoles.waitForPage('mode=edit');

    assignGroupRoles.globalRoleBindings().roleCheckbox(customRoleId).checkVisible();
    assignGroupRoles.globalRoleBindings().customRolesDescription().shouldContainText('Roles created in addition to the built-in roles.');
  });

  afterEach(() => {
    cy.deleteRancherResource('v3', 'globalRoles', customRoleId, false);
  });
});
