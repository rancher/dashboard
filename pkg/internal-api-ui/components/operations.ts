export const OPERATION = {
  CREATE: 'create',
  EDIT:   'edit',
  PATCH:  'patch',
  DELETE: 'delete',
} as const;

export type Operation = typeof OPERATION[keyof typeof OPERATION];
