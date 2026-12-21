import FleetCluster from '@shell/models/fleet.cattle.io.cluster';

describe('class FleetCluster', () => {
  it('should provide bundleInfo if correct data is present', () => {
    const fleetCluster = new FleetCluster({
      metadata: {},
      spec:     {},
      status:   { display: { readyBundles: '0/1' } },
    });

    expect(fleetCluster.bundleInfo.ready).toBe(0);
    expect(fleetCluster.bundleInfo.total).toBe(1);
    expect(Object.getOwnPropertyNames(fleetCluster.bundleInfo)).not.toContain('noValidData');
  });
  describe('should provide bundleInfo with error', () => {
    it.each([
      [''],
      ['/'],
      ['1/'],
      ['/1'],
      ['1/1/2'],
      ['a/1'],
      ['a/b'],
      ['any-string'],
      ['any-string1/string2']
    ])('with multiple scenarios of wrongful "readyBundles" data', (readyBundles) => {
      const fleetCluster = new FleetCluster({
        metadata: {},
        spec:     {},
        status:   { display: { readyBundles } },
      });

      expect(Object.getOwnPropertyNames(fleetCluster.bundleInfo)).toContain('noValidData');
    });
  });

  describe('isNotReporting', () => {
    const NOW = new Date('2026-12-21T12:00:00Z');
    const minutesAgo = (minutes: number) => new Date(NOW.getTime() - minutes * 60 * 1000).toISOString();
    const cluster = (status: Record<string, unknown> | undefined) => new FleetCluster({
      metadata: {}, spec: {}, status
    });

    beforeEach(() => {
      jest.useFakeTimers().setSystemTime(NOW);
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('should be true once its agent missed three check-ins', () => {
      expect(cluster({ agent: { lastSeen: minutesAgo(46) } }).isNotReporting).toBe(true);
    });

    it.each([
      ['it was seen recently', { agent: { lastSeen: minutesAgo(5) } }],
      ['three check-ins have only just passed', { agent: { lastSeen: minutesAgo(45) } }],
      ['its agent never said when it was seen', { agent: {} }],
      ['its agent was never seen', { agent: { lastSeen: null } }],
      ['the time cannot be read', { agent: { lastSeen: 'yesterday-ish' } }],
      ['it has no agent', {}],
      ['it has no status', undefined],
    ])('should be false when %s', (_, status) => {
      expect(cluster(status).isNotReporting).toBe(false);
    });
  });
});
