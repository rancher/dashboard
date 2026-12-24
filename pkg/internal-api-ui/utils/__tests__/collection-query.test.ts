import {
  buildVaiFilter, buildVaiSort, normanFilterParam, normanFilters, normanFilterValues, parseVaiFilter, parseVaiSort, queryParams, VaiFilter, VaiOperator, withParams
} from '../collection-query';

describe('collection-query', () => {
  describe('queryParams', () => {
    it.each([
      ['no query', '/v1/pods', []],
      ['an empty query', '/v1/pods?', []],
      ['one param', '/v1/pods?limit=5', [['limit', '5']]],
      ['repeated params in order', '/v1/pods?filter=a=b&sort=x&filter=c=d', [['filter', 'a=b'], ['sort', 'x'], ['filter', 'c=d']]],
      ['+ decoded as a space', '/v1/pods?filter=a+b', [['filter', 'a b']]],
      ['%20 decoded as a space', '/v1/pods?filter=a%20b', [['filter', 'a b']]],
      ['a param without =', '/v1/pods?flag&limit=5', [['flag', ''], ['limit', '5']]],
      ['a malformed % kept as is', '/v1/pods?filter=100%', [['filter', '100%']]],
      ['a ? in a value', '/v1/pods?filter=a?b', [['filter', 'a?b']]],
    ])('should read %s', (_name, url, expected) => {
      expect(queryParams(url)).toStrictEqual(expected);
    });
  });

  describe('withParams', () => {
    it('should replace every occurrence of a named param and append its value at the end', () => {
      expect(withParams('/v1/pods?filter=a&x=1&filter=b', { filter: 'c' })).toBe('/v1/pods?x=1&filter=c');
    });

    it('should keep other params in order with their original encoding', () => {
      expect(withParams('/v1/pods?b=%20x&a=1+2&c=3', { d: 'v' })).toBe('/v1/pods?b=%20x&a=1+2&c=3&d=v');
    });

    it.each([
      ['undefined', undefined],
      ['an empty array', []],
    ])('should drop a param given %s', (_name, value) => {
      expect(withParams('/v1/pods?limit=5&x=1', { limit: value })).toBe('/v1/pods?x=1');
    });

    it('should add one param per value of an array', () => {
      expect(withParams('/v1/pods', { filter: ['a=1', 'b=2'] })).toBe('/v1/pods?filter=a=1&filter=b=2');
    });

    it('should write numbers', () => {
      expect(withParams('/v1/pods', { pagesize: 25 })).toBe('/v1/pods?pagesize=25');
    });

    it('should leave [ ] ( ) , : = ! ~ readable', () => {
      expect(withParams('/v1/pods', { filter: 'a[b](c),d:e=f!g~h' })).toBe('/v1/pods?filter=a[b](c),d:e=f!g~h');
    });

    it('should leave / readable', () => {
      expect(withParams('/v1/pods', { filter: 'metadata.labels[a/b]=x' })).toBe('/v1/pods?filter=metadata.labels[a/b]=x');
    });

    it('should encode spaces, & and #', () => {
      expect(withParams('/v1/pods', { filter: 'a b&c#d' })).toBe('/v1/pods?filter=a%20b%26c%23d');
    });

    it('should leave no ? when no params are left', () => {
      expect(withParams('/v1/pods?limit=5', { limit: undefined })).toBe('/v1/pods');
    });
  });

  describe('parseVaiFilter', () => {
    it.each<[string, string, VaiFilter]>([
      ['equals', 'a.b=x', {
        field: 'a.b', operator: '=', value: 'x'
      }],
      ['== as equals', 'a==x', {
        field: 'a', operator: '=', value: 'x'
      }],
      ['not equals', 'a!=x', {
        field: 'a', operator: '!=', value: 'x'
      }],
      ['contains', 'a~x', {
        field: 'a', operator: '~', value: 'x'
      }],
      ['not contains', 'a!~x', {
        field: 'a', operator: '!~', value: 'x'
      }],
      ['less than', 'a<3', {
        field: 'a', operator: '<', value: '3'
      }],
      ['greater than', 'a>3', {
        field: 'a', operator: '>', value: '3'
      }],
      ['in', 'a in (x,y)', {
        field: 'a', operator: 'in', value: 'x,y'
      }],
      ['notin, case insensitive', 'a NOTIN (x, y)', {
        field: 'a', operator: 'notin', value: 'x, y'
      }],
      ['a bare field as exists', 'metadata.name', {
        field: 'metadata.name', operator: 'exists', value: ''
      }],
      ['!field as not exists', '!metadata.name', {
        field: 'metadata.name', operator: '!exists', value: ''
      }],
      ['a label with brackets', 'metadata.labels[app.kubernetes.io/name]=x', {
        field: 'metadata.labels[app.kubernetes.io/name]', operator: '=', value: 'x'
      }],
      ['a quoted value', 'a="x y"', {
        field: 'a', operator: '=', value: 'x y'
      }],
      ['a quoted value with an escaped quote', 'a="say \\"hi\\""', {
        field: 'a', operator: '=', value: 'say "hi"'
      }],
      ['a quoted value with an escaped quote and an escaped backslash', 'a="a\\"b\\\\c"', {
        field: 'a', operator: '=', value: 'a"b\\c'
      }],
      ['a quoted value with a comma', 'a="x,y"', {
        field: 'a', operator: '=', value: 'x,y'
      }],
    ])('should parse %s', (_name, param, expected) => {
      expect(parseVaiFilter(param)).toStrictEqual(expected);
    });

    it.each([
      ['an unquoted comma list', 'a=x,b=y'],
      ['an OR of quoted values', 'metadata.name="x y",metadata.namespace="z w"'],
      ['no field', '=x'],
      ['junk', 'a b c'],
      ['an empty param', ''],
    ])('should give undefined for %s', (_name, param) => {
      expect(parseVaiFilter(param)).toBeUndefined();
    });

    it('should give a row with an empty value for a field and = with nothing after', () => {
      expect(parseVaiFilter('a=')).toStrictEqual({
        field: 'a', operator: '=', value: ''
      });
    });
  });

  describe('buildVaiFilter', () => {
    it.each<[VaiOperator, string, string]>([
      ['=', 'x', 'a=x'],
      ['!=', 'x', 'a!=x'],
      ['~', 'x', 'a~x'],
      ['!~', 'x', 'a!~x'],
      ['<', '3', 'a<3'],
      ['>', '3', 'a>3'],
      ['in', 'x,y', 'a in (x,y)'],
      ['notin', 'x,y', 'a notin (x,y)'],
      ['exists', '', 'a'],
      ['!exists', '', '!a'],
    ])('should build %s', (operator, value, expected) => {
      expect(buildVaiFilter({
        field: 'a', operator, value
      })).toBe(expected);
    });

    it.each([
      ['letters, digits, _, . and -', 'my_v-1.2', 'a=my_v-1.2'],
      ['a space', 'x y', 'a="x y"'],
      ['a comma', 'x,y', 'a="x,y"'],
      ['a quote, escaped', 'say "hi"', 'a="say \\"hi\\""'],
      ['a quote and a backslash, both escaped', 'a"b\\c', 'a="a\\"b\\\\c"'],
      ['nothing', '', 'a='],
    ])('should write a value with %s', (_name, value, expected) => {
      expect(buildVaiFilter({
        field: 'a', operator: '=', value
      })).toBe(expected);
    });

    it.each(['in', 'notin'] as const)('should build %s from a list with spaces and empty entries', (operator) => {
      expect(buildVaiFilter({
        field: 'a', operator, value: 'a, b,,c'
      })).toBe(`a ${ operator } (a,b,c)`);
    });

    it.each<VaiFilter>([
      {
        field: 'a.b', operator: '=', value: 'x'
      },
      {
        field: 'a', operator: '!=', value: 'x y'
      },
      {
        field: 'a', operator: '~', value: 'say "hi"'
      },
      {
        field: 'a', operator: '=', value: 'a"b\\c'
      },
      {
        field: 'a', operator: 'in', value: 'x,y'
      },
      {
        field: 'a', operator: 'notin', value: 'x,y'
      },
      {
        field: 'a', operator: '<', value: '3'
      },
      {
        field: 'a', operator: 'exists', value: ''
      },
      {
        field: 'a', operator: '!exists', value: ''
      },
    ])('should round trip with parseVaiFilter: %j', (filter) => {
      expect(parseVaiFilter(buildVaiFilter(filter))).toStrictEqual(filter);
    });
  });

  describe('normanFilters', () => {
    const collectionFilters = {
      name:       { modifiers: ['eq', 'prefix', 'in', 'notin'] },
      state:      { modifiers: ['ne'] },
      cluster_id: { modifiers: ['eq', 'ne'] },
    };

    it('should read <field>=v as eq', () => {
      expect(normanFilters('/v3/clusters?name=a', collectionFilters)).toStrictEqual([{
        param: 'name', field: 'name', modifier: 'eq', value: 'a'
      }]);
    });

    it('should read <field>_<modifier>=v when the field lists the modifier', () => {
      expect(normanFilters('/v3/clusters?name_prefix=a', collectionFilters)).toStrictEqual([{
        param: 'name_prefix', field: 'name', modifier: 'prefix', value: 'a'
      }]);
    });

    it('should ignore a modifier the field does not list', () => {
      expect(normanFilters('/v3/clusters?state_prefix=a', collectionFilters)).toStrictEqual([]);
    });

    it('should ignore a modifier on a field that is not in collectionFilters', () => {
      expect(normanFilters('/v3/clusters?other_ne=a', collectionFilters)).toStrictEqual([]);
    });

    it('should ignore limit, marker, sort and an unknown field', () => {
      expect(normanFilters('/v3/clusters?limit=5&marker=m&sort=name&unknown=1', collectionFilters)).toStrictEqual([]);
    });

    it('should read a field with an underscore in its name', () => {
      expect(normanFilters('/v3/clusters?cluster_id=c-1&cluster_id_ne=c-2', collectionFilters)).toStrictEqual([
        {
          param: 'cluster_id', field: 'cluster_id', modifier: 'eq', value: 'c-1'
        },
        {
          param: 'cluster_id_ne', field: 'cluster_id', modifier: 'ne', value: 'c-2'
        },
      ]);
    });

    it('should ignore everything without collectionFilters', () => {
      expect(normanFilters('/v3/clusters?name=a')).toStrictEqual([]);
    });

    it.each(['in', 'notin'])('should join repeated name_%s params into one filter', (modifier) => {
      expect(normanFilters(`/v3/clusters?name_${ modifier }=a&name_${ modifier }=b`, collectionFilters)).toStrictEqual([{
        param: `name_${ modifier }`, field: 'name', modifier, value: 'a,b'
      }]);
    });

    it('should keep repeated eq and ne params as separate filters', () => {
      expect(normanFilters('/v3/clusters?name=a&name=b&cluster_id_ne=c&cluster_id_ne=d', collectionFilters)).toHaveLength(4);
    });
  });

  describe('normanFilterValues', () => {
    it.each(['in', 'notin'])('should split a %s list, trimmed and without empty entries', (modifier) => {
      expect(normanFilterValues({
        field: 'name', modifier, value: 'a, b,,c'
      })).toStrictEqual(['a', 'b', 'c']);
    });

    it.each(['eq', 'prefix', 'ne'])('should give %s as one value, commas kept', (modifier) => {
      expect(normanFilterValues({
        field: 'name', modifier, value: 'a, b'
      })).toStrictEqual(['a, b']);
    });
  });

  describe('normanFilterParam', () => {
    it('should be the field for eq', () => {
      expect(normanFilterParam({
        field: 'name', modifier: 'eq', value: ''
      })).toBe('name');
    });

    it('should be <field>_<modifier> otherwise', () => {
      expect(normanFilterParam({
        field: 'name', modifier: 'prefix', value: ''
      })).toBe('name_prefix');
    });
  });

  describe('parseVaiSort', () => {
    it('should give ascending and descending rows', () => {
      expect(parseVaiSort('a.b,-c.d')).toStrictEqual([
        { field: 'a.b', ascending: true },
        { field: 'c.d', ascending: false },
      ]);
    });

    it('should trim spaces and drop empty entries', () => {
      expect(parseVaiSort(' a , ,-b,')).toStrictEqual([
        { field: 'a', ascending: true },
        { field: 'b', ascending: false },
      ]);
    });

    it.each([undefined, ''])('should give no rows for %p', (param) => {
      expect(parseVaiSort(param)).toStrictEqual([]);
    });
  });

  describe('buildVaiSort', () => {
    it('should build rows back to a.b,-c.d', () => {
      expect(buildVaiSort([
        { field: 'a.b', ascending: true },
        { field: 'c.d', ascending: false },
      ])).toBe('a.b,-c.d');
    });

    it('should leave out rows without a field', () => {
      expect(buildVaiSort([
        { field: '', ascending: true },
        { field: '  ', ascending: false },
        { field: 'a', ascending: false },
      ])).toBe('-a');
    });

    it('should give undefined for no rows', () => {
      expect(buildVaiSort([])).toBeUndefined();
    });
  });
});
