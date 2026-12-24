import BaseResourceList from '@/cypress/e2e/po/lists/base-resource-list.po';

export type NodeRoleColumn = 'Control Plane' | 'Etcd' | 'Worker';

/**
 * List component for nodes
 */
export default class NodesListPo extends BaseResourceList {
  /**
   * Assert the table shows each column in `shown` and none in `notShown`, by label
   */
  checkColumns(shown: string[], notShown: string[] = []) {
    return this.resourceTable().sortableTable().tableHeaderRow().self()
      .find('.table-header-container .content')
      .should(($els) => {
        const labels = Cypress.$.makeArray($els).map((el) => el.innerText.trim());

        expect(labels).to.include.members(shown);
        notShown.forEach((label) => expect(labels).not.to.include(label));
      });
  }

  /**
   * Sort by a column, by clicking its header
   */
  sortBy(column: string) {
    return this.resourceTable().sortableTable().tableHeaderRow().self()
      .contains('th', new RegExp(`^\\s*${ column }\\s*$`))
      .click();
  }

  /**
   * Assert the node names, in the order the table shows them. Retried until they match, as a re-sorted page renders later
   */
  checkNodeNames(expected: string[]) {
    return this.resourceTable().sortableTable().rowElements().find('.col-link-detail')
      .should(($els) => {
        expect(Cypress.$.makeArray($els).map((el) => el.innerText.trim())).to.deep.equal(expected);
      });
  }

  /**
   * Assert a node's role cell shows a tick, with "Yes" for screen readers, or a dash with "No"
   */
  checkRole(nodeName: string, column: NodeRoleColumn, ticked: boolean) {
    // The cells don't name their column, so it's found by its header's place in the row
    return this.resourceTable().sortableTable().tableHeaderRow().self()
      .find('th')
      .then(($ths) => {
        const index = Cypress.$.makeArray($ths).findIndex((th) => th.querySelector('.table-header-container .content')?.textContent?.trim() === column);

        expect(index, `the ${ column } column`).to.be.greaterThan(-1);

        const cell = () => this.resourceTable().sortableTable().rowWithName(nodeName, true).column(index);

        cell().find('.icon-checkmark').should(ticked ? 'exist' : 'not.exist');
        cell().find('.sr-only').should('have.text', ticked ? 'Yes' : 'No');
      });
  }
}
