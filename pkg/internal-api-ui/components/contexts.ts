export const API_UI_CONTEXT = {
  GLOBAL:  'global',
  CLUSTER: 'cluster',
} as const;

export type ApiUiContext = typeof API_UI_CONTEXT[keyof typeof API_UI_CONTEXT];
