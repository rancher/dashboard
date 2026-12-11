/* eslint-disable @typescript-eslint/no-var-requires */
// Unit tests for release-line-actions.js, which turns an edit to branches-metadata.json into the
// list of things that edit obliges the repo to do. Editing the file is manual; this decides what
// follows from it.
const {
  majorForLine, lineForBranch, lineForMilestone, isSchemeLine, detectCut, detectEol, plan
} = require('../release-line-actions');

// A line on the new scheme carries its own 2NN major in supportedShell
const schemeShell = (major: number) => ({ shell: { supportedRancher: '>= 2.17.0-0', supportedShell: `>= ${ major }.0.0 < ${ major + 3 }.0.0` } });
// A line from before the scheme ships a 3.x Shell
const preSchemeShell = { shell: { supportedRancher: '>= 2.10.0', supportedShell: '>= 3.0.0 < 4.0.0' } };

const metadata = (branches: Record<string, unknown>) => ({ branches });

// The end-of-life flag lives on the milestone, not the branch. Building it through a helper
// keeps every fixture on the real shape — when both the code and the fixtures carried it at
// branch level they agreed with each other and with nothing in branches-metadata.json.
const eolFlag = (value: boolean) => ({ milestone: { eol: value } });

const masterOn = (milestone: string) => ({ milestone: { version: milestone, eol: false }, ...schemeShell(217) });

describe('helpers', () => {
  it.each([
    ['2.16', '216'],
    ['2.17', '217'],
    ['2.100', '2100'],
  ])('majorForLine(%p) is %p', (line, expected) => {
    expect(majorForLine(line)).toStrictEqual(expected);
  });

  it.each([['2.16.0'], ['3.0'], ['216'], ['']])('majorForLine rejects %p', (line) => {
    expect(majorForLine(line)).toBeNull();
  });

  it.each([
    ['release-2.16', '2.16'],
    ['release-2.100', '2.100'],
  ])('lineForBranch(%p) is %p', (branch, expected) => {
    expect(lineForBranch(branch)).toStrictEqual(expected);
  });

  it.each([['master'], ['release-3.0'], ['release-216'], ['gh-pages']])('lineForBranch rejects %p', (branch) => {
    expect(lineForBranch(branch)).toBeNull();
  });

  it.each([
    ['v2.17.0', '2.17'],
    ['2.17.0', '2.17'],
    ['v2.17.4', '2.17'],
  ])('lineForMilestone(%p) is %p', (milestone, expected) => {
    expect(lineForMilestone(milestone)).toStrictEqual(expected);
  });
});

describe('fx: isSchemeLine', () => {
  it('accepts a line whose Shell range starts at its own major', () => {
    expect(isSchemeLine('2.17', schemeShell(217))).toBe(true);
  });

  it('rejects a line still shipping a 3.x Shell', () => {
    expect(isSchemeLine('2.16', preSchemeShell)).toBe(false);
  });

  it('rejects a line whose Shell range belongs to a different line', () => {
    expect(isSchemeLine('2.18', schemeShell(217))).toBe(false);
  });

  it('rejects everything before 2.17, even given a matching 2NN block', () => {
    // The floor is not a preference — no metadata can opt an older line in, because its npm
    // versions are shared with every other pre-scheme line.
    expect(isSchemeLine('2.16', schemeShell(216))).toBe(false);
    expect(isSchemeLine('2.15', schemeShell(215))).toBe(false);
  });

  it('rejects a line with no shell block at all', () => {
    expect(isSchemeLine('2.17', { ...eolFlag(false) })).toBe(false);
  });
});

describe('fx: detectCut', () => {
  const before = metadata({ master: masterOn('v2.17.0'), 'release-2.16': { ...eolFlag(false) } });

  it('returns nothing when no release branch was added', () => {
    expect(detectCut(before, before)).toBeNull();
  });

  it('works out both sides of a cut', () => {
    const after = metadata({
      master: masterOn('v2.18.0'), 'release-2.17': { ...eolFlag(false), ...schemeShell(217) }, 'release-2.16': { ...eolFlag(false) }
    });

    expect(detectCut(before, after)).toStrictEqual({
      line:          '2.17',
      branch:        'release-2.17',
      releaseBranch: { shellVersion: '217.0.0', creatorsVersion: '217.0.0' },
      master:        {
        line:            '2.18',
        shellVersion:    '218.0.0-rc.1',
        creatorsVersion: '218.0.0-rc.1',
        shellBlock:      {
          from: { supportedRancher: '>= 2.17.0-0', supportedShell: '>= 217.0.0 < 220.0.0' },
          to:   { supportedRancher: '>= 2.18.0-0', supportedShell: '>= 218.0.0 < 221.0.0' }
        }
      }
    });
  });

  describe('the shell block roll it describes', () => {
    it('shifts by the number of lines moved, keeping the support window', () => {
      const after = metadata({
        master: { ...masterOn('v2.20.0'), shell: { supportedRancher: '>= 2.17.0-0', supportedShell: '>= 217.0.0 < 220.0.0' } },
        'release-2.17': { ...eolFlag(false), ...schemeShell(217) }
      });

      expect(detectCut(before, after).master.shellBlock.to).toStrictEqual({
        supportedRancher: '>= 2.20.0-0',
        supportedShell:   '>= 220.0.0 < 223.0.0'
      });
    });

    it.each([
      // nothing to describe: no block at all, one already on the target line, and a pre-scheme one
      ['no shell block', { shell: undefined }],
      ['a block already on the target line', { shell: { supportedShell: '>= 218.0.0 < 221.0.0' } }],
      ['a pre-scheme block', { shell: { supportedShell: '>= 3.0.0 < 4.0.0' } }],
    ])('says nothing for %s', (_label, masterExtra) => {
      const after = metadata({
        master: { ...masterOn('v2.18.0'), ...masterExtra }, 'release-2.17': { ...eolFlag(false), ...schemeShell(217) }
      });

      expect(detectCut(before, after).master.shellBlock).toBeNull();
    });
  });

  it('cuts the release branch already stable, because the release candidates happened on master', () => {
    const after = metadata({ master: masterOn('v2.18.0'), 'release-2.17': { ...eolFlag(false) } });

    expect(detectCut(before, after).releaseBranch.shellVersion).not.toContain('-rc');
  });

  it('refuses when the milestone was not rolled, since /backport would resolve to two branches', () => {
    const after = metadata({ master: masterOn('v2.17.0'), 'release-2.17': { ...eolFlag(false) } });

    expect(() => detectCut(before, after)).toThrow('still claims 2.17');
  });

  it('refuses when the milestone names no release line', () => {
    const after = metadata({ master: { milestone: { version: 'next' } }, 'release-2.17': { ...eolFlag(false) } });

    expect(() => detectCut(before, after)).toThrow('names no release line');
  });

  it('refuses when two release branches appear at once', () => {
    const after = metadata({
      master: masterOn('v2.19.0'), 'release-2.17': { ...eolFlag(false) }, 'release-2.18': { ...eolFlag(false) }
    });

    expect(() => detectCut(before, after)).toThrow('more than one release branch');
  });

  it('ignores non-release branches being added', () => {
    const after = metadata({ ...before.branches, 'gh-pages': { ...eolFlag(false) } });

    expect(detectCut(before, after)).toBeNull();
  });
});

