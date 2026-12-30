import ComponentPo from '@/cypress/e2e/po/components/component.po';
import { CypressChainable } from '@/cypress/e2e/po/po.types';

export default class LabeledSelectPo extends ComponentPo {
  toggle() {
    return this.self().click();
  }

  setOptionAndClick(label: string) {
    this.self().get('input[type="search"]').type(label);

    return this.clickOption(1);
  }

  clickOption(optionIndex: number) {
    return this.self().get(`.vs__dropdown-menu .vs__dropdown-option:nth-child(${ optionIndex })`).click({ force: true });
  }

  clickOptionWithLabel(label: string) {
    return this.getOptions().contains('li', label).invoke('index').then((index) => {
      return this.clickOption(index + 1);
    });
  }

  clickLabel(label: string) {
    const labelRegex = new RegExp(`^${ label } $`, 'g');

    return this.getOptions().contains(labelRegex).click();
  }

  /**
   * Checks selected option displays on dropdown
   * @param label
   * @returns
   */
  checkOptionSelected(label: string): Cypress.Chainable {
    return this.self().find('.vs__selected-options > span.vs__selected').should((elm) => {
      expect(elm.text().trim()).to.equal(label);
    });
  }

  checkContainsOptionSelected(label: string): Cypress.Chainable {
    return this.self().find('.vs__selected-options > span.vs__selected').should((elm) => {
      expect(elm.text().trim()).to.include(label);
    });
  }

  /**
   * Get dropdown options
   * @returns
   */
  getOptions(): Cypress.Chainable {
    return this.self().get('.vs__dropdown-menu > li');
  }

  /**
   * As per `getOptions` but returns actual string values instead of elements
   */
  getOptionsAsStrings(): Cypress.Chainable<string[]> {
    return this.getOptions().then((options) => {
      return options.toArray().map((option: HTMLElement) => option.textContent.trim());
    });
  }

  /**
   * Check dropdown is open
   * @returns
   */
  isOpened() {
    return this.getOptions().should('exist');
  }

  /**
   * Check dropdown is closed
   * @returns
   */
  isClosed() {
    return this.getOptions().should('not.exist');
  }

  /**
   * The open dropdown list. It's appended to the body, so not found within the select
   */
  dropdownList(): Cypress.Chainable {
    return cy.get('.vs__dropdown-menu');
  }

  /**
   * Options in the open list that can be picked (not group headers)
   */
  selectableOptions(): Cypress.Chainable {
    return this.dropdownList().find('.vs__dropdown-option:not(.vs__dropdown-option--disabled)');
  }

  /**
   * The option the keyboard is on
   */
  highlightedOption(): Cypress.Chainable {
    return this.dropdownList().find('.vs__dropdown-option--highlight');
  }

  /**
   * Scroll the open list to its end
   */
  scrollListToBottom(): Cypress.Chainable {
    return this.dropdownList().scrollTo('bottom', { ensureScrollable: false });
  }

  /**
   * How far the open list is scrolled
   */
  listScrollTop(): Cypress.Chainable<number> {
    return this.dropdownList().invoke('scrollTop');
  }

  /**
   * Check whether the open list's options overflow it, so it scrolls
   */
  checkListScrolls(scrolls: boolean): Cypress.Chainable {
    return this.dropdownList().should(($list) => {
      expect($list[0].scrollHeight > $list[0].clientHeight).to.equal(scrolls);
    });
  }

  /**
   * Check the open list sits inside the window, top and bottom
   */
  checkListInsideWindow(): Cypress.Chainable {
    return cy.window().then((win) => {
      this.dropdownList().should(($list) => {
        const { top, bottom } = $list[0].getBoundingClientRect();

        expect(top).to.be.at.least(0);
        expect(bottom).to.be.at.most(win.innerHeight);
      });
    });
  }

  /**
   * Click on the page outside the select and its list (the select closes on a click outside it)
   */
  clickOutside(): Cypress.Chainable {
    // On `document`, which Cypress dispatches to directly. An element is hit at its centre, which may be another control
    // (e.g. the header's namespace filter), and `body` is 0px high so fails the visibility check
    return cy.document().trigger('pointerdown').trigger('click');
  }

  /**
   * The first option at least partly shown at the top of the open list, and how far its top is from the list's top edge
   */
  topVisibleOption(): Cypress.Chainable<{ text: string, offset: number }> {
    return this.dropdownList().then(($list) => {
      const listTop = $list[0].getBoundingClientRect().top;
      const option = $list.find('.vs__dropdown-option').toArray().find((o: HTMLElement) => o.getBoundingClientRect().bottom > listTop);

      return {
        text:   option?.textContent?.trim() || '',
        offset: option ? Math.round(option.getBoundingClientRect().top - listTop) : 0,
      };
    });
  }

  /**
   * The item count at the foot of a paginated list, e.g. `26 / 120 items`. Empty once every item is loaded, and not
   * there at all when there's only one page
   */
  paginationCount(): Cypress.Chainable {
    return this.dropdownList().find('.pagination-slot .count');
  }

  /**
   * The search input element inside the select
   */
  searchInput(): Cypress.Chainable {
    return this.self().find('input.vs__search');
  }

  /**
   * Press a key in the select's search input, e.g. `{downArrow}`
   */
  pressKey(key: string): Cypress.Chainable {
    return this.self().find('input[type="search"]').type(key);
  }

  /**
   * Filter list by typing name
   * @returns
   */
  filterByName(name: string) {
    return this.self().type(name);
  }

  /**
   * Click the deselect X button for a selected item
   * @param label The label of the selected item to deselect
   * @returns
   */
  clickDeselectButton(label: string): Cypress.Chainable {
    return this.self()
      .contains(label)
      .then(($selectedItem) => {
        // Use within() to scope the search to the selected item and click the button within that scope
        return cy.wrap($selectedItem).within(() => {
          cy.get('button.vs__deselect').click();
        });
      });
  }

  static byLabel(self: CypressChainable, label: string): LabeledSelectPo {
    return new LabeledSelectPo(
      self
        .contains('label', label)
        .closest('div')
        .next('.v-select')
    );
  }
}
