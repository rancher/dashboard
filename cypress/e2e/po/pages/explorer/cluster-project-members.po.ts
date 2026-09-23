import PagePo from '@/cypress/e2e/po/pages/page.po';
import BaseResourceList from '@/cypress/e2e/po/lists/base-resource-list.po';
import SelectPrincipalPo from '@/cypress/e2e/po/components/select-principal.po';
import AsyncButtonPo from '@/cypress/e2e/po/components/async-button.po';
import RadioGroupInputPo from '@/cypress/e2e/po/components/radio-group-input.po';
import CheckboxInputPo from '@/cypress/e2e/po/components/checkbox-input.po';
import SortableTablePo from '@/cypress/e2e/po/components/sortable-table.po';

export default class ClusterProjectMembersPo extends PagePo {
  private static createPath(clusterId: string, tabId: string) {
    return `/c/${ clusterId }/explorer/members#${ tabId }`;
  }

  static goTo(path: string): Cypress.Chainable<Cypress.AUTWindow> {
    throw new Error('invalid');
  }

  constructor(clusterId = 'local', tabId = 'cluster-membership') {
    super(ClusterProjectMembersPo.createPath(clusterId, tabId));
  }

  clusterMembershipTab() {
    return cy.get('[data-testid="tab-panel-cluster-membership"]');
  }

  clusterMemberAddButton() {
    return cy.get('[data-testid="button-cluster-member-add"]');
  }

  triggerAddClusterOrProjectMemberAction() {
    return this.clusterMemberAddButton().click();
  }

  triggerAddProjectMemberAction(projectLabel: string) {
    const cleanLabel = projectLabel.replace(' ', '').toLowerCase();

    return cy.get(`[data-testid="add-project-member-${ cleanLabel }"]`).click();
  }

  selectClusterOrProjectMember(name: string) {
    const selectClusterOrProjectMember = new SelectPrincipalPo(`[data-testid="cluster-member-select"]`, this.self());

    selectClusterOrProjectMember.toggle();
    selectClusterOrProjectMember.filterByName(name);
    selectClusterOrProjectMember.clickOptionWithLabel(name);
  }

  permissionOptions(): RadioGroupInputPo {
    return new RadioGroupInputPo('[data-testid="permission-options"]');
  }

  selectProjectCustomPermission() {
    const permissionOptions = this.permissionOptions();

    permissionOptions.checkExists();

    permissionOptions.set(3);
  }

  checkTheseProjectCustomPermissions(permissionIndices: number[]) {
    permissionIndices.forEach((permissionIndex) => {
      const checkbox = new CheckboxInputPo(`[data-testid="custom-permission-${ permissionIndex }"]`);

      checkbox.checkExists();
      // Use check() (clicks only if not already checked) and then assert it actually registered:
      // a bare set() click can silently fail to toggle a still-rendering checkbox, which then saves
      // the membership with fewer permissions than selected.
      checkbox.check();
      checkbox.isChecked();
    });
  }

  submitProjectCreateButton() {
    return cy.get('[data-testid="card-actions-slot"] button.variant-primary').click();
  }

  saveCreateForm(): AsyncButtonPo {
    return new AsyncButtonPo('[data-testid="form-save"]', this.self());
  }

  cancelCreateForm(): AsyncButtonPo {
    return new AsyncButtonPo('[data-testid="form-cancel"]', this.self());
  }

  resourcesList() {
    return new BaseResourceList(this.self());
  }

  sortableTable() {
    return this.resourcesList().resourceTable().sortableTable();
  }

  listElementWithName(name:string) {
    return this.sortableTable().rowElementWithName(name);
  }

  projectTable() {
    return new SortableTablePo('[data-testid="tab-panel-project-membership"] [data-testid="sortable-table-list-container"]');
  }
}
