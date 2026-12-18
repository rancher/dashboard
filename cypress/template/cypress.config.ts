// Extend the base Cypress configuration
import { extendConfig } from '@rancher/cypress/extend-config';

export default extendConfig({
  // Custom configuration options can be added here
  env: {
    // Custom sensitive values, read via `cy.env()`, can be added here
  },
  expose: {
    // Custom non-sensitive values, read via `Cypress.expose()`, can be added here
  },
  e2e: {
    supportFile: './cypress/support/e2e.ts',
    // Custom e2e configuration can be added here
  }
});
