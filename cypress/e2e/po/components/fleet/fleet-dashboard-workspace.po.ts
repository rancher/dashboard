import ComponentPo from '@/cypress/e2e/po/components/component.po';

/**
 * A workspace on the Continuous Delivery dashboard: its counts, and its app bundles in buckets
 */
export default class FleetDashboardWorkspacePo extends ComponentPo {
  workspace: string;

  constructor(workspace: string) {
    super(`[data-testid="fleet-dashboard-workspace-${ workspace }"]`);

    this.workspace = workspace;
  }

  toggle() {
    return this.self().find(`[data-testid="fleet-dashboard-workspace-toggle-${ this.workspace }"]`);
  }

  /** The count of app bundles in a state colour: error, warning, info or success */
  badge(color: 'error' | 'warning' | 'info' | 'success', options?: Partial<Cypress.Timeoutable>) {
    return this.self().find(`[data-testid="fleet-dashboard-badge-${ this.workspace }-${ color }"]`, options);
  }

  counts() {
    return this.self().find(`[data-testid="fleet-dashboard-counts-${ this.workspace }"]`);
  }

  createButton() {
    return this.self().find(`[data-testid="fleet-dashboard-create-${ this.workspace }"]`);
  }

  /** `attention` and `ready` when grouped by Attention */
  bucket(id: string) {
    return this.self().find(`[data-testid="fleet-dashboard-bucket-${ this.workspace }-${ id }"]`);
  }

  bucketToggle(id: string) {
    return this.self().find(`[data-testid="fleet-dashboard-bucket-toggle-${ this.workspace }-${ id }"]`);
  }

  card(id: string) {
    return this.self().find(`[data-testid="fleet-dashboard-card-${ id }"]`);
  }

  /** The app bundle's name on its card, which opens its details */
  cardTitle(id: string) {
    return this.card(id).find('[data-testid="fleet-dashboard-card-title"]');
  }

  list(bucketId: string) {
    return this.self().find(`[data-testid="fleet-dashboard-list-${ this.workspace }-${ bucketId }"]`);
  }
}
