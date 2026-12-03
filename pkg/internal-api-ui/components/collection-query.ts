/**
 * How a collection's API pages, filters and sorts: norman, steve with its SQL cache (vai), or steve without it (which
 * the page offers no controls for)
 */
export const COLLECTION_MODE = {
  NORMAN:       'norman',
  STEVE_VAI:    'steve-vai',
  STEVE_NO_VAI: 'steve-no-vai',
} as const;

export type CollectionMode = typeof COLLECTION_MODE[keyof typeof COLLECTION_MODE];

/**
 * The params that say a request is already paged, per mode
 */
export const PAGING_PARAMS: Record<CollectionMode, string[]> = {
  [COLLECTION_MODE.NORMAN]:       ['limit', 'marker'],
  [COLLECTION_MODE.STEVE_VAI]:    ['pagesize'],
  [COLLECTION_MODE.STEVE_NO_VAI]: ['limit'],
};

/**
 * The param a page size is sent as, per mode
 */
export const PAGE_SIZE_PARAM: Record<CollectionMode, string> = {
  [COLLECTION_MODE.NORMAN]:       'limit',
  [COLLECTION_MODE.STEVE_VAI]:    'pagesize',
  [COLLECTION_MODE.STEVE_NO_VAI]: 'limit',
};

const decode = (part: string): string => {
  try {
    return decodeURIComponent(part.replace(/\+/g, ' '));
  } catch (e) {
    return part;
  }
};

// Characters the API reads as they are, left readable in the url
const encode = (part: string): string => encodeURIComponent(part).replace(/%(5B|5D|28|29|2C|3A|3D|21|7E)/gi, (match) => decodeURIComponent(match));

/**
 * An API url's query params, in order and decoded. A param that's repeated (steve's `filter`) appears once per value
 */
export function queryParams(url: string): [string, string][] {
  const query = url.split('?').slice(1).join('?');

  return query.split('&').filter(Boolean).map((pair) => {
    const at = pair.indexOf('=');

    return at < 0 ? [decode(pair), ''] : [decode(pair.slice(0, at)), decode(pair.slice(at + 1))];
  });
}

/**
 * The url with the named params replaced. Each named param's values replace all of its own (undefined or `[]` drops
 * it), added at the end. Every other param keeps its place and encoding
 */
export function withParams(url: string, changes: Record<string, string | number | (string | number)[] | undefined>): string {
  const [path, ...rest] = url.split('?');
  const kept = rest.join('?').split('&').filter(Boolean).filter((pair) => !(decode(pair.split('=')[0]) in changes));
  const added = Object.entries(changes).flatMap(([key, value]) => {
    const values = value === undefined ? [] : [value].flat();

    return values.map((one) => `${ encode(key) }=${ encode(String(one)) }`);
  });
  const query = [...kept, ...added].join('&');

  return query ? `${ path }?${ query }` : path;
}
