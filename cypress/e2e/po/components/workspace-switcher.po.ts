import ComponentPo from '@/cypress/e2e/po/components/component.po';
import { LONG_TIMEOUT_OPT } from '@/cypress/support/utils/timeouts';

export const ALL_WORKSPACES = 'All Workspaces';

export class WorkspaceSwitcherPo extends ComponentPo {
  constructor() {
    super('[data-testid="workspace-switcher"]');
  }

  /**
   * Open the menu
   */
  toggle() {
    return this.self(LONG_TIMEOUT_OPT).find('[data-testid="namespaces-dropdown"] .icon-chevron-down').click();
  }

  close() {
    return this.self().find('[data-testid="namespaces-dropdown"] .icon-chevron-up').click();
  }

  getOptions(): Cypress.Chainable {
    return this.self().find('.ns-options');
  }

  option(label: string): Cypress.Chainable {
    return this.getOptions().contains('[role="option"]', new RegExp(`^\\s*${ Cypress._.escapeRegExp(label) }\\s*$`));
  }

  /**
   * Add a workspace to the selection, or take it out, with the menu open
   */
  clickOptionWithLabel(label: string) {
    return this.option(label).click();
  }

  /**
   * Select exactly these workspaces, or all of them with `ALL_WORKSPACES`, then close the menu
   */
  select(...labels: string[]) {
    this.toggle();
    this.clickOptionWithLabel(ALL_WORKSPACES);
    this.option(ALL_WORKSPACES).should('have.attr', 'aria-selected', 'true');

    labels.filter((label) => label !== ALL_WORKSPACES).forEach((label) => {
      this.clickOptionWithLabel(label);
      this.option(label).should('have.attr', 'aria-selected', 'true');
    });

    return this.close();
  }

  selectedValues(): Cypress.Chainable {
    return this.self().find('[data-testid^="namespaces-value-"]');
  }

  /**
   * Check the selection shows these workspaces and no other, or all of them with `ALL_WORKSPACES`
   */
  checkSelected(...labels: string[]): Cypress.Chainable {
    if (labels.length === 1 && labels[0] === ALL_WORKSPACES) {
      return this.self().find('[data-testid="namespaces-values-none"]').should('contain.text', ALL_WORKSPACES);
    }

    return this.selectedValues().should(($values) => {
      expect([...$values].map((value) => value.textContent?.trim())).to.deep.equal(labels);
    });
  }

  checkDisabled() {
    return this.self().should('have.attr', 'aria-disabled', 'true');
  }
}
