import ComponentPo from '@/cypress/e2e/po/components/component.po';
import RegistyConfigsPo from '@/cypress/e2e/po/components/registry-configs.po';
import RegistryMirrorsPo from '@/cypress/e2e/po/components/registry-mirrors.po';
import CheckboxInputPo from '@/cypress/e2e/po/components/checkbox-input.po';
import LabeledInputPo from '@/cypress/e2e/po/components/labeled-input.po';
import SelectOrCreateAuthPo from '@/cypress/e2e/po/components/select-or-create-auth.po';

export default class RegistriesTabPo extends ComponentPo {
  constructor(selector = '.dashboard-root') {
    super(selector);
  }

  enableRegistryCheckbox(): CheckboxInputPo {
    return new CheckboxInputPo('[data-testid="registries-enable-checkbox"]');
  }

  showAdvanced() {
    return this.self().find('[data-testid="registries-advanced-section"] a');
  }

  clickShowAdvanced(): void {
    this.showAdvanced().click();
  }

  advancedToggle() {
    return this.self().find('[data-testid="registries-advanced-section"]');
  }

  registryHostInput(): LabeledInputPo {
    return new LabeledInputPo('[data-testid="registry-host-input"]');
  }

  addRegistryHost(host: string): void {
    this.registryHostInput().set(host);
  }

  registryConfigs(): RegistyConfigsPo {
    return new RegistyConfigsPo(this.self());
  }

  registryMirrors(): RegistryMirrorsPo {
    return new RegistryMirrorsPo(this.self());
  }

  registryAuthSelector(): SelectOrCreateAuthPo {
    return new SelectOrCreateAuthPo('.select-or-create-auth-secret');
  }
}
