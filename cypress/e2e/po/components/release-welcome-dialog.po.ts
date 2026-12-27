import ComponentPo from '@/cypress/e2e/po/components/component.po';

export default class ReleaseWelcomeDialogPo extends ComponentPo {
  constructor() {
    super('[data-testid="release-welcome"]');
  }

  title() {
    return this.self().find('[data-testid="release-welcome-title"]');
  }

  loading() {
    return this.self().find('[data-testid="release-welcome-loading"]');
  }

  /**
   * The cards area once it has finished resizing from the loading placeholders to the cards
   */
  cardsSettled() {
    return this.self().find('[data-testid="release-welcome-cards"]').should('not.have.class', 'release-welcome__cards--resizing');
  }

  whatsNew() {
    return cy.get('[data-testid="release-welcome-whats-new"]');
  }

  whatsNewVersion() {
    return this.whatsNew().find('[data-testid="release-welcome-version"]');
  }

  whatsNewFeatures() {
    return this.whatsNew().find('[data-testid^="release-welcome-feature-"]');
  }

  whatsNewMessage() {
    return this.whatsNew().find('[data-testid="release-welcome-whats-new-message"]');
  }

  releaseNotes() {
    return this.whatsNew().find('[data-testid="release-welcome-release-notes"]');
  }

  primePromo() {
    return cy.get('[data-testid="release-welcome-prime"]');
  }

  primePromoExplore() {
    return cy.get('[data-testid="release-welcome-prime-explore"]');
  }

  closeButton() {
    return cy.get('[data-testid="release-welcome-close"]');
  }
}
