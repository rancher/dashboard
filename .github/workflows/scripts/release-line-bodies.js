#!/usr/bin/env node
/* eslint-disable no-console */

// Builds the pull request and tracking issue bodies for a branch cut, from the repo's own
// templates rather than from a copy pasted in here. If someone changes
// `.github/pull_request_template.md` or the issue templates, what this opens changes with them.
//
// Usage:
//   release-line-bodies.js pr    <plan.json> <issue-number> <side> <files...>
//   release-line-bodies.js issue <plan.json>

const fs = require('fs');
const path = require('path');

const BASE_DIR = process.env.RELEASE_LINE_BASE_DIR || path.resolve(__dirname, '../../..');
const PR_TEMPLATE = path.join(BASE_DIR, '.github', 'pull_request_template.md');
const ISSUE_TEMPLATE = path.join(BASE_DIR, '.github', 'ISSUE_TEMPLATE', 'feature_request.md');

function fail(message) {
  console.error(`release-line-bodies: ${ message }`);
  process.exit(1);
}

// Issue templates carry YAML frontmatter that must not end up in the issue body
function stripFrontmatter(text) {
  return text.replace(/^---\n[\s\S]*?\n---\n*/, '');
}

/**
 * Append content under a heading in a template, leaving the heading and its guidance comments
 * where they are. Headings that get no content keep whatever the template had.
 *
 * `headings` maps the exact heading line to the text to place under it.
 */
