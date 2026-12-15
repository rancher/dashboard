import { BaseDetailPagePo } from '@/cypress/e2e/po/pages/base/base-detail-page.po';
import LabeledInputPo from '@/cypress/e2e/po/components/labeled-input.po';
import LabeledSelectPo from '@/cypress/e2e/po/components/labeled-select.po';
import SelectOrCreateAuthPo from '@/cypress/e2e/po/components/select-or-create-auth.po';
import RadioGroupInputPo from '@/cypress/e2e/po/components/radio-group-input.po';
import CodeMirrorPo from '@/cypress/e2e/po/components/code-mirror.po';
import RcSectionPo from '@/cypress/e2e/po/components/rc-section.po';

export class FleetHelmOpCreateEditPo extends BaseDetailPagePo {
  private static createPath(fleetWorkspace?: string, helmOpName?: string) {
    const root = `/c/_/fleet/application/fleet.cattle.io.helmop`;

    return fleetWorkspace ? `${ root }/${ fleetWorkspace }/${ helmOpName }` : `${ root }/create`;
  }

  static goTo(path: string): Cypress.Chainable<Cypress.AUTWindow> {
    throw new Error('invalid');
  }

  constructor(fleetWorkspace?: string, helmOpName?: string) {
    super(FleetHelmOpCreateEditPo.createPath(fleetWorkspace, helmOpName));
  }

  /**
   * The Advanced section starts collapsed in create and edit; expand it before using its fields
   */
  advancedSection(): RcSectionPo {
    return RcSectionPo.byTitle(() => this.self(), 'Advanced');
  }

  setChart(chart: string) {
    return LabeledInputPo.byLabel(this.self(), 'Chart').set(chart);
  }

  setRepository(repo: string) {
    return LabeledInputPo.byLabel(this.self(), 'Repository').set(repo);
  }

  sourceType(): LabeledSelectPo {
    return LabeledSelectPo.byLabel(this.self().find('[data-testid="helmop-chart-tab"]'), 'Type');
  }

  setOciRegistryUrl(url: string) {
    return LabeledInputPo.byLabel(this.self(), 'OCI Registry URL').set(url);
  }

  setVersion(version: string) {
    return LabeledInputPo.byLabel(this.self(), 'Version').set(version);
  }

  setTargetNamespace(namespace: string) {
    return LabeledInputPo.byLabel(this.self(), 'Target Namespace').set(namespace);
  }

  targetClusterOptions(): RadioGroupInputPo {
    return new RadioGroupInputPo('[data-testid="fleet-target-cluster-radio-button"]');
  }

  targetCluster(): LabeledSelectPo {
    return new LabeledSelectPo('[data-testid="fleet-target-cluster-name-selector"]');
  }

  helmAuthSelectOrCreate() {
    return new SelectOrCreateAuthPo('[data-testid="helmop-helm-auth"]');
  }

  secretsSelector(): LabeledSelectPo {
    return LabeledSelectPo.byLabel(this.self(), 'Secrets');
  }

  configMapsSelector(): LabeledSelectPo {
    return LabeledSelectPo.byLabel(this.self(), 'Config Maps');
  }

  valuesDefaultsPane() {
    return this.self().find('[data-testid="helmop-values-defaults-pane"]');
  }

  valuesOverridesPane() {
    return this.self().find('[data-testid="helmop-values-overrides-pane"]');
  }

  valuesDefaultsEditor(): CodeMirrorPo {
    return CodeMirrorPo.bySelector(this.self(), '[data-testid="helmop-values-defaults-code-mirror"]');
  }

  valuesOverridesEditor(): CodeMirrorPo {
    return CodeMirrorPo.bySelector(this.self(), '[data-testid="helmop-values-overrides-code-mirror"]');
  }

  /** The editor shown when the chart's default values can't be fetched */
  valuesEditor(): CodeMirrorPo {
    return CodeMirrorPo.bySelector(this.self(), '[data-testid="helmop-values-yaml-editor"]');
  }
}
