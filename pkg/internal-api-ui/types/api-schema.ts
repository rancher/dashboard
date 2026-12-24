/**
 * A field of an API schema (norman's `resourceFields`, or a steve schemaDefinition's): the parts the page reads
 */
export interface ApiSchemaField {
  /** e.g. `string`, `int`, `array[string]`, `reference[cluster]`, or a definition id */
  type?: string,
  description?: string,
  /** Settable on a create */
  create?: boolean,
  /** Settable on an update */
  update?: boolean,
  required?: boolean,
  nullable?: boolean,
  default?: unknown,
  /** The values an enum field can take */
  options?: string[],
}

/**
 * An action a schema offers, and its input and output types
 */
export interface ApiSchemaAction {
  input?: string,
  output?: string,
}

/**
 * A norman or steve schema, or a steve schemaDefinition's definition: the parts the page reads. Steve's kube types have
 * `resourceFields: null`
 */
export interface ApiSchema {
  id: string,
  type?: string,
  links?: { collection?: string, self?: string } & Record<string, string | undefined>,
  resourceFields?: Record<string, ApiSchemaField> | null,
  resourceMethods?: string[],
  collectionMethods?: string[],
  resourceActions?: Record<string, ApiSchemaAction>,
  collectionActions?: Record<string, ApiSchemaAction>,
  /** norman: the fields a collection can be filtered on, and each one's modifiers */
  collectionFilters?: Record<string, { modifiers?: string[] }>,
  /** steve: the kube type's group, version and kind, and whether it's namespaced */
  attributes?: { group?: string, version?: string, kind?: string, namespaced?: boolean },
}
