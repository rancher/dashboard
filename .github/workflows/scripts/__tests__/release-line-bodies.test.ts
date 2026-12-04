/* eslint-disable @typescript-eslint/no-var-requires */
// Unit tests for release-line-bodies.js, which builds the tracking issue and pull request bodies
// for a branch cut out of the repo's own templates. The point of these is that the bodies follow
// `.github/pull_request_template.md` and `.github/ISSUE_TEMPLATE/feature_request.md` rather than
// a copy living in the workflow, so they are checked against the real templates.
const {
  stripFrontmatter, fillSections, tickChecklist, prBody, issueBody
} = require('../release-line-bodies');

const PLAN = {
  cut: {
    line:          '2.17',
    branch:        'release-2.17',
    releaseBranch: { shellVersion: '217.0.0', creatorsVersion: '217.0.0' },
    master:        { line: '2.18', shellVersion: '218.0.0-rc.1', creatorsVersion: '218.0.0-rc.1' }
  },
  eol: []
};

describe('fx: stripFrontmatter', () => {
  it('removes the YAML block an issue template carries', () => {
    expect(stripFrontmatter('---\nname: Feature request\nlabels: x\n---\n\n**Heading**\n')).toStrictEqual('**Heading**\n');
  });

  it('leaves a body with no frontmatter alone', () => {
    expect(stripFrontmatter('**Heading**\n')).toStrictEqual('**Heading**\n');
  });
});

describe('fx: fillSections', () => {
  it('puts content under the heading it belongs to', () => {
    const out = fillSections('### One\n### Two\n', { '### One': 'first' });

    expect(out).toContain('### One\n\nfirst\n');
    expect(out).toContain('### Two');
  });

  it('keeps the template guidance comments', () => {
    const out = fillSections('### One\n<!-- guidance -->\n### Two\n', { '### One': 'first' });

    expect(out).toContain('<!-- guidance -->');
    expect(out).toContain('first');
  });

  it('leaves a heading it was given nothing for exactly as it was', () => {
    expect(fillSections('### One\n### Two\n', {})).toStrictEqual('### One\n### Two\n');
  });

  it('fills the last heading in the template, which has no heading after it', () => {
    expect(fillSections('### One\n### Last\n', { '### Last': 'content' })).toContain('### Last\n\ncontent');
  });
});

describe('fx: tickChecklist', () => {
  it('ticks every unchecked box', () => {
    expect(tickChecklist('- [ ] a\n- [ ] b\n')).toStrictEqual('- [x] a\n- [x] b\n');
  });

  it('leaves boxes that are already ticked', () => {
    expect(tickChecklist('- [x] a\n')).toStrictEqual('- [x] a\n');
  });
});

describe('fx: prBody', () => {
  it('fills the template\'s own "Fixes #" placeholder, which the Linked Issue check looks for', () => {
    expect(prBody(PLAN, '4242', 'master', [])).toContain('Fixes #4242');
  });

  it('keeps the template\'s headings, so the Description check still recognises it', () => {
    const body = prBody(PLAN, '1', 'master', []);

    ['### Summary', '### Occurred changes and/or fixed issues', '### Technical notes summary',
      '### Areas or cases that should be tested', '### Areas which could experience regressions',
      '### Checklist'].forEach((heading) => expect(body).toContain(heading));
  });

  it('ticks the checklist, which the Description check requires', () => {
    expect(prBody(PLAN, '1', 'master', [])).not.toContain('- [ ]');
  });

  it('describes the release-branch side as un-rcing and repinning', () => {
    const body = prBody(PLAN, '1', 'release-branch', ['shell/package.json']);

    expect(body).toContain('217.0.0');
    expect(body).toContain('re-pointed at this branch');
    expect(body).toContain('check-plugins');
  });

  it('describes the master side as moving on to the next line', () => {
    const body = prBody(PLAN, '1', 'master', ['shell/package.json']);

    expect(body).toContain('218.0.0-rc.1');
    expect(body).toContain('2.18');
  });

  it('warns not to publish before the pull request merges', () => {
    expect(prBody(PLAN, '1', 'master', [])).toContain('Do not push the `shell-pkg-v*`');
  });

  it('lists the files that were changed', () => {
    const body = prBody(PLAN, '1', 'master', ['shell/package.json', 'creators/extension/package.json']);

    expect(body).toContain('shell/package.json');
    expect(body).toContain('creators/extension/package.json');
  });
});

describe('fx: issueBody', () => {
  it('keeps the issue template\'s headings', () => {
    const body = issueBody(PLAN);

    ['**Is your feature request related to a problem? Please describe.**',
      "**Describe the solution you'd like**",
      "**Describe alternatives you've considered**",
      '**Additional context**'].forEach((heading) => expect(body).toContain(heading));
  });

  it('carries no YAML frontmatter through from the template', () => {
    expect(issueBody(PLAN).startsWith('---')).toBe(false);
    expect(issueBody(PLAN)).not.toContain('name: Feature request');
  });

  it('orders the publish after both merges, since the tag derives from package.json', () => {
    const body = issueBody(PLAN);
    const merges = body.indexOf('Review and merge the `master` pull request');
    const publish = body.indexOf('push `shell-pkg-v217.0.0`');

    expect(merges).toBeGreaterThan(-1);
    expect(publish).toBeGreaterThan(merges);
  });

  it('leaves its checklist unticked, because those steps need a person', () => {
    expect(issueBody(PLAN)).toContain('- [ ] ');
  });

  it('names both tags the GA line should end up on', () => {
    const body = issueBody(PLAN);

    expect(body).toContain('@rancher/shell@rancher-2.17');
    expect(body).toContain('@rancher/shell@latest');
  });

  it('includes the plan it came from, so the issue explains itself', () => {
    expect(issueBody(PLAN)).toContain('"line": "2.17"');
  });
});
