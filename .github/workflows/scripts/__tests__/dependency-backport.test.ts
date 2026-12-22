// Runs dependency-backport.sh against a local bare origin with a stub `gh` on PATH, covering the
// per-branch loop: code freeze, already applied, conflict, push and PR creation failures, re-runs
// and the summary comment on the original PR.
import { execFileSync, spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { checkLinkedIssue } from '../pr-check-linked-issue';

const SCRIPT = path.resolve(__dirname, '../dependency-backport.sh');
const BUMP = 'ws 8.23.0\n';

const BRANCHES = {
  master:         { milestone: { version: 'v2.21.0' } },
  'release-2.15': { milestone: { version: 'v2.15.5' } },
  'release-2.16': { milestone: { version: 'v2.16.1' } },
  'release-2.17': { milestone: { version: 'v2.17.1' } },
  'release-2.18': { milestone: { version: 'v2.18.1' } },
  'release-2.19': { milestone: { version: 'v2.19.1' } },
  'release-2.20': { milestone: { version: 'v2.20.1', codeFreeze: true } },
};

// Records each call, answers `pr view` from pr.json, and treats a PR as open once `pr create`
// has succeeded for its head. `pr create` fails for a base that has a `fail-create-<base>` file.
const GH_STUB = `#!/usr/bin/env bash
cmd="$1 $2"
shift 2
while [ $# -gt 0 ]; do
  case "$1" in
    --base) base="$2"; shift ;;
    --head) head="$2"; shift ;;
    --title) title="$2"; shift ;;
    --milestone) milestone="$2"; shift ;;
    --label) label="$2"; shift ;;
    --body-file) body="$2"; shift ;;
  esac
  shift
done
case "$cmd" in
  "pr view") cat "$GH_STUB_DIR/pr.json" ;;
  "pr list") if [ -f "$GH_STUB_DIR/open-$head" ]; then cat "$GH_STUB_DIR/open-$head"; fi ;;
  "pr create")
    if [ -f "$GH_STUB_DIR/fail-create-$base" ]; then
      echo "could not add to milestone '$milestone': not found" >&2
      exit 1
    fi
    url="https://github.com/rancher/dashboard/pull/new-$base"
    echo "$url" > "$GH_STUB_DIR/open-$head"
    cp "$body" "$GH_STUB_DIR/body-$base.md"
    echo "$base|$head|$milestone|$label|$title" >> "$GH_STUB_DIR/creates.log"
    echo "$url" ;;
  "pr comment") cp "$body" "$GH_STUB_DIR/comment.md" ;;
  *) echo "unexpected gh call: $cmd" >&2; exit 1 ;;
esac
`;

const REJECT_PUSH_HOOK = `#!/bin/sh
if [ "$1" = "refs/heads/gha-depport-1-release-2.18" ]; then
  echo "rejected by test hook" >&2
  exit 1
fi
`;

const FOOTER = 'Branches marked ❌ with conflicts need a manual backport: open a PR against that branch with the same bump. For the others, fix the cause and re-run this workflow.';

interface Fixture {
  root: string;
  origin: string;
  clone: string;
  stubDir: string;
  env: NodeJS.ProcessEnv;
}

interface Run {
  status: number | null;
  output: string;
  comment: string;
  creates: string[];
}

const git = (cwd: string, env: NodeJS.ProcessEnv, ...args: string[]) => execFileSync('git', args, {
  cwd, env, encoding: 'utf8'
}).trim();

const createFixture = (labels = ['area/dependencies', 'QA/None', 'kind/enhancement']): Fixture => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dependency-backport-'));
  const origin = path.join(root, 'origin.git');
  const clone = path.join(root, 'clone');
  const stubDir = path.join(root, 'stub');
  const bin = path.join(root, 'bin');
  const tmp = path.join(root, 'tmp');

  [clone, stubDir, bin, tmp].forEach((dir) => fs.mkdirSync(dir));
  fs.writeFileSync(path.join(root, 'gitconfig'), '');
  fs.writeFileSync(path.join(bin, 'gh'), GH_STUB, { mode: 0o755 });

  // Isolated from the developer's git config (hooks, signing, default branch)
  const env: NodeJS.ProcessEnv = {
    PATH:                  `${ bin }:${ path.dirname(process.execPath) }:${ process.env.PATH }`,
    HOME:                  root,
    TMPDIR:                tmp,
    GIT_CONFIG_GLOBAL:     path.join(root, 'gitconfig'),
    GIT_CONFIG_NOSYSTEM:   '1',
    GIT_AUTHOR_NAME:       'Test',
    GIT_AUTHOR_EMAIL:      'test@example.com',
    GIT_COMMITTER_NAME:    'Test',
    GIT_COMMITTER_EMAIL:   'test@example.com',
    GH_STUB_DIR:           stubDir,
    PR_NUMBER:             '1',
    FIRST_BACKPORT_BRANCH: 'release-2.16',
    GITHUB_REPOSITORY:     'rancher/dashboard',
    GITHUB_RUN_ID:         '1',
  };

  const commit = (file: string, content: string, message: string) => {
    fs.writeFileSync(path.join(clone, file), content);
    git(clone, env, 'add', '--all');
    git(clone, env, 'commit', '-q', '-m', message);
  };

  git(root, env, 'init', '-q', '--bare', '-b', 'master', origin);
  git(clone, env, 'init', '-q', '-b', 'master');
  fs.writeFileSync(path.join(clone, 'branches-metadata.json'), JSON.stringify({ branches: BRANCHES }, null, 2));
  commit('deps.txt', 'ws 8.0.0\n', 'Base');

  Object.keys(BRANCHES).filter((branch) => branch !== 'master').forEach((branch) => git(clone, env, 'branch', branch));

  git(clone, env, 'checkout', '-q', 'release-2.17');
  commit('deps.txt', 'ws 8.1.0\n', 'Conflicting bump on release-2.17');
  git(clone, env, 'checkout', '-q', 'release-2.19');
  commit('deps.txt', BUMP, 'Same bump already on release-2.19');
  git(clone, env, 'checkout', '-q', 'master');
  commit('deps.txt', BUMP, 'Bump ws (#1)');

  git(clone, env, 'remote', 'add', 'origin', origin);
  git(clone, env, 'push', '-q', 'origin', '--all');
  git(clone, env, 'fetch', '-q', 'origin');

  fs.writeFileSync(path.join(stubDir, 'pr.json'), JSON.stringify({
    title:       'Bump ws',
    state:       'MERGED',
    baseRefName: 'master',
    mergeCommit: { oid: git(clone, env, 'rev-parse', 'HEAD') },
    labels:      labels.map((name) => ({ name })),
    url:         'https://github.com/rancher/dashboard/pull/1',
  }));

  return {
    root, origin, clone, stubDir, env
  };
};

