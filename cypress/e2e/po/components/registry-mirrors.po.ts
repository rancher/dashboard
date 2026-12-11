import ComponentPo from '@/cypress/e2e/po/components/component.po';
import LabeledInputPo from '@/cypress/e2e/po/components/labeled-input.po';

export default class RegistryMirrorsPo extends ComponentPo {
  registryMirrorHost(index: number): LabeledInputPo {
    return new LabeledInputPo(`[data-testid="registry-mirror-host-input-${ index }"]`);
  }

  registryMirrorEndpoints(index: number): LabeledInputPo {
    return new LabeledInputPo(`[data-testid="registry-mirror-endpoints-input-${ index }"]`);
  }

  addRegistryMirrorHost(index: number, host: string): void {
    this.registryMirrorHost(index).set(host);
  }

  addRegistryMirrorEndpoints(index: number, endpoints: string): void {
    this.registryMirrorEndpoints(index).set(endpoints);
  }
}