function fillSections(template, headings) {
  const lines = template.split('\n');
  const out = [];
  let current = null;

  const flush = () => {
    if (current && headings[current]) {
      // Only add a separator if the template did not already leave a blank line here, so the
      // filled body does not end up with runs of empty lines
      if (out[out.length - 1]?.trim() !== '') {
        out.push('');
      }

      out.push(headings[current].trim(), '');
      delete headings[current];
    }
    current = null;
  };

  for (const line of lines) {
    const isHeading = Object.keys(headings).some((h) => line.trim() === h);

    if (isHeading) {
      flush();
      current = line.trim();
      out.push(line);
      continue;
    }

    // A new heading of any level ends the section we were filling
    if (current && /^(#{1,6}\s|\*\*.+\*\*\s*$)/.test(line.trim()) && line.trim() !== current) {
      flush();
    }

    out.push(line);
  }

  flush();

  return out.join('\n');
}

function tickChecklist(body) {
  return body.replace(/^- \[ \] /gm, '- [x] ');
}

function prBody(plan, issueNumber, side, files) {
  const { cut } = plan;

  if (!fs.existsSync(PR_TEMPLATE)) {
    fail(`no pull request template at ${ PR_TEMPLATE }`);
  }

  const block = cut.master.shellBlock;
  // The ranges are the one thing in this pull request worth reading carefully: they decide what
  // a newly scaffolded extension declares, and what the extension gate lets load
  const shellBlockBullet = block
    ? `
- \`branches-metadata.json\` → master's \`shell\` block rolled on to ${ cut.master.line }. **Check these two:**
  - \`supportedShell\`: \`${ block.from.supportedShell }\` → \`${ block.to.supportedShell }\`${ block.from.supportedRancher ? `
  - \`supportedRancher\`: \`${ block.from.supportedRancher }\` → \`${ block.to.supportedRancher }\`` : '' }

  The window is shifted by the number of lines moved rather than recalculated, so whatever
  support window master was carrying comes with it. If that window was wrong before, it is still
  wrong now — this is the moment to notice.`
    : '';

  const changes = side === 'master'
    ? `Moves \`master\` on to the **${ cut.master.line }** line, now that \`${ cut.branch }\` has been cut.

- \`shell/package.json\` → \`${ cut.master.shellVersion }\`
- \`creators/extension/package.json\` → \`${ cut.master.creatorsVersion }\`${ shellBlockBullet }

If master stayed on ${ cut.line }, two branches would produce the same major and the publish guard
would reject master's publishes outright, leaving master with no valid version to publish.`
    : `Prepares \`${ cut.branch }\` as the **${ cut.line }** release line.

- \`shell/package.json\` → \`${ cut.releaseBranch.shellVersion }\` (un-rc'd — the release candidates happened on \`master\`)
- \`creators/extension/package.json\` → \`${ cut.releaseBranch.creatorsVersion }\`
- Reusable workflow references re-pointed at this branch, so it exercises its own copies rather than master's
- \`check-plugins\` now runs for pull requests into this branch, which is where its fixes will land`;

  // The template ships `Fixes #` as a placeholder on its own line — fill it in place, so the
  // link sits where a human would have put it.
  //
  // Neither side resolves the tracking issue, so neither says `Fixes #`. The tag push, the
  // `latest` check, sign-off and the note to the extension teams are all still open when these
  // merge, and the issue is what tracks them.
  //
  // GitHub would only act on `Fixes #` from master, since it closes a linked issue on a merge
  // into the default branch and nowhere else. Our own project automation is not so careful:
  // `.github/workflows/scripts/pr-gh-project.js` reads the reference whatever branch the pull
  // request targets, so `Fixes #` on the release-branch side would move the issue to To Test on
  // merge even though GitHub left it open.
  //
  // `Part of #` on both, and the `QA/None` label the workflow adds to both is what then
  // satisfies the Linked Issue check.
  const template = fs.readFileSync(PR_TEMPLATE, 'utf8').replace(/^Fixes #\s*$/m, `Part of #${ issueNumber }`);

  const filled = fillSections(template, {
    '### Summary': `Prepared automatically after \`branches-metadata.json\` gained the \`${ cut.branch }\` entry. The
metadata edit is manual; everything in this pull request follows mechanically from it.`,

    '### Occurred changes and/or fixed issues': changes,

    '### Technical notes summary': `Generated by \`.github/workflows/release-line-automation.yaml\`. Files changed:

\`\`\`
${ files.join('\n') }
\`\`\``,

    '### Areas or cases that should be tested': `Read the diff — it is small and entirely mechanical. CI on this pull request is the test.

> [!IMPORTANT]
> Do not push the \`shell-pkg-v*\` or \`creators-pkg-v*\` tags until this is merged. The publish
> derives its npm tag from the version in \`package.json\`, so publishing first would put the
> wrong version under the wrong label.`,

    '### Areas which could experience regressions': side === 'master'
      ? 'Publishes from `master`, which now resolve to the next line\'s pre-release tag.'
      : `Anything on \`${ cut.branch }\` that calls a reusable workflow, and \`check-plugins\` on this branch.`,

    '### Screenshot/Video': '_Not applicable._'
  });

  // Everything the checklist asks about is either done or not applicable for a generated change
  return tickChecklist(filled);
}

function issueBody(plan) {
  const { cut } = plan;

  if (!fs.existsSync(ISSUE_TEMPLATE)) {
    fail(`no issue template at ${ ISSUE_TEMPLATE }`);
  }

  const template = stripFrontmatter(fs.readFileSync(ISSUE_TEMPLATE, 'utf8'));

  return fillSections(template, {
    "**Is your feature request related to a problem? Please describe.**": `The **${ cut.line }** line has been branched — \`branches-metadata.json\` gained the \`${ cut.branch }\` entry and \`master\` rolled on to ${ cut.master.line }.

The mechanical changes are in the pull requests linked to this issue. What is left needs a person.

> [!IMPORTANT]
> This automation covers the **Shell and extension side** of the cut only: the two package
> versions, master's \`shell\` block, the creators package baked from it, \`check-plugins\` and
> the reusable workflow references. Anything else a branch cut needs — the e2e facts in the new
> entry, release infrastructure, docs, anything outside this repository — is untouched and
> still yours.`,

    "**Describe the solution you'd like**": `- [ ] Review and merge the \`master\` pull request. **Do this one first:** until it is in, master still carries ${ cut.line } versions while \`${ cut.branch }\` exists, so the nightly Shell and creators publish dry runs fail their tag check. That red is expected and clears when this merges
- [ ] Review and merge the \`${ cut.branch }\` pull request
- [ ] **Only then**, push \`shell-pkg-v${ cut.releaseBranch.shellVersion }\` and \`creators-pkg-v${ cut.releaseBranch.creatorsVersion }\` on \`${ cut.branch }\`. The publish works its npm tag out from the version in \`package.json\`, so it has to run after the version bump lands
- [ ] Confirm \`@rancher/shell@rancher-${ cut.line }\` and \`@rancher/shell@latest\` both resolve to \`${ cut.releaseBranch.shellVersion }\`. ${ cut.line } is now the topmost line, so the publish points \`latest\` at it
- [ ] QA / team sign-off on the line
- [ ] Tell the extension teams: Elemental, Kubewarden, NeuVector, Harvester and partners
- [ ] Lifecycle review — against the published support matrix, confirm the \`eol\` flag on every line in \`branches-metadata.json\`. Anything retired drops out of the compatibility matrices on its own
- [ ] Close this issue. Neither pull request does — they merge long before the steps above are done, so nothing but a person should decide this is finished`,

    "**Describe alternatives you've considered**": 'None — these are the steps no workflow should take by itself.',

    '**Additional context**': `<details><summary>The plan this came from</summary>

\`\`\`json
${ JSON.stringify(plan, null, 2) }
\`\`\`

</details>`
  });
}

module.exports = {
  stripFrontmatter, fillSections, tickChecklist, prBody, issueBody
};

if (require.main === module) {
  const [mode, planPath, ...rest] = process.argv.slice(2);

  if (!mode || !planPath) {
    fail('Usage: release-line-bodies.js <pr|issue> <plan.json> [issue-number] [side] [files...]');
  }

  const parsed = JSON.parse(fs.readFileSync(planPath, 'utf8'));

  if (!parsed.cut) {
    fail('the plan contains no branch cut');
  }

  if (mode === 'issue') {
    console.log(issueBody(parsed));
  } else if (mode === 'pr') {
    const [issueNumber, side, ...files] = rest;

    if (!issueNumber || !side) {
      fail('pr mode needs an issue number and a side');
    }

    console.log(prBody(parsed, issueNumber, side, files.filter(Boolean)));
  } else {
    fail(`unknown mode "${ mode }"`);
  }
}

/* eslint-enable no-console */
