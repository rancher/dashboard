import ComponentPo from '@/cypress/e2e/po/components/component.po';
import LabeledSelectPo from '@/cypress/e2e/po/components/labeled-select.po';
import LabeledInputPo from '@/cypress/e2e/po/components/labeled-input.po';

/**
 * PO for the LabeledSelectWithCreate component - a LabeledSelect that swaps
 * to a LabeledInput (with a cancel button) when the user picks the "Create
 * new" option.
 */
export default class LabeledSelectWithCreatePo extends ComponentPo {
  /**
   * The underlying select, shown when not creating a new value
   */
  select(): LabeledSelectPo {
    return new LabeledSelectPo(this.self());
  }

  /**
   * The new-value input, shown while creating a new value
   */
  createInput(): LabeledInputPo {
    return new LabeledInputPo(this.self().find('[data-testid="labeled-select-with-create-input"]'));
  }

  isCreating(): Cypress.Chainable<boolean> {
    return this.self().then(($el) => $el.find('[data-testid="labeled-select-with-create-input"]').length > 0);
  }

  /**
   * Open the dropdown and click the "Create new" option, matched by its visible label
   */
  selectCreateNew(createLabel: string) {
    this.select().toggle();
    this.select().clickOptionWithLabel(createLabel);
  }

  /**
   * The element of the select that has focus while its dropdown is closed
   */
  combobox(): Cypress.Chainable {
    return this.self().find('[data-testid="labeled-select"]');
  }

  cancelButton(): Cypress.Chainable {
    return this.self().find('[data-testid="labeled-select-with-create-cancel"]');
  }

  cancelCreate() {
    return this.cancelButton().click();
  }
}
