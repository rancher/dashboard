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
const encode = (part: string): string => encodeURIComponent(part).replace(/%(5B|5D|28|29|2C|3A|3D|21|7E|2F)/gi, (match) => decodeURIComponent(match));

/**
 * An API url's query params, in order and decoded. A param that's repeated (steve's `filter`) appears once per value
 *
 * @param url an API url
 * @returns each param's name and value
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
 *
 * @param url an API url
 * @param changes each param to replace, and its new value or values
 * @returns the url with them replaced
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

/**
 * vai's filter operators (steve `sqlpartition/queryparser`). `exists` and `!exists` are written as the bare field and
 * `!<field>`
 */
export const VAI_OPERATORS = ['=', '!=', '~', '!~', 'in', 'notin', '<', '>', 'exists', '!exists'] as const;

export type VaiOperator = typeof VAI_OPERATORS[number];

/**
 * Each operator's name, for its label's translation key
 */
export const VAI_OPERATOR_NAMES: Record<VaiOperator, string> = {
  '=':       'equals',
  '!=':      'notEquals',
  '~':       'contains',
  '!~':      'notContains',
  in:        'in',
  notin:     'notIn',
  '<':       'lessThan',
  '>':       'greaterThan',
  exists:    'exists',
  '!exists': 'notExists',
};

export interface VaiFilter {
  field: string,
  operator: VaiOperator,
  /** A comma separated list for `in` / `notin`, nothing for `exists` / `!exists` */
  value: string,
}

const VAI_FIELD = '[^\\s=!~<>(),"]+';
const VAI_COMPARE = new RegExp(`^(${ VAI_FIELD })\\s*(!=|!~|==|=|~|<|>)\\s*(.*)$`);
const VAI_SET = new RegExp(`^(${ VAI_FIELD })\\s+(in|notin)\\s*\\((.*)\\)$`, 'i');
const VAI_EXISTS = new RegExp(`^(!?)(${ VAI_FIELD })$`);
// Values the dashboard sends without quotes
const VAI_PLAIN_VALUE = /^[\w.-]*$/;

/**
 * One `filter` param as a row, or undefined when a row can't show it: several requirements ORed with commas, or
 * anything else typed into the url
 *
 * @param param a `filter` param's value
 * @returns the row, or undefined
 */
export function parseVaiFilter(param: string): VaiFilter | undefined {
  const text = param.trim();
  const set = text.match(VAI_SET);

  if (set) {
    return {
      field: set[1], operator: set[2].toLowerCase() as VaiOperator, value: set[3].trim()
    };
  }

  const exists = text.match(VAI_EXISTS);

  if (exists) {
    return {
      field: exists[2], operator: exists[1] ? '!exists' : 'exists', value: ''
    };
  }

  const compare = text.match(VAI_COMPARE);

  if (!compare) {
    return undefined;
  }

  const raw = compare[3].trim();
  // One quoted value only: `"a","b"` is an OR
  const quoted = raw.match(/^"((?:[^"\\]|\\.)*)"$/);

  // An unquoted comma starts another requirement (OR)
  if (!quoted && raw.includes(',')) {
    return undefined;
  }

  return {
    field: compare[1], operator: (compare[2] === '==' ? '=' : compare[2]) as VaiOperator, value: quoted ? quoted[1].replace(/\\(.)/g, '$1') : raw
  };
}

/**
 * A row as a `filter` param. A value with more than letters, digits, `_`, `.` and `-` is quoted, as the dashboard does
 *
 * @param filter the row
 * @returns the `filter` param's value
 */
export function buildVaiFilter({ field, operator, value }: VaiFilter): string {
  switch (operator) {
  case 'exists':
    return field;
  case '!exists':
    return `!${ field }`;
  case 'in':
  case 'notin':
    return `${ field } ${ operator } (${ value.split(',').map((one) => one.trim()).filter(Boolean).join(',') })`;
  default:
    return `${ field }${ operator }${ VAI_PLAIN_VALUE.test(value) ? value : `"${ value.replace(/["\\]/g, '\\$&') }"` }`;
  }
}

export interface NormanFilter {
  field: string,
  modifier: string,
  value: string,
}

// norman reads these modifiers' values from the param repeated, not from a comma list
const NORMAN_LIST_MODIFIERS = ['in', 'notin'];

/**
 * norman's filter params: `<field>=<value>` (`eq`) or `<field>_<modifier>=<value>`, for the fields its schema's
 * `collectionFilters` lists. Each comes with the param it was read from. An `in` / `notin` param's repeats are one
 * filter, its values joined with commas
 *
 * @param url an API url
 * @param collectionFilters the type schema's `collectionFilters`
 * @returns the filters, in the url's order
 */
export function normanFilters(url: string, collectionFilters: Record<string, { modifiers?: string[] }> = {}): (NormanFilter & { param: string })[] {
  const filters = queryParams(url).flatMap(([param, value]) => {
    if (collectionFilters[param]) {
      return [{
        param, field: param, modifier: 'eq', value
      }];
    }

    const modified = param.match(/^(.+)_([a-z]+)$/);

    if (modified && collectionFilters[modified[1]]?.modifiers?.includes(modified[2])) {
      return [{
        param, field: modified[1], modifier: modified[2], value
      }];
    }

    return [];
  });

  return filters.reduce((all: (NormanFilter & { param: string })[], filter) => {
    const list = NORMAN_LIST_MODIFIERS.includes(filter.modifier) && all.find((other) => other.param === filter.param);

    if (list) {
      list.value = `${ list.value },${ filter.value }`;
    } else {
      all.push(filter);
    }

    return all;
  }, []);
}

/**
 * A norman filter's values, one per param: an `in` / `notin` filter's comma separated list split up
 *
 * @param filter the filter
 * @returns its values
 */
export const normanFilterValues = ({ modifier, value }: NormanFilter): string[] => (NORMAN_LIST_MODIFIERS.includes(modifier) ? value.split(',').map((one) => one.trim()).filter(Boolean) : [value]);

export interface VaiSort {
  field: string,
  ascending: boolean,
}

/**
 * vai's `sort` param (`a.b,-c.d`: a `-` sorts that field descending) as rows
 *
 * @param param the `sort` param's value
 * @returns the rows
 */
export function parseVaiSort(param = ''): VaiSort[] {
  return param.split(',').map((field) => field.trim()).filter(Boolean).map((field) => (field.startsWith('-') ? { field: field.slice(1), ascending: false } : { field, ascending: true }));
}

/**
 * Rows as vai's `sort` param, or undefined when there are none
 *
 * @param rows the rows
 * @returns the `sort` param's value, or undefined
 */
export function buildVaiSort(rows: VaiSort[]): string | undefined {
  const fields = rows.filter((row) => row.field.trim()).map((row) => `${ row.ascending ? '' : '-' }${ row.field.trim() }`);

  return fields.length ? fields.join(',') : undefined;
}

/**
 * A norman filter row's param name
 *
 * @param filter the row
 * @returns `<field>` for `eq`, else `<field>_<modifier>`
 */
export const normanFilterParam = ({ field, modifier }: NormanFilter): string => (modifier === 'eq' ? field : `${ field }_${ modifier }`);
