import { POD } from '@shell/config/types';
import { POD_LAST_RESTART_FIELD, POD_RESTART_FIELD } from '@shell/types/resources/pod';
import { podTableHeaders } from '@shell/utils/pod';

describe('podTableHeaders', () => {
  const podSchema = { id: POD };
  const clientHeaders = [{ name: 'name', sort: ['nameSort'] }];
  const paginatedHeaders: any[] = [
    { name: 'name', sort: ['metadata.name'] },
    { name: 'restarts', sort: [POD_RESTART_FIELD, 'metadata.name'] },
    { name: 'lastRestart', sort: [POD_LAST_RESTART_FIELD, 'metadata.name'] },
    { name: 'age', sort: 'creationTimestamp:desc' },
    { name: 'unsortable', sort: false },
    { name: 'nosort' },
  ];

  const getters = (paginationEnabled?: jest.Mock, headersFor = jest.fn((schema: any, paginated?: boolean) => (paginated ? paginatedHeaders : clientHeaders))): any => ({
    'type-map/headersFor': headersFor,
    ...(paginationEnabled ? { 'cluster/paginationEnabled': paginationEnabled } : {}),
  });

  describe('when pagination is disabled for pods', () => {
    it('should return the client headers', () => {
      expect(podTableHeaders(getters(jest.fn().mockReturnValue(false)), podSchema)).toStrictEqual(clientHeaders);
    });

    it('should ask for the headers without the pagination argument', () => {
      const headersFor = jest.fn().mockReturnValue(clientHeaders);

      podTableHeaders(getters(jest.fn().mockReturnValue(false), headersFor), podSchema);

      expect(headersFor).toHaveBeenCalledWith(podSchema);
    });
  });

  describe('when pagination is enabled for pods', () => {
    const headers = () => podTableHeaders(getters(jest.fn().mockReturnValue(true)), podSchema);

    it('should ask for the paginated headers', () => {
      const headersFor = jest.fn().mockReturnValue([]);

      podTableHeaders(getters(jest.fn().mockReturnValue(true), headersFor), podSchema);

      expect(headersFor).toHaveBeenCalledWith(podSchema, true);
    });

    it.each([
      ['restarts', ['restartsCountSort', 'metadata.name']],
      ['lastRestart', ['restartsLastSort', 'metadata.name']],
    ])('should rewrite the %s sort to the getter that sorts like vai, keeping other entries in order', (name, expected) => {
      expect(headers().find((h: any) => h.name === name)?.sort).toStrictEqual(expected);
    });

    it.each([
      ['a string', 'age'],
      ['false', 'unsortable'],
      ['missing', 'nosort'],
      ['without a restarts field', 'name'],
    ])('should return a header whose sort is %s as it is', (_, name) => {
      const original = paginatedHeaders.find((h: any) => h.name === name);

      expect(headers().find((h: any) => h.name === name)).toBe(original);
    });

    it('should not mutate the headers from the store', () => {
      headers();

      expect(paginatedHeaders[1].sort).toStrictEqual([POD_RESTART_FIELD, 'metadata.name']);
    });
  });

  it('should ask whether pagination is enabled for the pod type', () => {
    const paginationEnabled = jest.fn().mockReturnValue(false);

    podTableHeaders(getters(paginationEnabled), podSchema);

    expect(paginationEnabled).toHaveBeenCalledWith({ id: POD });
  });

  it('should treat a store without the paginationEnabled getter as disabled', () => {
    expect(podTableHeaders(getters(), podSchema)).toStrictEqual(clientHeaders);
  });
});
