import { DEFAULT_SETTINGS, readSettings, SETTINGS_STORAGE_KEY, writeSettings } from '../settings';

describe('settings', () => {
  let info: jest.SpyInstance;

  beforeEach(() => {
    localStorage.clear();
    info = jest.spyOn(console, 'info').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('readSettings', () => {
    it('should give the default with nothing stored', () => {
      expect(readSettings()).toStrictEqual({ exclude: ['metadata.managedFields'] });
    });

    it('should give a copy of the default', () => {
      readSettings().exclude.push('changed');

      expect(readSettings()).toStrictEqual({ exclude: ['metadata.managedFields'] });
      expect(DEFAULT_SETTINGS.exclude).toStrictEqual(['metadata.managedFields']);
    });

    it('should give the stored paths', () => {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify({ exclude: ['a'] }));

      expect(readSettings()).toStrictEqual({ exclude: ['a'] });
    });

    it('should keep a stored empty list', () => {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify({ exclude: [] }));

      expect(readSettings()).toStrictEqual({ exclude: [] });
    });

    it.each([
      ['bad JSON', '{nope'],
      ['exclude not an array', JSON.stringify({ exclude: 'a' })],
      ['exclude with a non string', JSON.stringify({ exclude: ['a', 1] })],
    ])('should give the default for %s', (_, stored) => {
      localStorage.setItem(SETTINGS_STORAGE_KEY, stored);

      expect(readSettings()).toStrictEqual({ exclude: ['metadata.managedFields'] });
    });

    it('should give the default and log when localStorage throws', () => {
      const error = new Error('denied');

      jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
        throw error;
      });

      expect(readSettings()).toStrictEqual({ exclude: ['metadata.managedFields'] });
      expect(info).toHaveBeenCalledWith(expect.any(String), error);
    });
  });

  describe('writeSettings', () => {
    it('should store the settings as JSON', () => {
      writeSettings({ exclude: ['a', 'b'] });

      expect(JSON.parse(localStorage.getItem(SETTINGS_STORAGE_KEY) as string)).toStrictEqual({ exclude: ['a', 'b'] });
    });

    it('should merge with what is stored', () => {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify({ exclude: ['a'], other: 1 }));

      writeSettings({});

      expect(JSON.parse(localStorage.getItem(SETTINGS_STORAGE_KEY) as string)).toStrictEqual({ exclude: ['a'] });
    });

    it('should not throw and should log when setItem throws', () => {
      const error = new Error('full');

      jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw error;
      });

      expect(() => writeSettings({ exclude: ['a'] })).not.toThrow();
      expect(info).toHaveBeenCalledWith(expect.any(String), error);
    });
  });
});
