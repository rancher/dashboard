export const OPERATION = {
  CREATE: 'create',
  EDIT:   'edit',
  PATCH:  'patch',
  DELETE: 'delete',
  ACTION: 'action',
} as const;

export type Operation = typeof OPERATION[keyof typeof OPERATION];

/**
 * An operation the page offers. An action also names which of the response's `actions` it runs
 */
export interface OfferedOperation {
  operation: Operation,
  action?: string,
}