const runScript = (fixture: Fixture): Run => {
  const commentFile = path.join(fixture.stubDir, 'comment.md');
  const createsFile = path.join(fixture.stubDir, 'creates.log');

  fs.rmSync(commentFile, { force: true });
  fs.rmSync(createsFile, { force: true });

  const result = spawnSync('bash', [SCRIPT], {
    cwd: fixture.clone, env: fixture.env, encoding: 'utf8'
  });

  return {
    status:  result.status,
    output:  `${ result.stdout }${ result.stderr }`,
    comment: fs.existsSync(commentFile) ? fs.readFileSync(commentFile, 'utf8') : '',
    creates: fs.existsSync(createsFile) ? fs.readFileSync(createsFile, 'utf8').trim().split('\n') : [],
  };
};

const created = (base: string, milestone: string, labels = 'kind/enhancement') => `${ base }|gha-depport-1-${ base }|${ milestone }|${ labels }|[backport ${ milestone }] Bump ws`;

const comment = (...lines: string[]) => ['Dependency backport of this PR:', '', ...lines, '', FOOTER, ''].join('\n');

const ALREADY_APPLIED = '- ⏭️ `release-2.19`: already has this change';
const CODE_FREEZE = '- ⏭️ `release-2.20`: in code freeze, comment `/backport v2.20.1` once it lifts';
const CONFLICT = '- ❌ `release-2.17`: conflicts in `deps.txt`';

