export const RESOURCE_VIEW = {
  ROOT:              'root',
  SCHEMAS:           'schemas',
  RESOURCE:          'resource',
  LIST:              'list',
  SCHEMA:            'schema',
  SCHEMA_DEFINITION: 'schemaDefinition',
} as const;

export type ResourceView = typeof RESOURCE_VIEW[keyof typeof RESOURCE_VIEW];

/**
 * A view the page can switch to, and the dashboard page that shows it
 */
export interface OfferedView {
  view: ResourceView,
  page: string,
}
