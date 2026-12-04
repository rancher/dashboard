/* eslint-disable @typescript-eslint/no-var-requires */
// Unit tests for deprecate-release-line.js. `npm deprecate` writes straight to the public
// registry and has no transactional undo, so these cover the refusals rather than the happy
// path — what the script will not do matters more than what it will.
//
// The two refusals that need the registry (a range matching nothing, and `latest` falling inside
// the range) have their decision logic tested here; the lookups themselves are not mocked.
const {
  SCHEME_FROM_MINOR, validateTarget, versionsOutsideLine, latestIsInRange
} = require('../deprecate-release-line');

describe('the 2.17 floor', () => {
  it('agrees with the detector about where the scheme starts', () => {
    const actions = require('../release-line-actions');

    expect(SCHEME_FROM_MINOR).toStrictEqual(actions.SCHEME_FROM_MINOR);
  });

  it.each([['2.16'], ['2.15'], ['2.11'], ['2.10']])('refuses %p, which predates the scheme', (line) => {
    expect(() => validateTarget(line, '216.x')).toThrow('predates the release-line versioning scheme');
  });

  it('explains why, rather than just refusing', () => {
    expect(() => validateTarget('2.16', '216.x')).toThrow('shared with every other pre-scheme line');
  });

  it('cannot be opted out of by passing the matching range', () => {
    expect(() => validateTarget('2.16', '216.x')).toThrow();
  });
});

describe('fx: validateTarget', () => {
  it.each([
    ['2.17', '217.x', '217'],
    ['2.18', '218.x', '218'],
    ['2.100', '2100.x', '2100'],
  ])('accepts %p with its own range and returns the major', (line, range, expected) => {
    expect(validateTarget(line, range)).toStrictEqual(expected);
  });

  it('refuses a range belonging to another line', () => {
    expect(() => validateTarget('2.17', '218.x')).toThrow('is not "217.x"');
  });

  it('refuses the pre-scheme 3.x range outright', () => {
    expect(() => validateTarget('2.17', '3.x')).toThrow('is not "217.x"');
  });

  it('refuses a range wide enough to reach other lines', () => {
    expect(() => validateTarget('2.17', '>= 217.0.0')).toThrow('is not "217.x"');
  });

  it('refuses a bare major with no range', () => {
    expect(() => validateTarget('2.17', '217')).toThrow('is not "217.x"');
  });

  it.each([['master'], ['release-2.17'], ['2.17.0'], ['3.0'], ['']])('refuses %p as a line', (line) => {
    expect(() => validateTarget(line, '217.x')).toThrow('does not name a Rancher release line');
  });
});

describe('fx: versionsOutsideLine', () => {
  it('passes a list entirely on the line', () => {
    expect(versionsOutsideLine(['217.0.0', '217.0.1', '217.1.0'], '217')).toStrictEqual([]);
  });

  it('catches a version from another line', () => {
    expect(versionsOutsideLine(['217.0.1', '218.0.0'], '217')).toStrictEqual(['218.0.0']);
  });

  it('catches a pre-scheme version', () => {
    expect(versionsOutsideLine(['3.0.16'], '217')).toStrictEqual(['3.0.16']);
  });

  it('treats a prerelease on the line as on the line, since a retirement takes its RCs too', () => {
    expect(versionsOutsideLine(['217.0.0-rc.1'], '217')).toStrictEqual([]);
  });
});

describe('fx: latestIsInRange', () => {
  it('refuses when latest is on the line being retired', () => {
    expect(latestIsInRange('217.0.4', '217')).toBe(true);
  });

  it('allows when latest has already moved on', () => {
    expect(latestIsInRange('218.0.1', '217')).toBe(false);
  });

  it('allows when latest is still a pre-scheme version', () => {
    expect(latestIsInRange('3.0.14', '217')).toBe(false);
  });

  it('allows when there is no latest at all', () => {
    expect(latestIsInRange(undefined, '217')).toBe(false);
  });
});
