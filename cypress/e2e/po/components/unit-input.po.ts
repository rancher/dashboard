import ComponentPo from '@/cypress/e2e/po/components/component.po';
import LabeledInputPo from '@/cypress/e2e/po/components/labeled-input.po';

export default class UnitInputPo extends ComponentPo {
  setValue(value: string | number): Cypress.Chainable {
    return new LabeledInputPo(this.self().find('input')).set(value);
  }

  clear() {
    // Target the inner <input>, not the wrapper element. Cypress 12's stricter
    // action-command element resolution no-ops .clear() on the wrapper, which
    // stops @update:value('') from firing (see UnitInputPo.setValue above).
    return this.self().find('input').clear();
  }

  /**
   * Pixels between the end of the unit suffix's text and the tooltip icon. Negative when they overlap.
   */
  suffixToTooltipIconGap(): Cypress.Chainable<number> {
    return this.self().find('[data-testid="unit-input-suffix"]').then(($suffix) => {
      const suffixText = $suffix[0].ownerDocument.createRange();

      suffixText.selectNodeContents($suffix[0]);

      return this.self().find('[data-testid="labeledTooltip-info-icon"]').should('be.visible').then(($icon) => {
        return $icon[0].getBoundingClientRect().left - suffixText.getBoundingClientRect().right;
      });
    });
  }
}
