/**
 * The app's screen reader announcements (`shell/utils/aria-announce.ts`): live regions on the body that any component
 * writes status messages to. A message is cleared about a second after it's written, so check for it straight after
 * the action that announces it
 */
export default class AriaAnnouncerPo {
  /**
   * The polite live region
   */
  polite(): Cypress.Chainable {
    return cy.get('#aria-live-announcer [aria-live="polite"]');
  }

  /**
   * Check the polite live region is announcing the given text
   */
  checkAnnounced(text: string): Cypress.Chainable {
    return this.polite().should('contain.text', text);
  }
}