describe('dependency-backport.sh', () => {
  describe('a first run', () => {
    let fixture: Fixture;
    let run: Run;

    beforeAll(() => {
      fixture = createFixture();
      run = runScript(fixture);
    }, 60000);

    afterAll(() => {
      fs.rmSync(fixture.root, { recursive: true, force: true });
    });

    // Fails with the script's output (e.g. a missing command) if the run stops before the summary
    it('runs through to the summary', () => {
      expect(run.output).toContain('Dependency backport of this PR:');
    });

    it('opens a backport PR for each branch that applies cleanly, without the labels that bypass the PR checks', () => {
      expect(run.creates).toStrictEqual([created('release-2.16', 'v2.16.1'), created('release-2.18', 'v2.18.1')]);
    });

    it('leaves the linked issue for a person to add', () => {
      const body = fs.readFileSync(path.join(fixture.stubDir, 'body-release-2.16.md'), 'utf8');

      expect(checkLinkedIssue({ body, labels: [{ name: 'kind/enhancement' }] }).ok).toStrictEqual(false);
    });

    it('leaves the checklist for a person to complete', () => {
      const body = fs.readFileSync(path.join(fixture.stubDir, 'body-release-2.16.md'), 'utf8');

      expect(body.match(/^- \[.\] .*$/gm)).toStrictEqual([
        '- [ ] The PR is linked to a backport issue that has a Milestone and the appropriate QA label',
        '- [ ] The functionality affected by this bump has been validated on `release-2.16`',
      ]);
    });

    it('pushes the cherry-picked bump to the backport branch', () => {
      expect(git(fixture.root, fixture.env, '--git-dir', fixture.origin, 'show', 'gha-depport-1-release-2.16:deps.txt')).toStrictEqual(BUMP.trim());
    });

    it('does not push a branch for a conflict, a branch that already has the change or one in code freeze', () => {
      const heads = git(fixture.root, fixture.env, '--git-dir', fixture.origin, 'for-each-ref', '--format=%(refname:short)', 'refs/heads/gha-depport-*');

      expect(heads.split('\n')).toStrictEqual(['gha-depport-1-release-2.16', 'gha-depport-1-release-2.18']);
    });

    it('comments the outcome for every branch, listing the conflicting files', () => {
      expect(run.comment).toStrictEqual(comment(
        '- ✅ `release-2.16`: https://github.com/rancher/dashboard/pull/new-release-2.16',
        '- ✅ `release-2.18`: https://github.com/rancher/dashboard/pull/new-release-2.18',
        ALREADY_APPLIED,
        CODE_FREEZE,
        CONFLICT,
      ));
    });

    it('fails the run because of the conflict', () => {
      expect(run.status).toStrictEqual(1);
    });
  });

  describe('when the PR only has the dependencies label', () => {
    let fixture: Fixture;
    let run: Run;

    beforeAll(() => {
      fixture = createFixture(['area/dependencies']);
      run = runScript(fixture);
    }, 60000);

    afterAll(() => {
      fs.rmSync(fixture.root, { recursive: true, force: true });
    });

    it('opens the backport PRs without labels', () => {
      expect(run.creates).toStrictEqual([created('release-2.16', 'v2.16.1', ''), created('release-2.18', 'v2.18.1', '')]);
    });
  });

  describe('when a push or PR creation fails', () => {
    let fixture: Fixture;
    let failingRun: Run;
    let reRun: Run;
    let thirdRun: Run;

    beforeAll(() => {
      fixture = createFixture();
      const hook = path.join(fixture.origin, 'hooks', 'update');
      const failCreate = path.join(fixture.stubDir, 'fail-create-release-2.16');

      fs.writeFileSync(hook, REJECT_PUSH_HOOK, { mode: 0o755 });
      fs.writeFileSync(failCreate, '');
      failingRun = runScript(fixture);

      fs.rmSync(hook);
      fs.rmSync(failCreate);
      reRun = runScript(fixture);
      thirdRun = runScript(fixture);
    }, 60000);

    afterAll(() => {
      fs.rmSync(fixture.root, { recursive: true, force: true });
    });

    it('carries on with the remaining branches and comments every failure', () => {
      expect(failingRun.comment).toStrictEqual(comment(
        ALREADY_APPLIED,
        CODE_FREEZE,
        "- ❌ `release-2.16`: could not open the PR: could not add to milestone 'v2.16.1': not found",
        CONFLICT,
        '- ❌ `release-2.18`: could not push `gha-depport-1-release-2.18`, see the workflow log',
      ));
    });

    it('fails the run', () => {
      expect(failingRun.status).toStrictEqual(1);
    });

    it('opens the missing PRs on a re-run, even where the backport branch was already pushed', () => {
      expect(reRun.creates).toStrictEqual([created('release-2.16', 'v2.16.1'), created('release-2.18', 'v2.18.1')]);
    });

    it('skips branches that already have an open backport PR', () => {
      expect(thirdRun.comment).toStrictEqual(comment(
        '- ⏭️ `release-2.16`: backport PR already open, https://github.com/rancher/dashboard/pull/new-release-2.16',
        '- ⏭️ `release-2.18`: backport PR already open, https://github.com/rancher/dashboard/pull/new-release-2.18',
        ALREADY_APPLIED,
        CODE_FREEZE,
        CONFLICT,
      ));
    });

    it('does not open duplicate PRs', () => {
      expect(thirdRun.creates).toStrictEqual([]);
    });
  });
});
