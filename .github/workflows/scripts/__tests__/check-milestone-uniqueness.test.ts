/* eslint-disable @typescript-eslint/no-var-requires */
// Unit tests for check-milestone-uniqueness.js, the PR check that stops two branches claiming
// the same milestone. A branch cut recreates that clash every time unless master's milestone is
// rolled in the same change, and a duplicate makes `/backport <milestone>` ambiguous.
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

const { execFileSync } = require('child_process');

const SCRIPT = path.resolve(__dirname, '../check-milestone-uniqueness.js');

let workDir: string;

const metadataFile = (branches: Record<string, unknown>) => {
  const file = path.join(workDir, 'branches-metadata.json');

  fs.writeFileSync(file, JSON.stringify({ branches }, null, 2));

  return file;
};

const check = (file: string) => {
  try {
    return { ok: true, output: execFileSync('node', [SCRIPT, file], { encoding: 'utf8' }) };
  } catch (e: any) {
    return { ok: false, output: String(e.stderr || e.stdout || e.message) };
  }
};

const on = (version: string) => ({ milestone: { version } });

beforeEach(() => {
  workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'milestone-'));
});

afterEach(() => {
  fs.rmSync(workDir, { recursive: true, force: true });
});

describe('fx: check-milestone-uniqueness', () => {
  it('passes when every branch claims a different milestone', () => {
    const result = check(metadataFile({
      master: on('v2.17.0'), 'release-2.16': on('v2.16.1'), 'release-2.15': on('v2.15.5')
    }));

    expect(result.ok).toBe(true);
    expect(result.output).toContain('every milestone unique');
  });

  it('fails the mid-cut clash, where master has not been rolled off the line just branched', () => {
    const result = check(metadataFile({ master: on('v2.16.1'), 'release-2.16': on('v2.16.1') }));

    expect(result.ok).toBe(false);
    expect(result.output).toContain('v2.16.1 is claimed by master and release-2.16');
  });

  it('explains how to fix it, since the roll belongs in the same change as the new entry', () => {
    const result = check(metadataFile({ master: on('v2.16.1'), 'release-2.16': on('v2.16.1') }));

    expect(result.output).toContain("roll master's milestone to the next version");
  });

  it('reports every clash, not just the first', () => {
    const result = check(metadataFile({
      master: on('v2.17.0'), a: on('v2.17.0'), b: on('v2.15.5'), c: on('v2.15.5')
    }));

    expect(result.output).toContain('v2.17.0 is claimed by');
    expect(result.output).toContain('v2.15.5 is claimed by');
  });

  it('fails a branch with no milestone rather than skipping it', () => {
    const result = check(metadataFile({ master: on('v2.17.0'), 'release-2.16': { milestone: { eol: false } } }));

    expect(result.ok).toBe(false);
    expect(result.output).toContain('has no milestone.version');
  });

  it('fails a file it cannot read', () => {
    const result = check(path.join(workDir, 'does-not-exist.json'));

    expect(result.ok).toBe(false);
    expect(result.output).toContain('could not read');
  });

  it('passes a file with no branches at all, having nothing to clash', () => {
    const file = path.join(workDir, 'branches-metadata.json');

    fs.writeFileSync(file, JSON.stringify({ branches: {} }));

    expect(check(file).ok).toBe(true);
  });

  it('checks the real branches-metadata.json in this repo', () => {
    const result = check(path.resolve(__dirname, '../../../..', 'branches-metadata.json'));

    expect(result.ok).toBe(true);
  });

  // valid-pr.yaml runs the script with no argument on every pull request, so the path it
  // resolves for itself is the one that actually matters. Driven from a copy of the script in a
  // throwaway checkout, since the default is relative to where the script sits.
  describe('with no file argument, as valid-pr.yaml runs it', () => {
    const checkoutWith = (branches: Record<string, unknown>) => {
      const scriptDir = path.join(workDir, 'checkout/.github/workflows/scripts');

      fs.mkdirSync(scriptDir, { recursive: true });
      fs.copyFileSync(SCRIPT, path.join(scriptDir, 'check-milestone-uniqueness.js'));
      fs.writeFileSync(path.join(workDir, 'checkout/branches-metadata.json'), JSON.stringify({ branches }, null, 2));

      try {
        return { ok: true, output: execFileSync('node', [path.join(scriptDir, 'check-milestone-uniqueness.js')], { encoding: 'utf8' }) };
      } catch (e: any) {
        return { ok: false, output: String(e.stderr || e.stdout || e.message) };
      }
    };

    it('finds the metadata at the root of the checkout', () => {
      const result = checkoutWith({ master: on('v2.18.0'), 'release-2.17': on('v2.17.0') });

      expect(result.ok).toBe(true);
      expect(result.output).toContain('2 branches, every milestone unique');
    });

    it('fails on a clash it finds there', () => {
      const result = checkoutWith({ master: on('v2.17.0'), 'release-2.17': on('v2.17.0') });

      expect(result.ok).toBe(false);
      expect(result.output).toContain('milestone v2.17.0 is claimed by master and release-2.17');
    });
  });
});
