// Unit tests for release-line-actions.js, which turns an edit to branches-metadata.json into the
// list of things that edit obliges the repo to do. Editing the file is manual; this decides what
// follows from it.
import {
  majorForLine, lineForBranch, lineForMilestone, lineForShellRange, isSchemeLine, detectCut, detectEol, plan
} from '../release-line-actions';

// A line on the new scheme carries its own 2NN major in supportedShell
const schemeShell = (major: number) => ({ shell: { supportedRancher: '>= 2.17.0-0', supportedShell: `>= ${ major }.0.0 < ${ major + 3 }.0.0` } });
// A line from before the scheme ships a 3.x Shell
const preSchemeShell = { shell: { supportedRancher: '>= 2.10.0', supportedShell: '>= 3.0.0 < 4.0.0' } };

const metadata = (branches: Record<string, unknown>) => ({ branches });

// The end-of-life flag lives on the milestone, not the branch. Building it through a helper
// keeps every fixture on the real shape — when both the code and the fixtures carried it at
// branch level they agreed with each other and with nothing in branches-metadata.json.
const eolFlag = (value: boolean) => ({ milestone: { eol: value } });

// Master's milestone, and the shell block this automation rolls along behind it. The two agree
// except between a cut's metadata change merging and the master pull request going through, which
// is the only window in which a cut is outstanding.
const masterWith = (milestone: string, blockMajor: number) => ({ milestone: { version: milestone, eol: false }, ...schemeShell(blockMajor) });
const masterOn = (milestone: string) => masterWith(milestone, 217);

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

  it.each([
    ['master'], ['release-3.0'], ['release-216'], ['gh-pages'],
    // Patch branches are not release lines and carry no versioning of their own. The repo is
    // full of them and publish-shell.sh mistook them for lines (#20108), so the shape matters.
    ['release-2.17.1'], ['release-2.7.patch1'], ['release-2.6.3-patch1'],
  ])('lineForBranch rejects %p', (branch) => {
    expect(lineForBranch(branch)).toBeNull();
  });

  it.each([
    ['v2.17.0', '2.17'],
    ['2.17.0', '2.17'],
    ['v2.17.4', '2.17'],
  ])('lineForMilestone(%p) is %p', (milestone, expected) => {
    expect(lineForMilestone(milestone)).toStrictEqual(expected);
  });

  it.each([
    ['>= 217.0.0 < 220.0.0', '2.17'],
    ['>= 2100.0.0 < 2103.0.0', '2.100'],
  ])('lineForShellRange(%p) is %p', (range, expected) => {
    expect(lineForShellRange(range)).toStrictEqual(expected);
  });

  it.each([
    // a pre-scheme range names no line, and neither does an empty or malformed one
    ['>= 3.0.0 < 4.0.0'], [''], ['217'], ['latest'],
  ])('lineForShellRange rejects %p', (range) => {
    expect(lineForShellRange(range)).toBeNull();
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

  describe('a cut split across two changes, where the entry merged without the roll', () => {
    // The first change refuses, but it has merged by then, so on the second the entry is no
    // longer new. Master's milestone rolling off a line that already has an entry is the roll
    // catching up, and has to be recognised as the same cut.
    const entryOnly = metadata({
      master: masterOn('v2.17.0'), 'release-2.17': { ...eolFlag(false), ...schemeShell(217) }, 'release-2.16': { ...eolFlag(false) }
    });
    const rollLater = metadata({
      master: masterOn('v2.18.0'), 'release-2.17': { ...eolFlag(false), ...schemeShell(217) }, 'release-2.16': { ...eolFlag(false) }
    });

    it('still refuses the first change, which leaves two branches on one milestone', () => {
      expect(() => detectCut(before, entryOnly)).toThrow('still claims 2.17');
    });

    it('points at the later roll as the fix, rather than a hand-run', () => {
      expect(() => detectCut(before, entryOnly)).toThrow('rolling the milestone in a later change is picked up as the same cut');
    });

    it('picks the cut up when the roll lands', () => {
      expect(detectCut(entryOnly, rollLater)?.branch).toStrictEqual('release-2.17');
    });

    it('plans exactly what the single-change cut would have', () => {
      const after = metadata({
        master: masterOn('v2.18.0'), 'release-2.17': { ...eolFlag(false), ...schemeShell(217) }, 'release-2.16': { ...eolFlag(false) }
      });

      expect(detectCut(entryOnly, rollLater)).toStrictEqual(detectCut(before, after));
    });

    it('does not fire again on a later edit that leaves the milestone alone', () => {
      const laterEdit = metadata({ ...rollLater.branches, 'release-2.16': { ...eolFlag(true) } });

      expect(detectCut(rollLater, laterEdit)).toBeNull();
    });

    it('falls back to the previous milestone when master has no shell block to read', () => {
      // The line being cut normally comes from master's block. Without one there is nothing to
      // read, so the roll itself has to say which line moved off.
      const noBlock = (milestone: string) => ({ milestone: { version: milestone, eol: false } });
      const entryOnlyNoBlock = metadata({ master: noBlock('v2.17.0'), 'release-2.17': { ...eolFlag(false), ...schemeShell(217) } });
      const rolledNoBlock = metadata({ master: noBlock('v2.18.0'), 'release-2.17': { ...eolFlag(false), ...schemeShell(217) } });

      expect(detectCut(entryOnlyNoBlock, rolledNoBlock)?.branch).toStrictEqual('release-2.17');
    });

    it('does nothing when the milestone rolls off a line that has no entry', () => {
      // Master moved on but nobody added the branch, so there is no shell block to read and
      // nothing to prepare. Not a cut, and not an error either.
      const noEntry = metadata({ master: masterOn('v2.17.0') });
      const rolled = metadata({ master: masterOn('v2.18.0') });

      expect(detectCut(noEntry, rolled)).toBeNull();
    });

    it('refuses when the roll catches up to an entry with no shell block', () => {
      const noBlock = metadata({ master: masterOn('v2.17.0'), 'release-2.17': { ...eolFlag(false) } });
      const rolled = metadata({ master: masterOn('v2.18.0'), 'release-2.17': { ...eolFlag(false) } });

      expect(() => detectCut(noBlock, rolled)).toThrow('supportedShell starts at 217.0.0');
    });
  });

  describe('a cut split across two changes, where the entry merged without a usable shell block', () => {
    // The mirror of the case above, and the one with no way back before it was handled: the
    // milestone has rolled by the time the first change is refused, so the entry is no longer
    // new and master is no longer on the line being cut. The block arriving later is the only
    // thing left to recognise the cut by.
    const entryNoBlock = metadata({
      master: masterOn('v2.18.0'), 'release-2.17': { ...eolFlag(false) }, 'release-2.16': { ...eolFlag(false) }
    });
    const blockLater = metadata({
      master: masterOn('v2.18.0'), 'release-2.17': { ...eolFlag(false), ...schemeShell(217) }, 'release-2.16': { ...eolFlag(false) }
    });

    it('still refuses the first change, where the creators publish would have nothing to resolve', () => {
      expect(() => detectCut(before, entryNoBlock)).toThrow('supportedShell starts at 217.0.0');
    });

    it('points at the later block as the fix, rather than a hand-run', () => {
      expect(() => detectCut(before, entryNoBlock)).toThrow('adding the block in a later change is picked up as the same cut');
    });

    it('picks the cut up when the block lands, with master already rolled off the line', () => {
      expect(detectCut(entryNoBlock, blockLater)?.branch).toStrictEqual('release-2.17');
    });

    it('plans exactly what the single-change cut would have', () => {
      const after = metadata({
        master: masterOn('v2.18.0'), 'release-2.17': { ...eolFlag(false), ...schemeShell(217) }, 'release-2.16': { ...eolFlag(false) }
      });

      expect(detectCut(entryNoBlock, blockLater)).toStrictEqual(detectCut(before, after));
    });

    it('picks it up when the block was there but described another line', () => {
      const wrongBlock = metadata({
        master: masterOn('v2.18.0'), 'release-2.17': { ...eolFlag(false), ...schemeShell(218) }, 'release-2.16': { ...eolFlag(false) }
      });

      expect(detectCut(wrongBlock, blockLater)?.branch).toStrictEqual('release-2.17');
    });

    it('does not fire again once the block is in place', () => {
      const laterEdit = metadata({ ...blockLater.branches, 'release-2.16': { ...eolFlag(true) } });

      expect(detectCut(blockLater, laterEdit)).toBeNull();
    });

    it('leaves a pre-scheme line alone, which can never gain a block this reads', () => {
      // 2.16 ships a 3.x Shell and is below the floor, so its entry changing is not a cut
      const after = metadata({ ...entryNoBlock.branches, 'release-2.16': { ...eolFlag(false), ...preSchemeShell } });

      expect(detectCut(entryNoBlock, after)).toBeNull();
    });

    it('leaves an in-service line alone once master has rolled its block past it', () => {
      // Master settled on 2.19, with 2.18 and 2.17 in service. A typo in 2.17's supportedShell,
      // fixed two lines later, looks exactly like the block arriving — but no cut is outstanding,
      // and planning one would take release-2.17 from 217.4.0 back to 217.0.0 and master from
      // 219.0.0-rc.3 back to rc.1.
      const live = metadata({
        master:         masterWith('v2.19.0', 219),
        'release-2.18': { ...eolFlag(false), ...schemeShell(218) },
        'release-2.17': { ...eolFlag(false), ...schemeShell(218) }
      });
      const typoFixed = metadata({ ...live.branches, 'release-2.17': { ...eolFlag(false), ...schemeShell(217) } });

      expect(detectCut(live, typoFixed)).toBeNull();
    });

    it('leaves the newest line alone too, with master straight after it', () => {
      // The newest entry with master one line on is the ordinary state for a whole release, so
      // being newest is not what marks the cut — master's own block disagreeing with it is.
      const live = metadata({ master: masterWith('v2.19.0', 219), 'release-2.18': { ...eolFlag(false), ...schemeShell(219) } });
      const typoFixed = metadata({ ...live.branches, 'release-2.18': { ...eolFlag(false), ...schemeShell(218) } });

      expect(detectCut(live, typoFixed)).toBeNull();
    });

    it('refuses when two entries gain their block at once, since a cut prepares one line', () => {
      const twoWaiting = metadata({
        master: masterWith('v2.19.0', 217), 'release-2.17': { ...eolFlag(false) }, 'release-2.18': { ...eolFlag(false) }
      });
      const bothFixed = metadata({
        master: masterWith('v2.19.0', 217), 'release-2.17': { ...eolFlag(false), ...schemeShell(217) }, 'release-2.18': { ...eolFlag(false), ...schemeShell(218) }
      });

      expect(() => detectCut(twoWaiting, bothFixed)).toThrow('more than one release branch gained its shell block at once');
    });

    it('does not piece a cut together when the one block that lands is not the outstanding one', () => {
      // Master two lines ahead of its block means two cuts never went through. Each milestone
      // roll refused loudly at the time, and there is no one line for this route to prepare.
      const twoWaiting = metadata({
        master: masterWith('v2.19.0', 217), 'release-2.17': { ...eolFlag(false) }, 'release-2.18': { ...eolFlag(false) }
      });
      const oneFixed = metadata({ ...twoWaiting.branches, 'release-2.18': { ...eolFlag(false), ...schemeShell(218) } });

      expect(detectCut(twoWaiting, oneFixed)).toBeNull();
    });
  });

  describe('the shell block roll it describes', () => {
    it('keeps whatever support window the block was published with', () => {
      // Four lines wide rather than the usual three, to prove the width is carried rather than
      // hardcoded. The arithmetic for a move of more than one line is tested where it lives, in
      // apply-release-line-changes.test.ts — a cut can only ever move master on by one.
      const after = metadata({
        master:         { ...masterOn('v2.18.0'), shell: { supportedRancher: '>= 2.17.0-0', supportedShell: '>= 217.0.0 < 221.0.0' } },
        'release-2.17': { ...eolFlag(false), ...schemeShell(217) }
      });

      expect(detectCut(before, after).master.shellBlock.to).toStrictEqual({
        supportedRancher: '>= 2.18.0-0',
        supportedShell:   '>= 218.0.0 < 222.0.0'
      });
    });

    it.each([
      // nothing to describe: no block at all, one already on the target line, and a pre-scheme one
      ['no shell block', { shell: undefined }],
      ['a block already on the target line', { shell: { supportedShell: '>= 218.0.0 < 221.0.0' } }],
      ['a pre-scheme block', { shell: { supportedShell: '>= 3.0.0 < 4.0.0' } }],
    ])('says nothing for %s', (_label, masterExtra) => {
      const after = metadata({ master: { ...masterOn('v2.18.0'), ...masterExtra }, 'release-2.17': { ...eolFlag(false), ...schemeShell(217) } });

      expect(detectCut(before, after).master.shellBlock).toBeNull();
    });
  });

  it('cuts the release branch already stable, because the release candidates happened on master', () => {
    const after = metadata({ master: masterOn('v2.18.0'), 'release-2.17': { ...eolFlag(false), ...schemeShell(217) } });

    expect(detectCut(before, after).releaseBranch.shellVersion).not.toContain('-rc');
  });

  it('ignores a patch branch entry, which is not a release line', () => {
    const after = metadata({ ...before.branches, 'release-2.16.1': { ...eolFlag(false) } });

    expect(detectCut(before, after)).toBeNull();
  });

  it('refuses a new entry with no shell block, which half publishes the line', () => {
    // Shell resolves its version from package.json and publishes; the creators generator
    // resolves the line through this block and refuses, after Shell has already reached npm.
    const after = metadata({ master: masterOn('v2.18.0'), 'release-2.17': { ...eolFlag(false) } });

    expect(() => detectCut(before, after)).toThrow('carry a shell block whose supportedShell starts at 217.0.0');
  });

  it('refuses a new entry whose shell block describes a different line', () => {
    const after = metadata({ master: masterOn('v2.18.0'), 'release-2.17': { ...eolFlag(false), ...schemeShell(218) } });

    expect(() => detectCut(before, after)).toThrow('supportedShell starts at 217.0.0');
  });

  it('refuses an older line being added back, which is not a cut', () => {
    // Removed by mistake, or brought back for a hotfix. Without this the release pull request
    // would set release-2.15's Shell to 215.0.0, when 2.15 ships a 3.x one.
    const masterOn217 = metadata({ master: masterOn('v2.17.0') });
    const after = metadata({ master: masterOn('v2.18.0'), 'release-2.15': { ...eolFlag(false), ...schemeShell(215) } });

    expect(() => detectCut(masterOn217, after)).toThrow('master was building 2.17');
  });

  it('refuses a current line being added back once master has moved past it', () => {
    // The 2.17 floor does not catch this one — the entry looks entirely valid on its own.
    const masterOn219 = metadata({ master: masterOn('v2.19.0') });
    const after = metadata({ master: masterOn('v2.20.0'), 'release-2.17': { ...eolFlag(false), ...schemeShell(217) } });

    expect(() => detectCut(masterOn219, after)).toThrow('master was building 2.19');
  });

  it('refuses when the milestone was not rolled, since /backport would resolve to two branches', () => {
    const after = metadata({ master: masterOn('v2.17.0'), 'release-2.17': { ...eolFlag(false) } });

    expect(() => detectCut(before, after)).toThrow('still claims 2.17');
  });

  describe('a milestone mistyped at the cut', () => {
    // v2.19.0 where v2.18.0 was meant. Silent otherwise: master bumps to 219.0.0-rc.1, its shell
    // block shifts by two, and 2.18 is never versioned at all.
    const typo = metadata({ master: masterOn('v2.19.0'), 'release-2.17': { ...eolFlag(false), ...schemeShell(217) } });
    const corrected = metadata({ master: masterOn('v2.18.0'), 'release-2.17': { ...eolFlag(false), ...schemeShell(217) } });

    it('refuses the skip, which would never version the line it skipped', () => {
      expect(() => detectCut(before, typo)).toThrow('a cut of 2.17 rolls master on to 2.18, but master\'s milestone claims 2.19');
    });

    it('points at the later correction as the fix, rather than a hand-run', () => {
      expect(() => detectCut(before, typo)).toThrow('correcting the milestone in a later change is picked up as the same cut');
    });

    it('picks the cut up when the correction lands', () => {
      // The refusal has already merged by then, so the entry is no longer new and the previous
      // milestone names a line that does not exist. Master's shell block is what still knows.
      expect(detectCut(typo, corrected)?.branch).toStrictEqual('release-2.17');
    });

    it('plans exactly what the single correct change would have', () => {
      expect(detectCut(typo, corrected)).toStrictEqual(detectCut(before, corrected));
    });
  });

  it('refuses a milestone that went backwards', () => {
    // The 2.18 cut is outstanding — master's block still names 2.18 — and the milestone is
    // edited back to 2.17 instead of being left on 2.19.
    const outstanding = metadata({ master: masterWith('v2.19.0', 218), 'release-2.18': { ...eolFlag(false), ...schemeShell(218) } });
    const rolledBack = metadata({ master: masterWith('v2.17.0', 218), 'release-2.18': { ...eolFlag(false), ...schemeShell(218) } });

    expect(() => detectCut(outstanding, rolledBack)).toThrow('A cut moves master on by exactly one line');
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

    expect(detectEol(before, after)).toStrictEqual([{
      line: '2.17', branch: 'release-2.17', deprecateRange: '217.x'
    }]);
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
    ['no milestone block', {}, {}],
    ['a milestone with no eol flag', { milestone: { version: 'v2.17.0' } }, { milestone: { version: 'v2.17.0' } }],
    // This one needs `before` live and `after` carrying the stray flag. With the same entry on
    // both sides detectEol skips on wasEol whatever isEol reads, so widening isEol back to the
    // branch level would not fail it — and that is the regression the case exists to catch.
    ['eol at the old branch level, which nothing reads now', { ...eolFlag(false) }, { eol: true, ...eolFlag(false) }],
  ])('does not retire a line with %s', (_label, beforeEntry, afterEntry) => {
    const before = metadata({ 'release-2.17': { ...beforeEntry, ...schemeShell(217) } });
    const after = metadata({ 'release-2.17': { ...afterEntry, ...schemeShell(217) } });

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
    expect(result.eol).toStrictEqual([{
      line: '2.17', branch: 'release-2.17', deprecateRange: '217.x'
    }]);
  });
});