describe('fx: detectEol', () => {
  it('retires a line on the new scheme, naming a range that belongs to it alone', () => {
    const before = metadata({ 'release-2.17': { ...eolFlag(false), ...schemeShell(217) } });
    const after = metadata({ 'release-2.17': { ...eolFlag(true), ...schemeShell(217) } });

    expect(detectEol(before, after)).toStrictEqual([{ line: '2.17', branch: 'release-2.17', deprecateRange: '217.x' }]);
  });

  it('skips a pre-scheme line, whose npm versions are shared with every other pre-scheme line', () => {
    const before = metadata({ 'release-2.16': { ...eolFlag(false), ...preSchemeShell } });
    const after = metadata({ 'release-2.16': { ...eolFlag(true), ...preSchemeShell } });
    const [retired] = detectEol(before, after);

    expect(retired.deprecateRange).toBeUndefined();
    expect(retired.skipped).toContain('not on the release-line versioning scheme');
  });

  it('does nothing for a line that was already retired', () => {
    const eol = metadata({ 'release-2.17': { ...eolFlag(true), ...schemeShell(217) } });

    expect(detectEol(eol, eol)).toStrictEqual([]);
  });

  it('does nothing while a line is still live', () => {
    const live = metadata({ 'release-2.17': { ...eolFlag(false), ...schemeShell(217) } });

    expect(detectEol(live, live)).toStrictEqual([]);
  });

  it.each([
    // the optional chaining in isEol is load-bearing: branches-metadata.json has entries with
    // no milestone block at all, and a missing flag is not a retirement
    ['no milestone block', {}],
    ['a milestone with no eol flag', { milestone: { version: 'v2.17.0' } }],
    ['eol at the old branch level, which nothing reads now', { eol: true, milestone: { version: 'v2.17.0' } }],
  ])('does not retire a line with %s', (_label, entry) => {
    const before = metadata({ 'release-2.17': { ...entry, ...schemeShell(217) } });
    const after = metadata({ 'release-2.17': { ...entry, ...schemeShell(217) } });

    expect(detectEol(before, after)).toStrictEqual([]);
  });

  it('retires more than one line at once', () => {
    const before = metadata({ 'release-2.17': { ...eolFlag(false), ...schemeShell(217) }, 'release-2.18': { ...eolFlag(false), ...schemeShell(218) } });
    const after = metadata({ 'release-2.17': { ...eolFlag(true), ...schemeShell(217) }, 'release-2.18': { ...eolFlag(true), ...schemeShell(218) } });

    expect(detectEol(before, after).map((r: { deprecateRange: string }) => r.deprecateRange)).toStrictEqual(['217.x', '218.x']);
  });
});

describe('fx: plan', () => {
  it('is empty when the edit changed nothing that matters', () => {
    const same = metadata({ master: masterOn('v2.18.0'), 'release-2.17': { ...eolFlag(false), ...schemeShell(217) } });

    expect(plan(same, same)).toStrictEqual({ cut: null, eol: [] });
  });

  it('reports a cut and a retirement from the same edit', () => {
    const before = metadata({ master: masterOn('v2.19.0'), 'release-2.17': { ...eolFlag(false), ...schemeShell(217) } });
    const after = metadata({
      master: masterOn('v2.20.0'), 'release-2.19': { ...eolFlag(false), ...schemeShell(219) }, 'release-2.17': { ...eolFlag(true), ...schemeShell(217) }
    });
    const result = plan(before, after);

    expect(result.cut.line).toStrictEqual('2.19');
    expect(result.eol).toStrictEqual([{ line: '2.17', branch: 'release-2.17', deprecateRange: '217.x' }]);
  });
});
