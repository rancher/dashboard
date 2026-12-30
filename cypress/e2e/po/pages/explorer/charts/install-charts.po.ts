import PagePo from '@/cypress/e2e/po/pages/page.po';
import AsyncButtonPo from '@/cypress/e2e/po/components/async-button.po';
import TabbedPo from '~/cypress/e2e/po/components/tabbed.po';
import CheckboxInputPo from '~/cypress/e2e/po/components/checkbox-input.po';
import LabeledInputPo from '~/cypress/e2e/po/components/labeled-input.po';
import LabeledSelectPo from '~/cypress/e2e/po/components/labeled-select.po';
import CodeMirrorPo from '@/cypress/e2e/po/components/code-mirror.po';
import { MEDIUM_TIMEOUT_OPT } from '@/cypress/support/utils/timeouts';

export class InstallChartPage extends PagePo {
  private static createPath(clusterId: string) {
    return `/c/${ clusterId }/apps/charts/install`;
  }

  static goTo(clusterId: string): Cypress.Chainable<Cypress.AUTWindow> {
    return super.goTo(InstallChartPage.createPath(clusterId));
  }

  constructor(clusterId = 'local') {
    super(InstallChartPage.createPath(clusterId));
  }

  waitForChartPage(repository: string, chart: string) {
    return this.waitForPage(`repo-type=cluster&repo=${ repository }&chart=${ chart }`);
  }

  nextPage() {
    const btn = new AsyncButtonPo('.controls-steps .btn.variant-primary');

    btn.click(true);

    return this;
  }

  editOptions(options: TabbedPo, selector: string) {
    options.clickTabWithSelector(selector);

    return this;
  }

  selectTab(options: TabbedPo, tabID: string) {
    return this.editOptions(options, `[data-testid="btn-${ tabID }"]`);
  }

  installChart() {
    // The install button is in the controls-steps area and is the async button for the final step.
    // It is `:disabled="!activeStep.ready"`, so it stays disabled until the step's schema/validation
    // has loaded; clickWhenEnabled waits that out (generous window for CI) before clicking.
    const btn = new AsyncButtonPo('.controls-steps [data-testid="action-button-async-button"]');

    btn.clickWhenEnabled(MEDIUM_TIMEOUT_OPT, true);

    return this;
  }

  editYaml() {
    this.self().get('[data-testid="btn-group-options-view"]').contains('Edit YAML').click();

    return this;
  }

  compareChanges() {
    this.self().get('[data-testid="btn-group-options-view"]').contains('Compare Changes').click();

    return this;
  }

  /** The rendered Compare Changes diff (diff2html output) */
  diffView() {
    return this.self().get('#diffElement');
  }

  overridesPane() {
    return this.self().get('[data-testid="chart-values-overrides-pane"]');
  }

  defaultsPane() {
    return this.self().get('[data-testid="chart-values-defaults-pane"]');
  }

  overridesEditor(): CodeMirrorPo {
    return CodeMirrorPo.bySelector(this.self(), '[data-testid="chart-values-overrides-code-mirror"]');
  }

  defaultsEditor(): CodeMirrorPo {
    return CodeMirrorPo.bySelector(this.self(), '[data-testid="chart-values-defaults-code-mirror"]');
  }

  /** The editable content of the chart-defaults pane, used to focus and blur it */
  defaultsEditorContent() {
    return this.self().find('[data-testid="chart-values-defaults-code-mirror"] .cm-content');
  }

  footerControls() {
    return cy.get('#wizard-footer-controls');
  }

  chartName() {
    return this.self().get('[data-testid="NameNsDescriptionNameInput"]');
  }

  chartNameLink() {
    return this.self().get('[data-testid="chart-install-name-link"]');
  }

  chartVersionSelector(): LabeledSelectPo {
    return new LabeledSelectPo('[data-testid="chart-version-selector"]');
  }

  customRegistryCheckbox(): CheckboxInputPo {
    return new CheckboxInputPo('[data-testid="custom-registry-checkbox"]');
  }

  customRegistryInput(): LabeledInputPo {
    return new LabeledInputPo('[data-testid="custom-registry-input"]');
  }

  tolerationsCheckbox(): CheckboxInputPo {
    return new CheckboxInputPo('[data-testid="catalog-install-tolerations-checkbox"]');
  }

  automaticCPTolerationsCheckbox(): CheckboxInputPo {
    return new CheckboxInputPo('[data-testid="catalog-install-automatic-cp-tolerations"]');
  }

  addTolerationButton() {
    return this.self().get('[data-testid="add-toleration-btn"]');
  }

  tolerationKeyInput(index = 0) {
    return this.self().get(`[data-testid="toleration-key-index${ index }"]`);
  }

  tolerationValueInput(index = 0) {
    return this.self().get(`[data-testid="toleration-value-index${ index }"]`);
  }
}
