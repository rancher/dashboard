export const HTTP_METHOD = {
  GET:    'GET',
  POST:   'POST',
  PUT:    'PUT',
  PATCH:  'PATCH',
  DELETE: 'DELETE',
} as const;

export type HttpMethod = typeof HTTP_METHOD[keyof typeof HTTP_METHOD];

/**
 * A request the API pages preview and send
 */
export interface ApiRequest {
  method: HttpMethod,
  /** The API url, a path such as `/v1/configmaps` */
  url: string,
  headers?: Record<string, string>,
  body?: unknown,
}

/**
 * What came back from sending an `ApiRequest`. No `status` means the request never reached the API
 */
export interface ApiResponse {
  status?: number,
  statusText?: string,
  headers?: Record<string, string>,
  body?: unknown,
  /** Why the request never reached the API */
  message?: string,
}
